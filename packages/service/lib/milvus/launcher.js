/**
 * Launcher owns the Milvus-Lite child process: uvx resolution, the verified
 * spawn command, the <dataDir>/.memlite.json port/pid file,
 * attach-before-spawn, readiness polling, lock-owner handling, degraded-mode
 * respawn with backoff, and teardown through one kill seam: on Windows a
 * `taskkill /PID <pid> /T /F` tree kill, because Node's `child.kill` reaches
 * only `uvx.exe` and leaves the Python milvus-lite grandchild holding the
 * data-dir LOCK; elsewhere the SIGTERM then SIGKILL ladder.
 *
 * Start is lazy by contract: only `ensureMemoryAccess()` (TASK-030) calls
 * start(), so an unconfigured install spawns no child process. The bootstrap
 * command and the algorithm are copied verbatim from
 * docs/research/milvus-transformers-findings.md §5.1-5.2; do not re-derive.
 * @module dsh-plugin-obsidian-mem/service/milvus/launcher
 */
import { spawn as nodeSpawn } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync, } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { dbDir, uvInstallCommand, } from '../../../core/lib/index.js';
import { describeError } from '../errors.js';
import { defaultHostFacts } from '../host-facts.js';
import { probeFor, PROBE_TIMEOUT_MS } from './client.js';
import { resolveUvx } from './uv.js';
/**
 * MilvusLiteVersion pins the certified milvus-lite release passed to
 * `uvx --from milvus-lite==<PIN>`. 3.x storage is a directory layout 2.x
 * cannot read and there is no migration, so an upstream release must never
 * silently change storage semantics under a live index (findings §5.2.9).
 */
export const MILVUS_LITE_VERSION = '3.2.2';
/** LiteVersionPrefix is what identifies a lite server in getVersion output. */
export const LITE_VERSION_PREFIX = 'milvus_lite';
/** IsLiteVersion tests a getVersion answer for the milvus-lite server prefix. */
function isLiteVersion(version) {
    return version.startsWith(LITE_VERSION_PREFIX);
}
/** PortFileName is the port/pid record under dataDir; lite itself writes none. */
export const PORT_FILE_NAME = '.memlite.json';
/**
 * LoopbackHost is the only address this launcher binds, spawns on, or
 * probes: lite's default 0.0.0.0 has no auth (findings §5.1), so every
 * spawn-mode address and the free-port probe stay on 127.0.0.1.
 */
const LOOPBACK_HOST = '127.0.0.1';
// milvus-lite prints this exception name on stderr when another process
// owns the data-dir LOCK file (findings §2.3); it is the already-running
// signal.
const DATA_DIR_LOCK_MARKER = 'DataDirLockedError';
const DEFAULT_READINESS_TIMEOUT_MS = 90_000;
const DEFAULT_READINESS_INTERVAL_MS = 250;
// One probe budget, shared with the probe builder itself (client.ts).
const DEFAULT_PROBE_TIMEOUT_MS = PROBE_TIMEOUT_MS;
const DEFAULT_KILL_GRACE_MS = 5_000;
const DEFAULT_RESPAWN_BASE_DELAY_MS = 1_000;
const DEFAULT_RESPAWN_MAX_DELAY_MS = 30_000;
const STDERR_TAIL_CHARS = 4_000;
/** Thrown when the data-dir LOCK belongs to another process. */
export class MilvusDataDirLockedError extends Error {
}
/** Thrown when a non-lite Milvus answers on the spawn-mode port. */
export class MilvusForeignServerError extends Error {
}
/**
 * MilvusLauncher implements the verified bootstrap lifecycle. Constructing
 * it starts nothing; start() attach-or-spawns single-flight, dispose() tears
 * down, and an unexpected child exit flips degraded and backs off to
 * respawn. Implements MilvusLauncherLike, the slice service.ts drives.
 */
export class MilvusLauncher {
    config;
    spawner;
    probeFactory;
    hostFacts;
    log;
    readinessTimeoutMs;
    readinessIntervalMs;
    probeTimeoutMs;
    killGraceMs;
    processKiller;
    respawnBaseDelayMs;
    respawnMaxDelayMs;
    startPromise = null;
    activeResult = null;
    child = null;
    ownedPortFile = null;
    // Children routed through the kill seam: their exit is expected, so
    // onChildExit ignores them. killChild re-seats this set on every teardown
    // (a superseded booking is provably dead weight: a killed child never
    // becomes this.child) and onChildExit drops the entry when the exit
    // lands, so the set stays bounded during a long degraded/respawn loop
    // (TASK-009 carry-in).
    killedChildren = new Set();
    respawnTimer = null;
    respawnAttempt = 0;
    degradedState = false;
    disposed = false;
    constructor(options = {}) {
        this.config = options.config ?? {};
        this.spawner = options.spawner ?? defaultSpawner;
        this.hostFacts = options.hostFacts ?? defaultHostFacts();
        this.log = options.log ?? ((message) => console.warn(`[obsidian-mem] ${message}`));
        this.readinessTimeoutMs = options.readinessTimeoutMs ?? DEFAULT_READINESS_TIMEOUT_MS;
        this.readinessIntervalMs = options.readinessIntervalMs ?? DEFAULT_READINESS_INTERVAL_MS;
        this.probeTimeoutMs = options.probeTimeoutMs ?? DEFAULT_PROBE_TIMEOUT_MS;
        this.probeFactory = options.probeFactory
            ?? ((address) => probeFor(address, this.probeTimeoutMs));
        this.killGraceMs = options.killGraceMs ?? DEFAULT_KILL_GRACE_MS;
        this.processKiller = options.processKiller ?? defaultProcessKiller(this.killGraceMs);
        this.respawnBaseDelayMs = options.respawnBaseDelayMs ?? DEFAULT_RESPAWN_BASE_DELAY_MS;
        this.respawnMaxDelayMs = options.respawnMaxDelayMs ?? DEFAULT_RESPAWN_MAX_DELAY_MS;
    }
    /** Degraded reports a dead owned child awaiting respawn (index offline). */
    get degraded() {
        return this.degradedState;
    }
    /** Address reports the live backend, or null before start / after crash. */
    get address() {
        return this.activeResult?.address ?? null;
    }
    /** OwnedChild exposes the live spawned child for status and tests. */
    get ownedChild() {
        return this.child;
    }
    /**
     * Start attaches to a live lite server or spawns one, returning once the
     * backend is health-checked. Concurrent calls share one flight.
     */
    start() {
        if (this.disposed) {
            return Promise.reject(alreadyDisposedError());
        }
        if (this.activeResult) {
            return Promise.resolve(this.activeResult);
        }
        this.startPromise ??= this.runStart().finally(() => {
            this.startPromise = null;
        });
        return this.startPromise;
    }
    /**
     * Dispose stops respawns, tears down an owned child through the
     * processKiller seam (a taskkill tree kill on Windows; SIGTERM then
     * SIGKILL after the grace window elsewhere; lite has no shutdown RPC),
     * waits the grace window for its exit, and clears the port file. A
     * dispose that lands while a start is still polling for readiness owns
     * no child yet and tears down nothing itself: the adoption guard in
     * attachOrSpawn kills that child instead (TASK-012).
     */
    async dispose() {
        this.disposed = true;
        if (this.respawnTimer) {
            clearTimeout(this.respawnTimer);
            this.respawnTimer = null;
        }
        const child = this.child;
        this.child = null;
        this.activeResult = null;
        if (!child) {
            return;
        }
        this.killChild(child);
        const exited = await this.childExitAfterKill(child);
        if (!exited && this.hostFacts.platform === 'windows') {
            // taskkill /F is terminal, so no escalation is owed here; a child
            // that never reports exit only means its death went unobserved.
            this.log(`milvus-lite child (pid ${child.pid ?? '?'}) did not report exit `
                + `within ${this.killGraceMs} ms of the taskkill tree kill`);
        }
        this.removePortFile(this.ownedPortFile);
        this.ownedPortFile = null;
    }
    /**
     * KillChild routes one owned child through the processKiller seam and
     * books it as killed so its expected exit never flips degraded. Re-seating
     * the set here is the memory bound: a superseded entry cannot matter,
     * because a killed child never becomes `this.child` and onChildExit's
     * identity check already covers its late exit.
     */
    killChild(child) {
        this.killedChildren.clear();
        this.killedChildren.add(child);
        this.processKiller(child, this.hostFacts.platform);
    }
    async runStart() {
        if (this.config.mode === 'external') {
            return await this.startExternal();
        }
        return await this.attachOrSpawn();
    }
    /** StartExternal connects to a user-managed Milvus and never spawns. */
    async startExternal() {
        const address = this.config.address;
        if (!address) {
            throw new Error('milvus launcher: mode "external" requires config.address (host:port)');
        }
        const version = await this.waitForReady(address, null);
        const result = { address, version, spawned: false };
        this.activeResult = result;
        return result;
    }
    /**
     * AttachOrSpawn follows findings §5.2: legacy-layout check, port file,
     * attach-if-ours probe, uvx resolution, the pinned spawn command,
     * readiness, and the lock-owner path. Readiness that answers after a
     * dispose landed refuses adoption: the child goes through killChild and
     * start rejects with the already-disposed error (TASK-012).
     */
    async attachOrSpawn() {
        const dataDir = this.config.dataDir ?? dbDir(this.hostFacts.home);
        this.retireLegacyDataDir(dataDir);
        mkdirSync(dataDir, { recursive: true });
        const portFile = join(dataDir, PORT_FILE_NAME);
        const recorded = readPortFile(portFile);
        const candidatePort = this.config.port ?? recorded?.port;
        if (candidatePort !== undefined) {
            const attached = await this.tryAttach(loopbackAddress(candidatePort));
            if (attached) {
                return attached;
            }
        }
        const uvxPath = await this.ensureUvx();
        const port = candidatePort ?? await freePort();
        const address = loopbackAddress(port);
        const watch = { command: uvxPath, exit: null, error: null, stderrText: '' };
        const child = this.spawnLite(uvxPath, dataDir, port, watch);
        let version;
        try {
            if (child.pid !== undefined) {
                writePortFile(portFile, { port, pid: child.pid });
                this.ownedPortFile = portFile;
            }
            version = await this.waitForReady(address, watch);
        }
        catch (error) {
            if (error instanceof MilvusDataDirLockedError) {
                return await this.attachLockedOwner(dataDir, portFile, recorded);
            }
            if (watch.exit === null) {
                // The child never exited on its own: it may still hold the port.
                this.killChild(child);
            }
            this.removePortFile(portFile);
            this.ownedPortFile = null;
            throw error;
        }
        // The dispose-during-readiness race (TASK-012): dispose() saw no owned
        // child yet and returned, so a child that finished starting afterwards
        // must never be adopted by a disposed launcher. Check and adoption sit
        // in one synchronous block: no dispose can interleave between them.
        if (this.disposed) {
            this.killChild(child);
            this.removePortFile(portFile);
            this.ownedPortFile = null;
            throw alreadyDisposedError();
        }
        const result = { address, version, spawned: true };
        this.child = child;
        this.activeResult = result;
        this.degradedState = false;
        this.respawnAttempt = 0;
        return result;
    }
    /**
     * AttachLockedOwner is the findings §5.2 lock-owner path: another process
     * took the data-dir LOCK while this child was booting (the lock error is
     * only ever raised after the child exited, so no kill is owed here).
     * Attaches to that owner through the previously recorded port and restores
     * its port file over the one this run wrote; throws when no owner answers.
     */
    async attachLockedOwner(dataDir, portFile, recorded) {
        const attached = recorded
            ? await this.tryAttach(loopbackAddress(recorded.port))
            : null;
        if (attached) {
            // The live owner's record was clobbered by ours; restore it so a
            // future restart can find the owner's port again.
            writePortFile(portFile, recorded);
            return attached;
        }
        this.removePortFile(portFile);
        this.ownedPortFile = null;
        throw new MilvusDataDirLockedError(`another process holds the lock on ${dataDir} (DataDirLockedError) and no live `
            + `milvus-lite answered at ${recorded ? loopbackAddress(recorded.port) : 'a recorded port'}. `
            + 'Stop the other plugin instance or point config at it with '
            + `{ mode: 'external', address: '${LOOPBACK_HOST}:<port>' }; never retry blind.`);
    }
    /** TryAttach attaches when a milvus-lite answers; foreign servers throw. */
    async tryAttach(address) {
        try {
            const { version } = await this.withProbe(address, (probe) => probe.getVersion());
            if (!isLiteVersion(version)) {
                throw new MilvusForeignServerError(`a non-milvus-lite Milvus (${version || 'unknown version'}) answers at ${address}. `
                    + `Spawn mode refuses it; run it as { mode: 'external', address: '${address}' } `
                    + 'or free the port.');
            }
            const result = { address, version, spawned: false };
            this.activeResult = result;
            return result;
        }
        catch (error) {
            if (error instanceof MilvusForeignServerError) {
                throw error;
            }
            return null; // nothing answering: not attachable
        }
    }
    /**
     * WithProbe opens one short-lived probe against address, waits for its
     * channel, hands it to `use`, and always releases it. Every probe this
     * launcher opens goes through here, so no path leaks a connection pool.
     */
    async withProbe(address, use) {
        const probe = this.probeFactory(address);
        try {
            if (probe.connectPromise) {
                await probe.connectPromise;
            }
            return await use(probe);
        }
        finally {
            await Promise.resolve(probe.close()).catch(() => undefined);
        }
    }
    /** SpawnLite runs the one command verified in findings §5.1, pinned. */
    spawnLite(uvxPath, dataDir, port, watch) {
        const args = [
            '--with', 'pymilvus', // mandatory: milvus-lite omits pymilvus (§5.1)
            '--from', `milvus-lite==${MILVUS_LITE_VERSION}`,
            'milvus-lite', 'server',
            '--data-dir', dataDir,
            '--host', LOOPBACK_HOST, // mandatory: default 0.0.0.0 has no auth (§5.1)
            '--port', String(port),
        ];
        const child = this.spawner(uvxPath, args, this.childSpawnOptions());
        child.stderr?.on('data', (chunk) => {
            watch.stderrText = (watch.stderrText + chunk.toString()).slice(-STDERR_TAIL_CHARS);
        });
        child.once('error', (error) => {
            // First error wins: a later exit or error must not mask the cause.
            watch.error ??= error.message;
        });
        child.once('exit', (code, signal) => {
            watch.exit = { code, signal };
            this.onChildExit(child, code, signal);
        });
        return child;
    }
    /**
     * ChildSpawnOptions builds the spawn options shared by the lite child and
     * the uv installer: piped stdio keeps stderr and exit observable, the env
     * copy keeps children from mutating the host's, and no detach keeps the
     * child in the host's process group; on Windows the whole uvx process
     * tree is instead reaped by the taskkill /T seam (TASK-007).
     */
    childSpawnOptions() {
        return { env: { ...this.hostFacts.env }, stdio: ['ignore', 'pipe', 'pipe'], detached: false };
    }
    /**
     * WaitForReady is the SDK-3.0.6 replacement for the nonexistent
     * waitForMilvusReady: poll health + version until the deadline
     * (findings §4.1, §5.2.4). Each poll builds a FRESH probe client: a gRPC
     * channel constructed against a not-yet-listening port never recovers
     * against milvus-lite (verified 2026-11-12: TCP opens later, but the
     * stuck channel answers UNAVAILABLE forever), while a client constructed
     * after the port listens connects immediately.
     */
    async waitForReady(address, watch) {
        const deadline = Date.now() + this.readinessTimeoutMs;
        let lastError = null;
        for (;;) {
            if (watch?.exit) {
                throw this.childDiedError(address, watch);
            }
            if (watch?.error) {
                // The child never started (a missing or bad uvxPath): polling can
                // never succeed, so bail now instead of burning readinessTimeoutMs.
                throw new Error(`milvus launcher: ${watch.command} failed to start on this ${this.hostFacts.platform} host: `
                    + `${watch.error}. Fix or unset config.uvxPath, or install uv `
                    + `(${uvInstallCommand(this.hostFacts.platform).manualHint}).`);
            }
            try {
                const version = await this.withProbe(address, async (probe) => {
                    const health = await probe.checkHealth();
                    return health.isHealthy ? (await probe.getVersion()).version : null;
                });
                if (version !== null) {
                    if (this.config.mode !== 'external' && !isLiteVersion(version)) {
                        throw new MilvusForeignServerError(`the server spawned for ${address} reports ${version}, not ${LITE_VERSION_PREFIX}-*; `
                            + `the version pin guards the 3.x storage layout`);
                    }
                    return version;
                }
            }
            catch (error) {
                if (error instanceof MilvusForeignServerError) {
                    throw error;
                }
                lastError = error;
            }
            if (Date.now() >= deadline) {
                break;
            }
            await sleep(this.readinessIntervalMs);
        }
        throw new Error(`milvus launcher: no healthy milvus-lite at ${address} within ${this.readinessTimeoutMs} ms `
            + `(cold uvx resolves and downloads the wheel set once; warm starts take ~0.5 s). `
            + `Last error: ${describeError(lastError)}`);
    }
    /** ChildDiedError classifies a spawn that exited before readiness. */
    childDiedError(address, watch) {
        const tail = watch.stderrText.trim();
        if (watch.stderrText.includes(DATA_DIR_LOCK_MARKER)) {
            return new MilvusDataDirLockedError(`milvus-lite for ${address} exited: ${DATA_DIR_LOCK_MARKER}; stderr: ${tail}`);
        }
        return new Error(`milvus-lite for ${address} exited before ready `
            + `(code=${watch.exit?.code} signal=${watch.exit?.signal}). `
            + (watch.error === null ? '' : `spawn error: ${watch.error}. `)
            + `stderr tail: ${tail || '(empty)'}`);
    }
    /** OnChildExit flips degraded and schedules a backed-off respawn. */
    onChildExit(child, code, signal) {
        // Dropping the killed booking here releases the entry as soon as the
        // expected exit is handled (the killedChildren bound, TASK-009).
        const wasKilled = this.killedChildren.delete(child);
        if (this.disposed || wasKilled || this.child !== child) {
            return;
        }
        this.child = null;
        this.activeResult = null;
        this.degradedState = true;
        this.log(`milvus-lite child (pid ${child.pid ?? '?'}) exited unexpectedly `
            + `(code=${code} signal=${signal}); index offline until respawn `
            + `(attempt ${this.respawnAttempt + 1})`);
        this.scheduleRespawn();
    }
    scheduleRespawn() {
        if (this.disposed || this.respawnTimer) {
            return;
        }
        const delay = Math.min(this.respawnBaseDelayMs * 2 ** this.respawnAttempt, this.respawnMaxDelayMs);
        this.respawnAttempt += 1;
        this.respawnTimer = setTimeout(() => {
            this.respawnTimer = null;
            if (this.disposed) {
                return;
            }
            this.start().then((result) => {
                this.degradedState = false;
                this.log(`milvus-lite respawned at ${result.address} (${result.version})`);
            }, (error) => {
                this.log(`milvus-lite respawn failed: ${describeError(error)}; backing off`);
                this.scheduleRespawn();
            });
        }, delay);
        this.respawnTimer.unref?.();
    }
    /**
     * EnsureUvx takes the config.uvxPath override verbatim, else resolveUvx
     * over this host's platform/env/home, else the uv auto-install. The
     * not-found copy names the installer command for this host OS.
     */
    async ensureUvx() {
        if (this.config.uvxPath) {
            return this.config.uvxPath;
        }
        const found = this.resolveInstalledUvx();
        if (found) {
            return found;
        }
        this.log(`uvx not found on this ${this.hostFacts.platform} host; installing uv from astral.sh`);
        const installed = await this.installUv();
        if (installed) {
            return installed;
        }
        throw new Error('milvus launcher: uvx not found and uv auto-install failed. If this machine is '
            + `offline, copy uvx in place or set the uvxPath config. Manual install: `
            + `${uvInstallCommand(this.hostFacts.platform).manualHint} (https://docs.astral.sh/uv/), then retry.`);
    }
    /**
     * ResolveInstalledUvx runs the one shared service resolver (milvus/uv.ts)
     * on this launcher's HostFacts record: platform, env, and home in one
     * hand-off.
     */
    resolveInstalledUvx() {
        return resolveUvx(this.hostFacts);
    }
    /**
     * InstallUv spawns the OS-native astral installer through the spawner,
     * taking command and argv from core's per-OS uvInstallCommand table. The
     * blocks are keyed per OS because `sh` is not a binary on Windows; the
     * PowerShell installer lays `uvx.exe` into %USERPROFILE%\.local\bin, which
     * resolveInstalledUvx probes without PATH surgery. Either installer needs
     * network; offline it fails and resolution still returns null, which turns
     * into the actionable uvx-not-found error.
     */
    async installUv() {
        const install = uvInstallCommand(this.hostFacts.platform);
        try {
            const child = this.spawner(install.command, [...install.args], this.childSpawnOptions());
            // Whichever event lands first settles the run; a spawn that fails to
            // start emits 'error' and never emits 'exit'. Without the error
            // listener, Node rethrows that event as an uncaughtException through
            // the host.
            const outcome = await new Promise((resolve) => {
                child.once('exit', (exitCode) => resolve({ code: exitCode }));
                child.once('error', (error) => resolve({ error: error.message }));
            });
            if ('error' in outcome) {
                this.log(`uv installer failed to start: ${outcome.error}`);
                return null;
            }
            if (outcome.code !== 0) {
                this.log(`uv installer exited with code ${outcome.code}`);
            }
            // Clean or failed exit both re-resolve: a fresh install lands in a
            // candidate directory either way, and a failed run may have been a
            // re-install over a working uv.
            return this.resolveInstalledUvx();
        }
        catch (error) {
            this.log(`uv auto-install failed: ${describeError(error)}`);
            return null;
        }
    }
    /**
     * RetireLegacyDataDir moves aside a milvus-lite 2.x single-file database
     * before 3.x starts in the same path. 3.x cannot read 2.x files and the
     * upstream provides no migration, so the loud move-plus-rebuild is the
     * only honest path (docs/research/milvus-transformers-findings.md §2.3).
     */
    retireLegacyDataDir(dataDir) {
        let stats;
        try {
            stats = statSync(dataDir);
        }
        catch {
            return; // fresh path: nothing to retire
        }
        if (!stats.isFile()) {
            return;
        }
        const moved = `${dataDir}.legacy-2x-${Date.now()}`;
        renameSync(dataDir, moved);
        this.log(`milvus-lite: moved legacy 2.x single-file database ${dataDir} to ${moved}; `
            + '3.x cannot read 2.x databases and no migration exists. The index rebuilds from the vaults.');
    }
    /** ChildExitAfterKill waits graceMs for the killed child to exit. */
    childExitAfterKill(child) {
        return new Promise((resolve) => {
            let settled = false;
            const settle = (exited) => {
                if (settled) {
                    return;
                }
                settled = true;
                clearTimeout(timer);
                resolve(exited);
            };
            const timer = setTimeout(() => settle(false), this.killGraceMs);
            timer.unref?.();
            child.once('exit', () => settle(true));
        });
    }
    removePortFile(portFile) {
        if (!portFile) {
            return;
        }
        try {
            unlinkSync(portFile);
        }
        catch {
            // already gone: nothing to undo
        }
    }
}
/** DefaultSpawner is the production LiteSpawner over node:child_process. */
const defaultSpawner = (command, args, options) => nodeSpawn(command, [...args], options);
/**
 * DefaultProcessKiller is the production kill seam. On Windows a defined pid
 * is tree-killed with `taskkill /PID <pid> /T /F`, because uvx.exe is a
 * launcher and only a /T tree kill reaches the Python milvus-lite grandchild
 * that holds the data-dir LOCK. A pid-less child and every POSIX child get
 * the SIGTERM then SIGKILL ladder: the escalation is scheduled at
 * killGraceMs and cancelled when the child reports its own exit.
 */
export function defaultProcessKiller(killGraceMs, spawn = nodeTaskkill) {
    return (child, platform) => {
        if (platform === 'windows' && child.pid !== undefined) {
            // The error listener matters: a host without taskkill (not a real
            // Windows install) would otherwise rethrow the 'error' event as an
            // uncaughtException through the host.
            const killer = spawn('taskkill', ['/PID', String(child.pid), '/T', '/F']);
            killer.once('error', () => undefined);
            return;
        }
        child.kill('SIGTERM');
        let exited = false;
        const escalate = setTimeout(() => {
            if (!exited) {
                child.kill('SIGKILL');
            }
        }, killGraceMs);
        escalate.unref?.();
        child.once('exit', () => {
            exited = true;
            clearTimeout(escalate);
        });
    };
}
/** NodeTaskkill is the production TaskkillSpawn; nothing to read back. */
const nodeTaskkill = (command, args) => nodeSpawn(command, [...args], { stdio: 'ignore' });
/** FreePort asks the OS for an unused ephemeral TCP port on loopback. */
async function freePort() {
    const server = createServer();
    await new Promise((resolve) => {
        server.listen(0, LOOPBACK_HOST, () => resolve());
    });
    const { port } = server.address();
    await new Promise((resolve) => {
        server.close(() => resolve());
    });
    return port;
}
/** LoopbackAddress builds the loopback host:port the launcher binds and probes. */
function loopbackAddress(port) {
    return `${LOOPBACK_HOST}:${port}`;
}
/**
 * AlreadyDisposedError is the one already-disposed refusal, thrown by
 * start() on a disposed launcher and by the attachOrSpawn adoption guard
 * when dispose won the race against readiness.
 */
function alreadyDisposedError() {
    return new Error('milvus launcher: already disposed');
}
/** ReadPortFile parses <dataDir>/.memlite.json; unreadable files are absent. */
function readPortFile(portFile) {
    try {
        const parsed = JSON.parse(readFileSync(portFile, 'utf8'));
        if (typeof parsed?.port !== 'number' || !Number.isInteger(parsed.port)) {
            return null;
        }
        return { port: parsed.port, pid: typeof parsed.pid === 'number' ? parsed.pid : null };
    }
    catch {
        return null;
    }
}
/** WritePortFile persists the {port,pid} record for a restart to reuse/reap. */
function writePortFile(portFile, record) {
    writeFileSync(portFile, `${JSON.stringify(record)}\n`);
}
/** Sleep resolves after ms. */
function sleep(ms) {
    return new Promise((resolve) => {
        setTimeout(resolve, ms);
    });
}
//# sourceMappingURL=launcher.js.map

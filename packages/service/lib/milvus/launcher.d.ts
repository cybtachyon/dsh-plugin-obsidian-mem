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
import { type HostPlatform } from '../../../core/lib/index.js';
import { type HostFacts } from '../host-facts.js';
import type { ProbeFactory } from './client.js';
/**
 * MilvusLiteVersion pins the certified milvus-lite release passed to
 * `uvx --from milvus-lite==<PIN>`. 3.x storage is a directory layout 2.x
 * cannot read and there is no migration, so an upstream release must never
 * silently change storage semantics under a live index (findings §5.2.9).
 */
export declare const MILVUS_LITE_VERSION = "3.2.2";
/** LiteVersionPrefix is what identifies a lite server in getVersion output. */
export declare const LITE_VERSION_PREFIX = "milvus_lite";
/** PortFileName is the port/pid record under dataDir; lite itself writes none. */
export declare const PORT_FILE_NAME = ".memlite.json";
/** Launcher mode: 'spawn' owns a child; 'external' only connects. */
export type MilvusLauncherMode = 'spawn' | 'external';
/** Config for the Milvus-Lite backend. */
export interface MilvusLauncherConfig {
    /** Default 'spawn'. 'external' skips spawning and uses address. */
    mode?: MilvusLauncherMode;
    /** external mode: host:port of an already-running Milvus. */
    address?: string;
    /** spawn mode: fixed localhost port; default: free ephemeral port. */
    port?: number;
    /** lite data directory (3.x: a directory, not a file); default dbDir(hostFacts.home). */
    dataDir?: string;
    /** uvx path override used as given; default: resolveUvx candidate sweep. */
    uvxPath?: string;
}
/** Minimal process view the launcher needs; ChildProcess satisfies it. */
export interface LiteChild {
    readonly pid?: number | undefined;
    kill(signal?: NodeJS.Signals | number): boolean;
    once(event: 'exit', listener: (code: number | null, signal: NodeJS.Signals | null) => void): unknown;
    once(event: 'error', listener: (error: Error) => void): unknown;
    readonly stderr: {
        on(event: 'data', listener: (chunk: string | Buffer) => void): unknown;
    } | null;
}
/** Spawn options the launcher always passes. */
export interface LiteSpawnOptions {
    env: NodeJS.ProcessEnv;
    stdio: ['ignore', 'pipe', 'pipe'];
    detached: false;
}
/** LiteSpawner injects the process factory; tests stub it, production spawns. */
export type LiteSpawner = (command: string, args: readonly string[], options: LiteSpawnOptions) => LiteChild;
/**
 * ProcessKiller terminates one owned child. Every launcher teardown call
 * site routes through this one seam (TASK-007): the default
 * {@link defaultProcessKiller} tree-kills the process on Windows and applies
 * the SIGTERM then SIGKILL ladder elsewhere.
 */
export type ProcessKiller = (child: LiteChild, platform: HostPlatform) => void;
/**
 * TaskkillSpawn is the narrow spawn view {@link defaultProcessKiller} uses
 * for the Windows tree kill; tests inject a recorder so the `taskkill` argv
 * is asserted without a Windows host. The returned handle only owes an
 * 'error' listener.
 */
export type TaskkillSpawn = (command: string, args: readonly string[]) => {
    once(event: 'error', listener: (error: Error) => void): unknown;
};
/** Seeded constructor options; every process/client touch point is injectable. */
export interface MilvusLauncherOptions {
    config?: MilvusLauncherConfig;
    spawner?: LiteSpawner;
    probeFactory?: ProbeFactory;
    /**
     * The one host fact set (platform, env, home) behind uvx resolution, the
     * OS-keyed uv install, the children's env, and the kill path; default
     * {@link defaultHostFacts}. The service forwards the record it composed
     * from its own seams so both components run on the same facts (TASK-009).
     */
    hostFacts?: HostFacts;
    /** Loud lines (degraded state, legacy moves); default console.warn. */
    log?: (message: string) => void;
    readinessTimeoutMs?: number;
    readinessIntervalMs?: number;
    probeTimeoutMs?: number;
    killGraceMs?: number;
    /**
     * The one process-kill seam; default {@link defaultProcessKiller} with
     * this killGraceMs: a `taskkill /PID <pid> /T /F` tree kill on Windows,
     * the SIGTERM then SIGKILL ladder elsewhere.
     */
    processKiller?: ProcessKiller;
    respawnBaseDelayMs?: number;
    respawnMaxDelayMs?: number;
}
/** What a successful start() reports. */
export interface MilvusStartResult {
    /** host:port the service connects to. */
    address: string;
    /** Server version from getVersion, e.g. `milvus_lite-3.2.2`. */
    version: string;
    /** True when this launcher spawned the child; false on attach/external. */
    spawned: boolean;
}
/** Thrown when the data-dir LOCK belongs to another process. */
export declare class MilvusDataDirLockedError extends Error {
}
/** Thrown when a non-lite Milvus answers on the spawn-mode port. */
export declare class MilvusForeignServerError extends Error {
}
/**
 * MilvusLauncherLike is the launcher slice service.ts drives. MilvusLauncher
 * is its only implementation, so the view sits beside the class it describes
 * (PLAN-explicit-interfaces TASK-005).
 */
export interface MilvusLauncherLike {
    start(): Promise<MilvusStartResult>;
    dispose(): Promise<void>;
    readonly degraded: boolean;
    readonly address: string | null;
}
/**
 * MilvusLauncher implements the verified bootstrap lifecycle. Constructing
 * it starts nothing; start() attach-or-spawns single-flight, dispose() tears
 * down, and an unexpected child exit flips degraded and backs off to
 * respawn. Implements MilvusLauncherLike, the slice service.ts drives.
 */
export declare class MilvusLauncher implements MilvusLauncherLike {
    private readonly config;
    private readonly spawner;
    private readonly probeFactory;
    private readonly hostFacts;
    private readonly log;
    private readonly readinessTimeoutMs;
    private readonly readinessIntervalMs;
    private readonly probeTimeoutMs;
    private readonly killGraceMs;
    private readonly processKiller;
    private readonly respawnBaseDelayMs;
    private readonly respawnMaxDelayMs;
    private startPromise;
    private activeResult;
    private child;
    private ownedPortFile;
    private readonly killedChildren;
    private respawnTimer;
    private respawnAttempt;
    private degradedState;
    private disposed;
    constructor(options?: MilvusLauncherOptions);
    /** Degraded reports a dead owned child awaiting respawn (index offline). */
    get degraded(): boolean;
    /** Address reports the live backend, or null before start / after crash. */
    get address(): string | null;
    /** OwnedChild exposes the live spawned child for status and tests. */
    get ownedChild(): LiteChild | null;
    /**
     * Start attaches to a live lite server or spawns one, returning once the
     * backend is health-checked. Concurrent calls share one flight.
     */
    start(): Promise<MilvusStartResult>;
    /**
     * Dispose stops respawns, tears down an owned child through the
     * processKiller seam (a taskkill tree kill on Windows; SIGTERM then
     * SIGKILL after the grace window elsewhere; lite has no shutdown RPC),
     * waits the grace window for its exit, and clears the port file. A
     * dispose that lands while a start is still polling for readiness owns
     * no child yet and tears down nothing itself: the adoption guard in
     * attachOrSpawn kills that child instead (TASK-012).
     */
    dispose(): Promise<void>;
    /**
     * KillChild routes one owned child through the processKiller seam and
     * books it as killed so its expected exit never flips degraded. Re-seating
     * the set here is the memory bound: a superseded entry cannot matter,
     * because a killed child never becomes `this.child` and onChildExit's
     * identity check already covers its late exit.
     */
    private killChild;
    private runStart;
    /** StartExternal connects to a user-managed Milvus and never spawns. */
    private startExternal;
    /**
     * AttachOrSpawn follows findings §5.2: legacy-layout check, port file,
     * attach-if-ours probe, uvx resolution, the pinned spawn command,
     * readiness, and the lock-owner path. Readiness that answers after a
     * dispose landed refuses adoption: the child goes through killChild and
     * start rejects with the already-disposed error (TASK-012).
     */
    private attachOrSpawn;
    /**
     * AttachLockedOwner is the findings §5.2 lock-owner path: another process
     * took the data-dir LOCK while this child was booting (the lock error is
     * only ever raised after the child exited, so no kill is owed here).
     * Attaches to that owner through the previously recorded port and restores
     * its port file over the one this run wrote; throws when no owner answers.
     */
    private attachLockedOwner;
    /** TryAttach attaches when a milvus-lite answers; foreign servers throw. */
    private tryAttach;
    /**
     * WithProbe opens one short-lived probe against address, waits for its
     * channel, hands it to `use`, and always releases it. Every probe this
     * launcher opens goes through here, so no path leaks a connection pool.
     */
    private withProbe;
    /** SpawnLite runs the one command verified in findings §5.1, pinned. */
    private spawnLite;
    /**
     * ChildSpawnOptions builds the spawn options shared by the lite child and
     * the uv installer: piped stdio keeps stderr and exit observable, the env
     * copy keeps children from mutating the host's, and no detach keeps the
     * child in the host's process group; on Windows the whole uvx process
     * tree is instead reaped by the taskkill /T seam (TASK-007).
     */
    private childSpawnOptions;
    /**
     * WaitForReady is the SDK-3.0.6 replacement for the nonexistent
     * waitForMilvusReady: poll health + version until the deadline
     * (findings §4.1, §5.2.4). Each poll builds a FRESH probe client: a gRPC
     * channel constructed against a not-yet-listening port never recovers
     * against milvus-lite (verified 2026-11-12: TCP opens later, but the
     * stuck channel answers UNAVAILABLE forever), while a client constructed
     * after the port listens connects immediately.
     */
    private waitForReady;
    /** ChildDiedError classifies a spawn that exited before readiness. */
    private childDiedError;
    /** OnChildExit flips degraded and schedules a backed-off respawn. */
    private onChildExit;
    private scheduleRespawn;
    /**
     * EnsureUvx takes the config.uvxPath override verbatim, else resolveUvx
     * over this host's platform/env/home, else the uv auto-install. The
     * not-found copy names the installer command for this host OS.
     */
    private ensureUvx;
    /**
     * ResolveInstalledUvx runs the one shared service resolver (milvus/uv.ts)
     * on this launcher's HostFacts record: platform, env, and home in one
     * hand-off.
     */
    private resolveInstalledUvx;
    /**
     * InstallUv spawns the OS-native astral installer through the spawner,
     * taking command and argv from core's per-OS uvInstallCommand table. The
     * blocks are keyed per OS because `sh` is not a binary on Windows; the
     * PowerShell installer lays `uvx.exe` into %USERPROFILE%\.local\bin, which
     * resolveInstalledUvx probes without PATH surgery. Either installer needs
     * network; offline it fails and resolution still returns null, which turns
     * into the actionable uvx-not-found error.
     */
    private installUv;
    /**
     * RetireLegacyDataDir moves aside a milvus-lite 2.x single-file database
     * before 3.x starts in the same path. 3.x cannot read 2.x files and the
     * upstream provides no migration, so the loud move-plus-rebuild is the
     * only honest path (docs/research/milvus-transformers-findings.md §2.3).
     */
    private retireLegacyDataDir;
    /** ChildExitAfterKill waits graceMs for the killed child to exit. */
    private childExitAfterKill;
    private removePortFile;
}
/**
 * DefaultProcessKiller is the production kill seam. On Windows a defined pid
 * is tree-killed with `taskkill /PID <pid> /T /F`, because uvx.exe is a
 * launcher and only a /T tree kill reaches the Python milvus-lite grandchild
 * that holds the data-dir LOCK. A pid-less child and every POSIX child get
 * the SIGTERM then SIGKILL ladder: the escalation is scheduled at
 * killGraceMs and cancelled when the child reports its own exit.
 */
export declare function defaultProcessKiller(killGraceMs: number, spawn?: TaskkillSpawn): ProcessKiller;
//# sourceMappingURL=launcher.d.ts.map

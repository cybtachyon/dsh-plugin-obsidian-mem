import { chmodSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  defaultProcessKiller,
  MILVUS_LITE_VERSION,
  MilvusDataDirLockedError,
  MilvusForeignServerError,
  MilvusLauncher,
  PORT_FILE_NAME,
  type LiteSpawnOptions,
  type MilvusLauncherOptions,
  type TaskkillSpawn,
} from '../src/milvus/launcher.ts'
import { defaultHostFacts, type HostFacts } from '../src/host-facts.ts'
import type { MilvusProbe } from '../src/milvus/client.ts'

/**
 * Unit tests for the Milvus-Lite launcher: every external process goes
 * through the injected LiteSpawner stub and every gRPC touch point through
 * an injected probe stub, so this tier never spawns uvx or binds a server.
 * The verified spawn argv, port-file lifecycle, attach/foreign/lock paths,
 * degraded respawn, and teardown are all asserted here; the live uvx tier
 * lives in milvus-live.spec.ts (RUN_LIVE=1 only).
 */

type ExitListener = (code: number | null, signal: NodeJS.Signals | null) => void
type ErrorListener = (error: Error) => void

/** FakeChild is a LiteChild test double: signals, stderr, error, exit are manual. */
class FakeChild {
  readonly pid: number | undefined
  readonly killSignals: string[] = []
  private readonly exitListeners: ExitListener[] = []
  private readonly errorListeners: ErrorListener[] = []
  private readonly stderrListeners: Array<(chunk: string | Buffer) => void> = []
  readonly stderr = {
    on: (event: string, listener: (chunk: string | Buffer) => void): unknown => {
      if (event === 'data') {
        this.stderrListeners.push(listener)
      }
      return this
    },
  }

  constructor(pid: number | undefined) {
    this.pid = pid
  }

  kill(signal?: NodeJS.Signals | number): boolean {
    this.killSignals.push(String(signal ?? 'SIGTERM'))
    return true
  }

  once(event: string, listener: ExitListener | ErrorListener): unknown {
    if (event === 'exit') {
      this.exitListeners.push(listener as ExitListener)
    } else if (event === 'error') {
      this.errorListeners.push(listener as ErrorListener)
    }
    return this
  }

  /** emitError replays a child 'error' event (e.g. spawn ENOENT). */
  emitError(message: string): void {
    for (const listener of [...this.errorListeners]) {
      listener(new Error(message))
    }
  }

  emitStderr(text: string): void {
    for (const listener of this.stderrListeners) {
      listener(text)
    }
  }

  emitExit(code: number | null, signal: NodeJS.Signals | null = null): void {
    for (const listener of [...this.exitListeners]) {
      listener(code, signal)
    }
  }
}

interface SpawnCall {
  command: string
  args: readonly string[]
  options: LiteSpawnOptions
  child: FakeChild
}

/** Recording spawner stub; onSpawn hooks let tests react to each spawn. */
function recordingSpawner(onSpawn?: (call: SpawnCall) => void) {
  const calls: SpawnCall[] = []
  let nextPid = 41_000
  const spawner = (command: string, args: readonly string[], options: LiteSpawnOptions) => {
    const child = new FakeChild(nextPid)
    nextPid += 1
    const call = { command, args, options, child }
    calls.push(call)
    onSpawn?.(call)
    return child
  }
  return { calls, spawner }
}

/**
 * FakeProbe answers health/version while isAlive() is true; everything else
 * rejects like an unconnected gRPC channel.
 */
class FakeProbe implements MilvusProbe {
  readonly connectPromise = Promise.resolve()
  private healthCalls = 0

  constructor(
    private readonly behavior: {
      isAlive: () => boolean
      version: string
      healthyAfter?: number
    },
  ) {}

  async checkHealth(): Promise<{ isHealthy: boolean }> {
    if (!this.behavior.isAlive()) {
      throw new Error('14 UNAVAILABLE: No connection established')
    }
    this.healthCalls += 1
    const healthyAfter = this.behavior.healthyAfter ?? 0
    return { isHealthy: this.healthCalls > healthyAfter }
  }

  async getVersion(): Promise<{ version: string }> {
    if (!this.behavior.isAlive()) {
      throw new Error('14 UNAVAILABLE: No connection established')
    }
    return { version: this.behavior.version }
  }

  close(): void {}
}

const LITE_VERSION = `milvus_lite-${MILVUS_LITE_VERSION}`

function portOf(address: string): string {
  const port = address.split(':').at(-1)
  if (!port) {
    throw new Error(`no port in ${address}`)
  }
  return port
}

const cleanups: Array<() => void> = []

/** makeLauncher builds a launcher with fast timers and stub seams. */
function makeLauncher(
  options: Omit<MilvusLauncherOptions, 'hostFacts'> & {
    dataDir: string
    /** Partial facts merged over the runner's platform with a sandboxed PATH. */
    hostFacts?: Partial<HostFacts>
  },
): MilvusLauncher {
  const { hostFacts, ...rest } = options
  const launcher = new MilvusLauncher({
    readinessTimeoutMs: 1_000,
    readinessIntervalMs: 1,
    killGraceMs: 20,
    respawnBaseDelayMs: 1,
    respawnMaxDelayMs: 10,
    log: () => undefined,
    // The kill seam defaults to a no-op: the real defaultProcessKiller's
    // Windows branch spawns taskkill, and on a win32 runner that would aim
    // a real /T /F at the fake pids here. Cases that pin kill behavior
    // inject their own killer or defaultProcessKiller itself.
    processKiller: () => undefined,
    ...rest,
    hostFacts: {
      ...defaultHostFacts(),
      env: { PATH: '' },
      ...hostFacts,
    },
  })
  cleanups.push(() => {
    void launcher.dispose().catch(() => undefined)
  })
  return launcher
}

function tempDataDir(prefix = 'memlite-'): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  cleanups.push(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

afterEach(() => {
  while (cleanups.length) {
    cleanups.pop()!()
  }
})

describe('MilvusLauncher spawn mode', () => {
  it('spawns the pinned verified command once and records {port,pid}', async () => {
    const dataDir = tempDataDir()
    let alive = false
    const { calls, spawner } = recordingSpawner(() => {
      alive = true
    })
    const launcher = makeLauncher({
      dataDir,
      config: { dataDir, uvxPath: '/fake/uvx' },
      spawner,
      probeFactory: () => new FakeProbe({ isAlive: () => alive, version: LITE_VERSION }),
    })

    const [first, second] = await Promise.all([launcher.start(), launcher.start()])

    expect(first).toEqual(second)
    expect(first.spawned).toBe(true)
    expect(first.version).toBe(LITE_VERSION)
    // One flight, one child.
    expect(calls).toHaveLength(1)
    const call = calls[0]!
    expect(call.command).toBe('/fake/uvx')
    expect(call.args).toEqual([
      '--with',
      'pymilvus',
      '--from',
      `milvus-lite==${MILVUS_LITE_VERSION}`,
      'milvus-lite',
      'server',
      '--data-dir',
      dataDir,
      '--host',
      '127.0.0.1',
      '--port',
      portOf(first.address),
    ])
    expect(call.options.stdio).toEqual(['ignore', 'pipe', 'pipe'])
    expect(call.options.detached).toBe(false)
    expect(launcher.address).toBe(first.address)

    const record = JSON.parse(readFileSync(join(dataDir, PORT_FILE_NAME), 'utf8')) as {
      port: number
      pid: number | null
    }
    expect(record.port).toBe(Number(portOf(first.address)))
    expect(record.pid).toBe(call.child.pid)
  })

  it('attaches without spawning when a milvus-lite answers on the recorded port', async () => {
    const dataDir = tempDataDir()
    const recordedAddress = '127.0.0.1:54321'
    writeFileSync(
      join(dataDir, PORT_FILE_NAME),
      `${JSON.stringify({ port: 54_321, pid: 999 })}\n`,
    )
    const { calls, spawner } = recordingSpawner()
    const launcher = makeLauncher({
      dataDir,
      config: { dataDir, uvxPath: '/fake/uvx' },
      spawner,
      probeFactory: (address) =>
        new FakeProbe({
          isAlive: () => address === recordedAddress,
          version: LITE_VERSION,
        }),
    })

    const result = await launcher.start()

    expect(result).toEqual({ address: recordedAddress, version: LITE_VERSION, spawned: false })
    expect(calls).toHaveLength(0)
    // The owner's port file must survive an attach.
    expect(readFileSync(join(dataDir, PORT_FILE_NAME), 'utf8')).toContain('54321')
  })

  it('refuses a foreign full-Milvus answering where spawn mode expected lite', async () => {
    const dataDir = tempDataDir()
    writeFileSync(join(dataDir, PORT_FILE_NAME), JSON.stringify({ port: 19_530, pid: 7 }))
    const launcher = makeLauncher({
      dataDir,
      config: { dataDir, uvxPath: '/fake/uvx' },
      spawner: recordingSpawner().spawner,
      probeFactory: () =>
        new FakeProbe({ isAlive: () => true, version: 'v3.0.0-full-standalone' }),
    })

    await expect(launcher.start()).rejects.toThrow(MilvusForeignServerError)
  })

  it('retries health, then fails with the offline-cold-start hint on timeout', async () => {
    const dataDir = tempDataDir()
    const { calls, spawner } = recordingSpawner()
    const launcher = makeLauncher({
      dataDir,
      config: { dataDir, uvxPath: '/fake/uvx' },
      spawner,
      // Pin the POSIX ladder for the failed-startup kill: the harness
      // no-ops the seam, so the SIGTERM the case asserts comes from the
      // injected default killer over a pinned platform.
      hostFacts: { platform: 'linux' },
      processKiller: defaultProcessKiller(20),
      probeFactory: () => new FakeProbe({ isAlive: () => false, version: LITE_VERSION }),
      readinessTimeoutMs: 60,
    })

    await expect(launcher.start()).rejects.toThrow(/no healthy milvus-lite[\s\S]*cold uvx/)
    // The failed startup must not leave a child or a stale port file.
    expect(calls[0]!.child.killSignals).toContain('SIGTERM')
    expect(() => readFileSync(join(dataDir, PORT_FILE_NAME), 'utf8')).toThrow()
  })

  it('rejects start naming the program and host when the lite child emits error', async () => {
    const dataDir = tempDataDir()
    const { spawner } = recordingSpawner((call) => {
      setImmediate(() => call.child.emitError('spawn /no/such/uvx ENOENT'))
    })
    const launcher = makeLauncher({
      dataDir,
      config: { dataDir, uvxPath: '/no/such/uvx' },
      spawner,
      hostFacts: { platform: 'windows' },
      // A windows failed start reaches the kill seam; keep the tier spawn-free.
      processKiller: () => undefined,
      probeFactory: () => new FakeProbe({ isAlive: () => false, version: LITE_VERSION }),
      // Far beyond the vitest timeout: only the early bail settles start().
      readinessTimeoutMs: 30_000,
    })

    await expect(launcher.start()).rejects.toThrow(
      /\/no\/such\/uvx failed to start on this windows host: spawn \/no\/such\/uvx ENOENT/,
    )
  })

  it('stops readiness polling early when the spawn errored', async () => {
    const dataDir = tempDataDir()
    let probes = 0
    const { spawner } = recordingSpawner((call) => {
      setImmediate(() => call.child.emitError('spawn uvx ENOENT'))
    })
    const launcher = makeLauncher({
      dataDir,
      config: { dataDir, uvxPath: 'uvx' },
      spawner,
      // Pin the ladder: the default processKiller's kill path is platform-keyed.
      hostFacts: { platform: 'linux' },
      probeFactory: () => {
        probes += 1
        return new FakeProbe({ isAlive: () => false, version: LITE_VERSION })
      },
      readinessTimeoutMs: 1_000,
      readinessIntervalMs: 5,
    })

    await expect(launcher.start()).rejects.toThrow(/failed to start/)
    // The full budget is ~200 probes at 1000 ms / 5 ms; the bail lands after
    // the single in-flight attempt.
    expect(probes).toBeLessThan(10)
  })

  it('classifies a DataDirLockedError exit and attaches to the owner', async () => {
    const dataDir = tempDataDir()
    const ownerAddress = '127.0.0.1:54321'
    writeFileSync(join(dataDir, PORT_FILE_NAME), JSON.stringify({ port: 54_321, pid: 777 }))
    let ownerUp = false
    const { calls, spawner } = recordingSpawner()
    const launcher = makeLauncher({
      dataDir,
      config: { dataDir, uvxPath: '/fake/uvx' },
      spawner,
      probeFactory: (address) =>
        new FakeProbe({
          isAlive: () => ownerUp && address === ownerAddress,
          version: LITE_VERSION,
        }),
      readinessTimeoutMs: 2_000,
    })

    const starting = launcher.start()
    await vi.waitFor(() => expect(calls.length).toBe(1))
    const child = calls[0]!.child
    ownerUp = true // the real owner finished booting and grabs the lock
    child.emitStderr(`milvus_lite.exceptions.${'DataDirLockedError'}: another process holds the lock on '${dataDir}'`)
    child.emitExit(1, null)

    const result = await starting

    expect(result).toEqual({ address: ownerAddress, version: LITE_VERSION, spawned: false })
    // The owner's original {port,pid} record was restored over ours.
    const record = JSON.parse(readFileSync(join(dataDir, PORT_FILE_NAME), 'utf8')) as {
      port: number
      pid: number | null
    }
    expect(record).toEqual({ port: 54_321, pid: 777 })
  })

  it('fails with an actionable lock message when the owner is unreachable', async () => {
    const dataDir = tempDataDir()
    const { calls, spawner } = recordingSpawner()
    const launcher = makeLauncher({
      dataDir,
      config: { dataDir, uvxPath: '/fake/uvx' },
      spawner,
      probeFactory: () => new FakeProbe({ isAlive: () => false, version: LITE_VERSION }),
      readinessTimeoutMs: 2_000,
    })

    const starting = launcher.start()
    await vi.waitFor(() => expect(calls.length).toBe(1))
    calls[0]!.child.emitStderr(`milvus_lite.exceptions.${'DataDirLockedError'}: locked`)
    calls[0]!.child.emitExit(1, null)

    await expect(starting).rejects.toThrow(MilvusDataDirLockedError)
    await expect(starting).rejects.toThrow(/Stop the other plugin instance/)
  })

  it('moves a legacy 2.x single-file database aside and logs loudly', async () => {
    const parent = tempDataDir()
    const dataDir = join(parent, 'memory.db')
    writeFileSync(dataDir, 'legacy 2.x single-file db')
    const logs: string[] = []
    let alive = false
    const { spawner } = recordingSpawner(() => {
      alive = true
    })
    const launcher = makeLauncher({
      dataDir,
      config: { dataDir, uvxPath: '/fake/uvx' },
      spawner,
      probeFactory: () => new FakeProbe({ isAlive: () => alive, version: LITE_VERSION }),
      log: (message) => logs.push(message),
    })

    await launcher.start()

    expect(() => readFileSync(dataDir, 'utf8')).toThrow() // original path is gone
    const moved = readdirNames(parent).find((name) => name.startsWith('memory.db.legacy-2x-'))
    expect(moved).toBeDefined()
    expect(logs.some((line) => line.includes('legacy 2.x') && line.includes('no migration'))).toBe(
      true,
    )
  })

  it('marks degraded on unexpected child exit and respawns with backoff', async () => {
    const dataDir = tempDataDir()
    let alive = false
    const { calls, spawner } = recordingSpawner(() => {
      alive = true
    })
    const launcher = makeLauncher({
      dataDir,
      config: { dataDir, uvxPath: '/fake/uvx' },
      spawner,
      probeFactory: () => new FakeProbe({ isAlive: () => alive, version: LITE_VERSION }),
    })

    const first = await launcher.start()
    expect(calls).toHaveLength(1)

    // Crash: server down, child gone.
    alive = false
    calls[0]!.child.emitExit(null, 'SIGKILL')
    expect(launcher.degraded).toBe(true)

    await vi.waitFor(() => expect(calls.length).toBe(2), { timeout: 2_000 })
    await vi.waitFor(() => expect(launcher.degraded).toBe(false), { timeout: 2_000 })
    expect(launcher.address).toBe(first.address) // recorded port reused
    expect(calls[1]!.args).toContain(portOf(first.address))
  })

  it('keeps respawning with backoff when the respawn itself fails', async () => {
    const dataDir = tempDataDir()
    let alive = false
    const { calls, spawner } = recordingSpawner(() => {
      // first spawn lives; respawn spawns never come up and exit
      if (calls.length > 1) {
        const dead = calls.at(-1)!.child
        setImmediate(() => dead.emitExit(1, null))
      } else {
        alive = true
      }
    })
    const logs: string[] = []
    const launcher = makeLauncher({
      dataDir,
      config: { dataDir, uvxPath: '/fake/uvx' },
      spawner,
      probeFactory: () => new FakeProbe({ isAlive: () => alive, version: LITE_VERSION }),
      readinessTimeoutMs: 30,
      log: (message) => logs.push(message),
    })

    await launcher.start()
    alive = false
    calls[0]!.child.emitExit(1, null)
    expect(launcher.degraded).toBe(true)

    // Two failed respawns at least: the loop backs off instead of spinning.
    await vi.waitFor(() => expect(calls.length).toBeGreaterThanOrEqual(3), { timeout: 4_000 })
    expect(launcher.degraded).toBe(true)
    expect(logs.some((line) => line.includes('respawn failed'))).toBe(true)
  })
})

describe('MilvusLauncher uvx resolution', () => {
  it('finds uvx on PATH before probing ~/.local/bin', async () => {
    const dataDir = tempDataDir()
    const binDir = mkdtempSync(join(tmpdir(), 'membins-'))
    cleanups.push(() => rmSync(binDir, { recursive: true, force: true }))
    // Host-native sweep: this case proves the real-fs default probe runs on
    // the runner's own platform facts, so the fixture follows the host's
    // candidate name and executable rule (uvx.exe checked for existence on
    // Windows, extension-less uvx plus the exec bit elsewhere).
    const platform = defaultHostFacts().platform
    const uvx = join(binDir, platform === 'windows' ? 'uvx.exe' : 'uvx')
    writeFileSync(uvx, '#!/bin/sh\n')
    if (platform !== 'windows') {
      chmodSync(uvx, 0o755)
    }
    let alive = false
    const { calls, spawner } = recordingSpawner(() => {
      alive = true
    })
    const launcher = makeLauncher({
      dataDir,
      config: { dataDir },
      spawner,
      hostFacts: { env: { PATH: binDir }, home: dataDir },
      probeFactory: () => new FakeProbe({ isAlive: () => alive, version: LITE_VERSION }),
    })

    await launcher.start()

    expect(calls[0]!.command).toBe(uvx)
  })

  it('resolves uvx.exe from PATH on an injected windows host', async () => {
    const dataDir = tempDataDir()
    const binDir = mkdtempSync(join(tmpdir(), 'membins-win-'))
    cleanups.push(() => rmSync(binDir, { recursive: true, force: true }))
    // Windows name only; the probe checks F_OK there, so no chmod needed.
    writeFileSync(join(binDir, 'uvx.exe'), 'fake uvx.exe\n')
    let alive = false
    const { calls, spawner } = recordingSpawner(() => {
      alive = true
    })
    const launcher = makeLauncher({
      dataDir,
      config: { dataDir },
      spawner,
      hostFacts: { platform: 'windows', env: { PATH: binDir }, home: dataDir },
      probeFactory: () => new FakeProbe({ isAlive: () => alive, version: LITE_VERSION }),
    })

    await launcher.start()

    expect(calls[0]!.command).toBe(join(binDir, 'uvx.exe'))
  })

  it('takes a configured uvxPath verbatim without probing the candidate sweep (TASK-014)', async () => {
    // Empty PATH and a home with no uv install: only the resolver's
    // override rule can answer here. A dropped override would fall into
    // the sweep, find nothing, and reach the installer spawn instead, so
    // the single /fake/uvx spawn below pins the verbatim rule.
    const dataDir = tempDataDir()
    let alive = false
    const { calls, spawner } = recordingSpawner(() => {
      alive = true
    })
    const launcher = makeLauncher({
      dataDir,
      config: { dataDir, uvxPath: '/fake/uvx' },
      spawner,
      hostFacts: { platform: 'linux', env: { PATH: '' }, home: dataDir },
      probeFactory: () => new FakeProbe({ isAlive: () => alive, version: LITE_VERSION }),
    })

    await launcher.start()

    expect(calls).toHaveLength(1)
    expect(calls[0]!.command).toBe('/fake/uvx')
  })

  it('names install.ps1 and the uvxPath knob when uvx is absent on a windows host', async () => {
    const dataDir = tempDataDir()
    const { calls, spawner } = recordingSpawner((call) => {
      // The installer exits nonzero: resolution afterwards still finds nothing.
      setImmediate(() => call.child.emitExit(127, null))
    })
    const launcher = makeLauncher({
      dataDir,
      config: { dataDir },
      spawner,
      hostFacts: { platform: 'windows', env: { PATH: '' }, home: dataDir }, // no uv install dirs under this home
      probeFactory: () => new FakeProbe({ isAlive: () => false, version: LITE_VERSION }),
    })

    const error = await launcher.start().then(
      () => null,
      (caught: unknown) => caught as Error,
    )

    expect(error).toBeInstanceOf(Error)
    const message = error!.message
    expect(message).toMatch(/uvx not found/)
    expect(message).toContain('install.ps1')
    expect(message).toContain('uvxPath')
    // A Windows host never sees the POSIX recipe.
    expect(message).not.toContain('install.sh')
    // The installer call is the PowerShell argv, never a shell line.
    expect(calls).toHaveLength(1)
    expect(calls[0]!.command).toBe('powershell.exe')
    expect(calls[0]!.args).toEqual([
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      'irm https://astral.sh/uv/install.ps1 | iex',
    ])
    expect(calls.some((call) => call.command === 'sh')).toBe(false)
    expect(calls.some((call) => call.args.includes('-c'))).toBe(false)
  })

  it('auto-installs uv when uvx is absent and reports offline on failure', async () => {
    const dataDir = tempDataDir()
    const { calls, spawner } = recordingSpawner((call) => {
      if (call.command === 'sh') {
        setImmediate(() => call.child.emitExit(127, null))
      }
    })
    const launcher = makeLauncher({
      dataDir,
      config: { dataDir },
      spawner,
      // Pin the host: the Linux installer is the sh argv this case asserts.
      // Left on the runner's own facts, a Windows host would run the
      // powershell.exe block and the `sh` lookup would find nothing.
      hostFacts: { platform: 'linux', home: dataDir }, // no .local/bin/uvx inside
      probeFactory: () => new FakeProbe({ isAlive: () => false, version: LITE_VERSION }),
    })

    await expect(launcher.start()).rejects.toThrow(/uvx not found[\s\S]*offline/)
    // The Linux installer call stays the sh argv with the install.sh URL.
    const installer = calls.find((call) => call.command === 'sh')
    expect(installer?.args).toEqual(['-c', 'curl -LsSf https://astral.sh/uv/install.sh | sh'])
  })

  it('raises the uvx-not-found error when the installer child emits error', async () => {
    const dataDir = tempDataDir()
    const logs: string[] = []
    const { calls, spawner } = recordingSpawner((call) => {
      // The installer program itself is missing: 'error' lands, 'exit' never.
      setImmediate(() => call.child.emitError('spawn sh ENOENT'))
    })
    const launcher = makeLauncher({
      dataDir,
      config: { dataDir },
      spawner,
      hostFacts: { platform: 'linux', env: { PATH: '' }, home: dataDir }, // no .local/bin/uvx inside
      log: (message) => logs.push(message),
      probeFactory: () => new FakeProbe({ isAlive: () => false, version: LITE_VERSION }),
    })

    await expect(launcher.start()).rejects.toThrow(/uvx not found[\s\S]*offline/)
    // Only the installer spawn happened; no lite child was attempted.
    expect(calls).toHaveLength(1)
    expect(logs.some((line) => line.includes('uv installer failed to start: spawn sh ENOENT')))
      .toBe(true)
  })
})

describe('MilvusLauncher external mode', () => {
  it('skips spawning entirely and accepts any server version', async () => {
    const { calls, spawner } = recordingSpawner()
    const launcher = makeLauncher({
      dataDir: tempDataDir(),
      config: { mode: 'external', address: 'localhost:19530' },
      spawner,
      probeFactory: () => new FakeProbe({ isAlive: () => true, version: 'v2.6.9-standalone' }),
    })

    const result = await launcher.start()

    expect(result).toEqual({
      address: 'localhost:19530',
      version: 'v2.6.9-standalone',
      spawned: false,
    })
    expect(calls).toHaveLength(0)
  })

  it('requires an address in external mode', async () => {
    const launcher = makeLauncher({
      dataDir: tempDataDir(),
      config: { mode: 'external' },
      spawner: recordingSpawner().spawner,
      probeFactory: () => new FakeProbe({ isAlive: () => true, version: 'x' }),
    })

    await expect(launcher.start()).rejects.toThrow(/external.*requires config\.address/)
  })
})

describe('MilvusLauncher teardown', () => {
  it('kills SIGTERM then SIGKILL after grace and clears the port file', async () => {
    const dataDir = tempDataDir()
    let alive = false
    const { calls, spawner } = recordingSpawner(() => {
      alive = true
    })
    const launcher = makeLauncher({
      dataDir,
      config: { dataDir, uvxPath: '/fake/uvx' },
      spawner,
      // Pin the POSIX ladder by injecting the default killer over a pinned
      // platform: the harness no-ops the seam, so the kill semantics the
      // case asserts are named here, not inherited from the runner.
      hostFacts: { platform: 'linux' },
      processKiller: defaultProcessKiller(20),
      probeFactory: () => new FakeProbe({ isAlive: () => alive, version: LITE_VERSION }),
    })

    await launcher.start()
    const child = calls[0]!.child

    const disposal = launcher.dispose()
    child.emitExit(0, null)
    await disposal

    expect(child.killSignals).toEqual(['SIGTERM'])
    expect(() => readFileSync(join(dataDir, PORT_FILE_NAME), 'utf8')).toThrow()
    // disposed launcher refuses work and a second dispose is safe
    await launcher.dispose()
    await expect(launcher.start()).rejects.toThrow(/disposed/)
  })

  it('escalates to SIGKILL when SIGTERM is ignored', async () => {
    const dataDir = tempDataDir()
    let alive = false
    const { calls, spawner } = recordingSpawner(() => {
      alive = true
    })
    const launcher = makeLauncher({
      dataDir,
      config: { dataDir, uvxPath: '/fake/uvx' },
      spawner,
      // Pin the POSIX ladder by injecting the default killer over a pinned
      // platform (see the SIGTERM case above); the grace windows match.
      hostFacts: { platform: 'linux' },
      processKiller: defaultProcessKiller(10),
      probeFactory: () => new FakeProbe({ isAlive: () => alive, version: LITE_VERSION }),
      killGraceMs: 10,
    })

    await launcher.start()
    await launcher.dispose() // child never emits exit -> escalation

    expect(calls[0]!.child.killSignals).toEqual(['SIGTERM', 'SIGKILL'])
  })

  it('routes a windows dispose through processKiller and sends no signals', async () => {
    const dataDir = tempDataDir()
    let alive = false
    const { calls, spawner } = recordingSpawner(() => {
      alive = true
    })
    const killCalls: Array<{ child: unknown; platform: string }> = []
    const logs: string[] = []
    const launcher = makeLauncher({
      dataDir,
      config: { dataDir, uvxPath: '/fake/uvx' },
      spawner,
      hostFacts: { platform: 'windows' },
      log: (message) => logs.push(message),
      processKiller: (child, platform) => {
        killCalls.push({ child, platform })
      },
      probeFactory: () => new FakeProbe({ isAlive: () => alive, version: LITE_VERSION }),
    })

    await launcher.start()
    const child = calls[0]!.child
    await launcher.dispose() // fake child never exits -> windows logs, never escalates

    expect(killCalls).toHaveLength(1)
    expect(killCalls[0]!.child).toBe(child)
    expect(killCalls[0]!.platform).toBe('windows')
    expect(child.killSignals).toEqual([])
    expect(logs.some((line) => line.includes('taskkill tree kill'))).toBe(true)
    expect(() => readFileSync(join(dataDir, PORT_FILE_NAME), 'utf8')).toThrow()
    // The tree-killed child is a killed child: no degraded flip, no respawn.
    child.emitExit(null, 'SIGKILL')
    expect(launcher.degraded).toBe(false)
  })

  it('kills a child whose readiness answers after dispose already landed', async () => {
    const dataDir = tempDataDir()
    let alive = false
    const { calls, spawner } = recordingSpawner()
    const killCalls: Array<{ child: unknown; platform: string }> = []
    const launcher = makeLauncher({
      dataDir,
      config: { dataDir, uvxPath: '/fake/uvx' },
      spawner,
      processKiller: (child, platform) => {
        killCalls.push({ child, platform })
      },
      probeFactory: () => new FakeProbe({ isAlive: () => alive, version: LITE_VERSION }),
    })

    const starting = launcher.start()
    await vi.waitFor(() => expect(calls.length).toBe(1))
    const child = calls[0]!.child
    // Readiness is still pending: dispose owns no child and kills nothing.
    await launcher.dispose()
    // The server comes up after dispose landed: the adoption guard must
    // reject the child instead of adopting it into a disposed launcher.
    alive = true
    await expect(starting).rejects.toThrow(/already disposed/)

    // One teardown through the seam, its port file cleared.
    expect(killCalls).toHaveLength(1)
    expect(killCalls[0]!.child).toBe(child)
    expect(() => readFileSync(join(dataDir, PORT_FILE_NAME), 'utf8')).toThrow()
    // The killed booking absorbs the exit: no degraded flip, no respawn.
    child.emitExit(null, 'SIGKILL')
    await sleepMs(50)
    expect(calls).toHaveLength(1)
    expect(launcher.degraded).toBe(false)
  })

  it('kills exactly once on a normal dispose after a completed start', async () => {
    const dataDir = tempDataDir()
    let alive = false
    const { calls, spawner } = recordingSpawner(() => {
      alive = true
    })
    const killed: unknown[] = []
    const launcher = makeLauncher({
      dataDir,
      config: { dataDir, uvxPath: '/fake/uvx' },
      spawner,
      processKiller: (child) => {
        killed.push(child)
      },
      probeFactory: () => new FakeProbe({ isAlive: () => alive, version: LITE_VERSION }),
    })

    await launcher.start()
    const child = calls[0]!.child
    const disposal = launcher.dispose()
    child.emitExit(0, null)
    await disposal

    expect(killed).toEqual([child])
    expect(child.killSignals).toEqual([])
    expect(() => readFileSync(join(dataDir, PORT_FILE_NAME), 'utf8')).toThrow()
    expect(launcher.degraded).toBe(false)
  })

  it('an attached (not owned) child is left running and its port file kept', async () => {
    const dataDir = tempDataDir()
    writeFileSync(join(dataDir, PORT_FILE_NAME), JSON.stringify({ port: 54_321, pid: 999 }))
    const launcher = makeLauncher({
      dataDir,
      config: { dataDir, uvxPath: '/fake/uvx' },
      spawner: recordingSpawner().spawner,
      probeFactory: () => new FakeProbe({ isAlive: () => true, version: LITE_VERSION }),
    })

    const result = await launcher.start()
    expect(result.spawned).toBe(false)
    await launcher.dispose()

    expect(readFileSync(join(dataDir, PORT_FILE_NAME), 'utf8')).toContain('54321')
  })
})

describe('defaultProcessKiller', () => {
  it('tree-kills a windows child with taskkill /PID /T /F and an error listener', () => {
    const spawns: Array<{ command: string; args: readonly string[] }> = []
    const handledEvents: string[] = []
    const spawn: TaskkillSpawn = (command, args) => {
      spawns.push({ command, args })
      return {
        once: (event: string): undefined => {
          handledEvents.push(event)
          return undefined
        },
      }
    }
    const child = new FakeChild(41_234)

    defaultProcessKiller(5, spawn)(child, 'windows')

    // /T is the whole-tree kill: uvx.exe's python milvus-lite grandchild
    // must die too, or it keeps the data-dir LOCK.
    expect(spawns).toEqual([{ command: 'taskkill', args: ['/PID', '41234', '/T', '/F'] }])
    expect(handledEvents).toEqual(['error'])
    expect(child.killSignals).toEqual([])
  })

  it('falls back to the signal ladder for a windows child with no pid', () => {
    const child = new FakeChild(undefined)

    defaultProcessKiller(60_000)(child, 'windows') // no spawn: the pid-less branch

    expect(child.killSignals).toEqual(['SIGTERM'])
  })

  it('sends SIGTERM then escalates to SIGKILL after the grace window', async () => {
    const child = new FakeChild(41_999)

    defaultProcessKiller(5)(child, 'linux')
    expect(child.killSignals).toEqual(['SIGTERM'])
    await vi.waitFor(() => expect(child.killSignals).toEqual(['SIGTERM', 'SIGKILL']), {
      timeout: 2_000,
    })
  })

  it('cancels the SIGKILL escalation when the child exits in time', async () => {
    const child = new FakeChild(42_000)

    defaultProcessKiller(20)(child, 'macos')
    child.emitExit(0, null)
    await sleepMs(60)

    expect(child.killSignals).toEqual(['SIGTERM'])
  })
})

/** ReaddirNames lists directory entry names. */
function readdirNames(dir: string): string[] {
  return readdirSync(dir)
}

/** SleepMs resolves after ms; used to prove a cancelled timer stays cancelled. */
function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

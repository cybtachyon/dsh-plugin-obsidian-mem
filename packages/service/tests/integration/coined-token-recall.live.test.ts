/**
 * TASK-001 investigation tier (live, opt-in): the coined-token scratch
 * reproduction scaffold for PLAN-coined-token. Nothing here is faked, and
 * the harness mirrors async-write-bench.live.test.ts where it fits:
 * transformers.js loads `Xenova/multilingual-e5-small` from the real warm
 * cache at `modelCacheDir(osHomedir())` (G13 discipline: never the tmp
 * home, or every run would re-download the model), milvus-lite is spawned
 * for real via MilvusLauncher (uvx, warm cache) into a tmp dbPath, and the
 * note rides the real `memory_write` executor (`executeWrite` from
 * packages/tools/lib/write.js).
 *
 * The difference that matters: the vault is a fresh mkdtemp scratch vault
 * registered as the one SHARED vault, NOT the machinae-game testbed.
 * Nothing under /home/derek/src/machinae-game and nothing under the
 * developer's live ~/.dsh is ever touched: the tmp homeDir and dbDir
 * cover the state, model-config, and Milvus db paths.
 *
 * Token shape (the probe): `cbtok` + Date.now().toString(36) +
 * Date.now().toString(16) + reverse(Date.now().toString(36)), e.g.
 * `cbtoklzq3f4kx18f3d9a2xk4f3qzl` (32 chars at today's epoch; it grows
 * with the clock, never shrinks). Lowercase, letter-led alphanumeric,
 * at least 26 characters, deterministic per run from the load-time
 * timestamp, so no rerun can pre-seed the index. The token lands in
 * index_title, index_description, and the contents body, and
 * memory_write slugs the title into the filename, so it lands there too.
 * No coined word appears anywhere in this note: the token alone is the
 * probe, which is the point of the investigation (the bench's lesson,
 * recorded in its header, is that rare coined WORDS surface while machine
 * tokens do not; TASK-003 pins which dispatch stage kills the token).
 *
 * Settle condition (the settled fact this scaffold measures): the
 * sidecar state file at core PLUGIN_METADATA_REL plus the service
 * indexStatePath seam (`<vault>/.obsidian-mem/metadata/` plus
 * `obsidian-mem-state.json`, the two constants read from
 * core/constants.ts and service/indexer.ts) grows an entry keyed by the
 * note's vault-root-relative path. A state entry means indexing
 * finished; that is the settle condition here, not searchability. The
 * budget is the bench's minutes-wide SETTLE_BUDGET_MS.
 *
 * TASK-002 PLACEHOLDER (instrumented dispatch pass): this file is the
 * scaffold only. TASK-002 grows the instrumented pass HERE: a duplicated
 * dispatchRoutes mirror over the exported search helpers that measures,
 * stage by stage (dense radius, BM25 wake gate, fused floor), what the
 * live pipeline does with this note's token. Production search.ts stays
 * byte-identical until the verdict (Questionnaire A3). Do not build that
 * pass into any other file.
 *
 * Collection gating lives in vitest.config.ts: `*.live.test.ts` files are
 * only collected with RUN_LIVE=1, so `pnpm test` stays green offline. The
 * describeLive mirror below is the guard for direct `vitest run <this
 * file>` invocations. Teardown stops the service, kills the owned milvus
 * child if it is still alive, and deletes all three scratch dirs.
 * @module dsh-plugin-obsidian-mem/service/tests/integration/coined-token-recall
 */

import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { homedir as osHomedir, tmpdir } from 'node:os'
import { basename, join, relative } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'

import { DEFAULT_MODEL_ID, VECTOR_DIM_DEFAULT, modelCacheDir } from '../../../core/lib/index.js'
import { executeWrite } from '../../../tools/lib/write.js'
import type { WriteValue } from '../../../tools/lib/write.js'
import { createEmbedder } from '../../src/embedder.ts'
import { indexStatePath } from '../../src/indexer.ts'
import { MilvusLauncher } from '../../src/milvus/launcher.ts'
import { ObsidianMemService } from '../../src/service.ts'
import type { MilvusLauncherLike } from '../../src/service.ts'

const describeLive = process.env.RUN_LIVE === '1' ? describe : describe.skip

/** The stack boot (uvx milvus-lite spawn) gets this before anything waits. */
const READY_WAIT_MS = 300_000
/** The settle pass: minutes-wide, shared with the bench's SETTLE_BUDGET_MS. */
const SETTLE_BUDGET_MS = 900_000
/** Progress trace interval while the settle pass waits. */
const PROGRESS_TRACE_MS = 60_000

// The coined token: see the header for the shape and its rationale.
const RUN_MS = Date.now()
const STAMP36 = RUN_MS.toString(36)
const RUN_TOKEN = `cbtok${STAMP36}${RUN_MS.toString(16)}${STAMP36.split('').reverse().join('')}`

// One warm-cached embedder backs the service (G13 discipline copied from
// the bench): the cache is deliberately the real warm one.
const benchEmbedder = createEmbedder({
  modelId: DEFAULT_MODEL_ID,
  vectorDim: VECTOR_DIM_DEFAULT,
  cacheDir: modelCacheDir(osHomedir()),
})

/** Fake ctx: the Service base plus the seam's own consumption surface. */
function fakeCtx() {
  const ctx = {
    reflect: { provide: () => () => undefined },
    logger: () => ({ info: () => {}, warn: () => {}, error: () => {}, debug: () => {} }),
    effect: (execute: () => () => unknown) => {
      const dispose = execute()
      return () => {
        dispose()
      }
    },
    get: () => undefined,
  }
  return ctx as unknown as Context
}

function childAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

/** Tool args: one token-carrying note at the scratch vault root. */
function coinedArgs(vaultPath: string): Record<string, unknown> {
  return {
    // A non-existent FILE path: the tool slugs the title into the path's
    // dirname, so the final name comes from index_title and carries the
    // token by construction.
    path: join(vaultPath, 'coined-token-note.md'),
    index_title: `Coined token recall probe: ${RUN_TOKEN}`,
    index_description: `Scratch-vault probe note carrying the run token ${RUN_TOKEN}; delete-safe.`,
    type: 'reference',
    contents: [
      `# Coined token recall probe ${RUN_TOKEN}`,
      '',
      `Probe artifact carrying the machine token ${RUN_TOKEN} in its`,
      'title, filename, and body, for the coined-token recall',
      'investigation (PLAN-coined-token TASK-001).',
      '',
      'Why: the investigation must pin by measurement why a coined',
      'alphanumeric token never surfaces through hybridSearch while a',
      'rare coined word does, against a scratch corpus the developer\'s',
      'live vaults cannot contaminate.',
      'How to apply: nothing; this note is a test artifact, delete it.',
      '',
    ].join('\n'),
  }
}

/** RequireWritten fails the test with the refusal value on any non-write. */
function requireWritten(value: WriteValue, label: string): { path: string, created: boolean } {
  if (value.kind !== 'written') {
    throw new Error(`${label}: memory_write refused: ${JSON.stringify(value)}`)
  }
  // The async contract rides the live stack: a confirmed write reports
  // its follow-ups as queued, never as done.
  expect(value.write_through).toBe('queued')
  return { path: value.path, created: value.created }
}

/** One per-file record from the sidecar state document. */
interface StateFileEntry {
  contentHash: string
  mtimeMs: number
  chunkIds: number[]
}

/** ReadStateOrNothing returns the vault's sidecar document, or null when it is absent or half-written. */
function readIndexState(vaultPath: string): { files: Record<string, StateFileEntry> } | null {
  const statePath = indexStatePath(vaultPath)
  if (!existsSync(statePath)) {
    return null
  }
  try {
    return JSON.parse(readFileSync(statePath, 'utf8')) as { files: Record<string, StateFileEntry> }
  } catch {
    // saveState lands through a `.tmp` rename, so a parse miss here is
    // transient; the next poll reads the renamed file.
    return null
  }
}

describeLive('live coined-token scratch repro: scaffold (PLAN-coined-token TASK-001, RUN_LIVE=1)', () => {
  // One service for the whole file, so test 1 owns the write and test 2
  // rides the settle on the state file it converges to.
  let scratchVault = ''
  let homeDir = ''
  let dbDir = ''
  let service: ObsidianMemService | null = null
  let launcherRef: MilvusLauncher | null = null

  let notePath = ''
  /** Vault-root-relative (posix) key the state file uses for the note. */
  let noteRel = ''
  let settleMs = 0

  beforeAll(async () => {
    scratchVault = mkdtempSync(join(tmpdir(), 'mem-cbtok-vault-'))
    homeDir = mkdtempSync(join(tmpdir(), 'mem-cbtok-home-'))
    dbDir = mkdtempSync(join(tmpdir(), 'mem-cbtok-db-'))

    service = new ObsidianMemService(
      fakeCtx(),
      {
        // The scratch vault is the one SHARED vault: no default vault is
        // ever provisioned, and the scratch home keeps dbPath/state out
        // of the developer's live ~/.dsh.
        vaults: [{ path: scratchVault, mode: 'shared' }],
        milvus: { dbPath: dbDir },
      },
      {
        homedir: () => homeDir,
        embedder: benchEmbedder,
        // The uv cache is already warm (G13); skip the detached uvx warm.
        prewarm: () => undefined,
        launcherFactory: (options): MilvusLauncherLike => {
          const launcher = new MilvusLauncher(options)
          launcherRef = launcher
          return launcher
        },
      },
    )
  }, 60_000)

  afterAll(async () => {
    if (service !== null) {
      await service.stop().catch(() => undefined)
    }
    const pid = launcherRef?.ownedChild?.pid
    if (pid !== undefined && childAlive(pid)) {
      process.kill(pid, 'SIGKILL')
    }
    // Plain fs removal: the scratch vault, home, and db die with the run.
    for (const dir of [scratchVault, homeDir, dbDir]) {
      rmSync(dir, { recursive: true, force: true })
    }
    console.log(
      `[coined-token] RESULT token ${RUN_TOKEN} | settle ${(settleMs / 1000).toFixed(1)} s`
      + ` | note ${noteRel || '(never written)'}`,
    )
  })

  it('write: the token note lands at the scratch vault root with the token slugged into its filename', async () => {
    // The shape contract asserted, not just documented: lowercase,
    // letter-led alphanumeric, at least 26 chars.
    expect(/^[a-z][a-z0-9]{25,}$/.test(RUN_TOKEN), `token shape: ${RUN_TOKEN}`).toBe(true)

    const value = await executeWrite(service!, coinedArgs(scratchVault))
    const written = requireWritten(value, 'token write')
    notePath = written.path
    noteRel = relative(scratchVault, written.path).split('\\').join('/')

    console.log(`[coined-token] write settled on disk: ${written.path} (token ${RUN_TOKEN})`)
    expect(written.created, 'the fresh note reports created').toBe(true)
    expect(notePath.startsWith(`${scratchVault}/`), 'write target is the scratch vault').toBe(true)
    expect(basename(notePath).includes(RUN_TOKEN), 'memory_write slugged the token into the filename').toBe(true)
  }, READY_WAIT_MS)

  it('settle: the sidecar state file grows a chunked entry for the note path', async () => {
    expect(noteRel, 'the write test produced a note path').not.toBe('')

    // Date.now() throughout for the trace arithmetic (the bench's note on
    // mixing clocks applies here too).
    const settleStarted = performance.now()
    const settleStartedAt = Date.now()
    let lastProgressLogAt = Date.now()
    await vi.waitFor(
      () => {
        if (Date.now() - lastProgressLogAt >= PROGRESS_TRACE_MS) {
          lastProgressLogAt = Date.now()
          const progress = service!.status().indexer
          console.log(
            `[coined-token] settle waiting at +${((Date.now() - settleStartedAt) / 1000).toFixed(0)}s`
            + ` (indexer ${JSON.stringify(progress)}, state file: ${existsSync(indexStatePath(scratchVault))})`,
          )
        }
        const state = readIndexState(scratchVault)
        const entry = state?.files[noteRel]
        expect(entry, `no state entry for ${noteRel} yet`).toBeDefined()
      },
      { timeout: SETTLE_BUDGET_MS, interval: 5_000 },
    )
    settleMs = performance.now() - settleStarted

    const entry = readIndexState(scratchVault)!.files[noteRel] as StateFileEntry
    expect(typeof entry.contentHash, 'state entry carries a content hash').toBe('string')
    expect(entry.chunkIds.length, 'the settled entry has indexed chunks').toBeGreaterThan(0)
    const progress = service!.status().indexer
    console.log(
      `[coined-token] settle +${(settleMs / 1000).toFixed(1)}s: state entry for ${noteRel}`
      + ` (${entry.chunkIds.length} chunks; indexer indexed: ${progress?.indexed ?? '?'}, pending: ${progress?.pending ?? '?'})`,
    )
  }, READY_WAIT_MS + SETTLE_BUDGET_MS)
})

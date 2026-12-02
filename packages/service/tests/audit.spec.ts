import type { Context } from '@deepseek-ai/cordis'
import { describe, expect, it } from 'vitest'

import {
  DEFAULT_MODEL_ID,
  DREAM_NEAR_DUPLICATE_THRESHOLD,
  datedCommitMessage,
  defaultVaultPath,
  GLOBAL_MEMORY_FILE_DEFAULT,
  INTENT_MARKERS,
  INTENTS_FILE,
  isOverGlobalBudget,
  modelCacheDir,
  renderIntentsFile,
  serializeNoteWithRaw,
  VECTOR_DIM_DEFAULT,
} from '../../core/lib/index.js'
import type { MemoryGitCommit, NoteMeta } from '../../core/lib/index.js'
import { hostPath } from '../../core/tests/host-path.ts'
import { inventoryVault, nodeAuditFs, runStoreAudit, UNRESOLVED_LINK_ISSUE_THRESHOLD } from '../src/audit.ts'
import type { AuditFs, AuditGitFacts, AuditReport, CollectionProbeResult } from '../src/audit.ts'
import { DEFAULT_BUDGETS, DEFAULT_READINESS_TIMEOUT_MS, resolveServiceConfig, validateObsidianMemConfig } from '../src/config.ts'
import type { ObsidianMemConfig } from '../src/config.ts'
import { STATE_FILE_NAME } from '../src/indexer.ts'
import { ObsidianMemService } from '../src/service.ts'
import type { GlobalMemoryIndex, ObsidianMemStatus, ServiceFs, VaultEntry } from '../src/service.ts'

/**
 * Report-shape tests for the TASK-034 read-only audit engine, run against
 * fixture services (an in-memory AuditFs plus canned status/probe/global
 * echoes): every ok/warn/fail branch, the bounded views, the over-budget
 * instruction with the least-read-first paths, the stat-before-read cap
 * (a flagged huge note is never opened), and the ISSUE/INFO split. The
 * engine's seam has no write method; the service-level test below also
 * asserts the service fs recorded zero mutations across an audit call.
 */

const HOME = hostPath('/home/test')
const DB = hostPath('/data/mem-db')

// ---------------------------------------------------------------------------
// MemAuditFs: read-only in-memory tree with a read ledger.

interface SeedTree {
  dirs?: string[]
  files?: Record<string, string>
  /** Absolute dir path -> writable bit (default true). */
  writable?: Record<string, boolean>
}

class MemAuditFs implements AuditFs, ServiceFs {
  readonly files = new Map<string, string>()
  readonly dirs = new Set<string>()
  readonly writable = new Map<string, boolean>()
  /** Every readFile target, for flagged-not-read assertions. */
  readonly reads: string[] = []
  /** Mutating ServiceFs calls; stays empty across audit-only work. */
  readonly mutations: string[] = []

  // Lookups accept any path flavor (TASK-010): fixture data may mix a
  // '/'-spelled tail onto a join-form base, so a direct-hit fast path is
  // followed by a canonical-form scan. Data is stored as seeded, keeping
  // direct field probes and the recorded reads/mutations in the caller's
  // own form.
  private static readonly canon = (path: string): string => path.replaceAll('\\', '/')

  private getFile(path: string): string | undefined {
    const direct = this.files.get(path) ?? this.files.get(MemAuditFs.canon(path))
    if (direct !== undefined) {
      return direct
    }
    const wanted = MemAuditFs.canon(path)
    for (const [key, contents] of this.files) {
      if (MemAuditFs.canon(key) === wanted) {
        return contents
      }
    }
    return undefined
  }

  private hasDir(path: string): boolean {
    if (this.dirs.has(path) || this.dirs.has(MemAuditFs.canon(path))) {
      return true
    }
    const wanted = MemAuditFs.canon(path)
    for (const dir of this.dirs) {
      if (MemAuditFs.canon(dir) === wanted) {
        return true
      }
    }
    return false
  }

  private deleteFile(path: string): void {
    const wanted = MemAuditFs.canon(path)
    for (const key of [...this.files.keys()]) {
      if (MemAuditFs.canon(key) === wanted) {
        this.files.delete(key)
      }
    }
  }

  private getWritableBit(path: string): boolean | undefined {
    const direct = this.writable.get(path) ?? this.writable.get(MemAuditFs.canon(path))
    if (direct !== undefined) {
      return direct
    }
    const wanted = MemAuditFs.canon(path)
    for (const [dir, bit] of this.writable) {
      if (MemAuditFs.canon(dir) === wanted) {
        return bit
      }
    }
    return undefined
  }

  realpath(path: string): string {
    return path
  }

  mkdirp(path: string): void {
    this.mutations.push(`mkdirp ${path}`)
    this.dirs.add(path)
  }

  writeFile(path: string, contents: string): void {
    this.mutations.push(`writeFile ${path}`)
    this.files.set(path, contents)
  }

  rename(from: string, to: string): void {
    this.mutations.push(`rename ${from} -> ${to}`)
    const moved = this.getFile(from)
    this.deleteFile(from)
    if (moved !== undefined) {
      this.files.set(to, moved)
    }
  }

  unlink(path: string): void {
    this.mutations.push(`unlink ${path}`)
    this.deleteFile(path)
  }

  constructor(seed: SeedTree = {}) {
    for (const dir of seed.dirs ?? []) {
      this.dirs.add(dir)
    }
    for (const [path, contents] of Object.entries(seed.files ?? {})) {
      this.files.set(path, contents)
      this.dirs.add(parentOf(path))
    }
    for (const [dir, bit] of Object.entries(seed.writable ?? {})) {
      this.writable.set(dir, bit)
    }
  }

  exists(path: string): boolean {
    return this.getFile(path) !== undefined || this.hasDir(path)
  }

  stat(path: string): { sizeBytes: number; mtimeMs: number; directory: boolean; writable: boolean } | null {
    const contents = this.getFile(path)
    if (contents !== undefined) {
      return { sizeBytes: contents.length, mtimeMs: 1700000000000, directory: false, writable: true }
    }
    if (this.hasDir(path)) {
      return { sizeBytes: 0, mtimeMs: 1700000000000, directory: true, writable: this.getWritableBit(path) ?? true }
    }
    return null
  }

  readFile(path: string): string | null {
    this.reads.push(path)
    return this.getFile(path) ?? null
  }

  listDirectory(path: string): Array<{ name: string; directory: boolean }> | null {
    if (!this.hasDir(path)) {
      return null
    }
    // Child grouping compares canonical forms so a '/'-spelled fixture and
    // a join-form query land on the same children (TASK-010).
    const base = MemAuditFs.canon(path).replace(/\/+$/, '')
    const childName = (key: string): string | null => {
      const canonical = MemAuditFs.canon(key)
      if (!canonical.startsWith(base)) {
        return null
      }
      return /^\/([^/]+)$/.exec(canonical.slice(base.length))?.[1] ?? null
    }
    const entries = new Map<string, boolean>()
    for (const dir of this.dirs) {
      const name = childName(dir)
      if (name !== null) {
        entries.set(name, true)
      }
    }
    for (const file of this.files.keys()) {
      const name = childName(file)
      if (name !== null) {
        entries.set(name, false)
      }
    }
    return [...entries].map(([name, directory]) => ({ name, directory }))
  }
}

function parentOf(path: string): string {
  // Either separator, matching the fake's join-form keys.
  return path.slice(0, Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')))
}

// ---------------------------------------------------------------------------
// Fixtures.

function configFixture(overrides: ObsidianMemConfig = {}) {
  const validated = validateObsidianMemConfig(overrides)
  if (!('value' in validated)) {
    throw new Error(`bad fixture config: ${JSON.stringify(validated.issues)}`)
  }
  return resolveServiceConfig(validated.value, HOME)
}

function statusFixture(over: Partial<ObsidianMemStatus> = {}): ObsidianMemStatus {
  const base: ObsidianMemStatus = {
    state: 'ready',
    notice: null,
    defaultVaultPath: null,
    vaults: [],
    vectorDim: VECTOR_DIM_DEFAULT,
    model: { id: DEFAULT_MODEL_ID, dtype: 'q8' },
    milvus: {
      mode: 'spawn',
      dbPath: DB,
      address: '127.0.0.1:19530',
      version: 'milvus_lite-3.2.2',
      degraded: false,
      error: '',
      readinessTimeoutMs: DEFAULT_READINESS_TIMEOUT_MS,
    },
    indexer: { indexed: 4, pending: 0, errors: 0, llmErrors: 0 },
    // The status budget group is an inert echo the audit engine never reads;
    // it carries the shipped defaults so the echo cannot restate a stale
    // number. The budget math this spec pins comes from globalIndexFixture.
    budgets: { ...DEFAULT_BUDGETS },
    // The live meter echo (PLAN-budget-split TASK-009) is inert for the
    // audit engine too: both budgets report zero use at their shipped caps.
    budgetUsage: {
      recallSpend: zeroIndex(DEFAULT_BUDGETS.recallSpendTokens),
      turnStart: zeroIndex(DEFAULT_BUDGETS.globalMemoryTokens),
    },
    dreaming: { schedules: [], model: '', nearDuplicateThreshold: DREAM_NEAR_DUPLICATE_THRESHOLD },
    dream: { state: 'idle', blocked: null, lastDreamAt: null, lastRun: null },
  }
  return { ...base, ...over }
}

/** ZeroIndex pairs a cap with no recorded use: the inert status meter. */
function zeroIndex(budgetTokens: number): GlobalMemoryIndex {
  return { budgetTokens, usedTokens: 0, remainingTokens: budgetTokens, overBudget: false }
}

function globalIndexFixture(over: { budgetTokens?: number, usedTokens?: number, overBudget?: boolean } = {}) {
  // The 1500 here is the magnitude these cases need, not the shipped
  // default: the over-budget findings below spend 2000 against it, and
  // inheriting the shipped cap would silence every budget.over ISSUE this
  // spec asserts.
  const budgetTokens = over.budgetTokens ?? 1500
  const usedTokens = over.usedTokens ?? 0
  return {
    budgetTokens,
    usedTokens,
    remainingTokens: budgetTokens - usedTokens,
    // The audit engine's own fallback for a missing overBudget; computing it
    // here keeps the fixture runtime-identical to the old omitted field.
    overBudget: over.overBudget ?? isOverGlobalBudget(usedTokens, budgetTokens),
  }
}

function meta(over: Partial<NoteMeta> = {}): NoteMeta {
  return {
    index_title: 'Topic: scenario',
    index_description: 'what it decides',
    type: 'global',
    archive: false,
    created: '2026-11-01',
    updated: '2026-11-01',
    read_count: 0,
    ...over,
  }
}

function noteFixture(over: Partial<NoteMeta> = {}): string {
  return serializeNoteWithRaw({ meta: meta(over), body: 'fact body' })
}

function vault(path: string, mode: 'shared' | 'read-only' = 'shared', globalFile: string = GLOBAL_MEMORY_FILE_DEFAULT): VaultEntry {
  return { path, mode, globalFile, source: 'settings' }
}

/**
 * GitCommitFixture: one scripted commit for the injected git reader. The
 * subject names namedPath after the write-commit marker, the shape churn
 * credits; `paths` is the touched set, which churn never counts. The
 * subject rides core's datedCommitMessage composer, one home for the
 * convention's spelling shared with the service write-commit call site.
 */
const FIXTURE_COMMIT_INSTANT = new Date('2026-11-10T00:00:00Z')

function gitCommit(hash: string, namedPath: string, paths: string[] = [namedPath]): MemoryGitCommit {
  return {
    hash,
    date: '2026-11-10T00:00:00+00:00',
    message: datedCommitMessage(`memory_write ${namedPath}`, FIXTURE_COMMIT_INSTANT),
    paths,
  }
}

/** GitFactFixture: one healthy adopted shared vault's git facts record. */
function gitFact(vaultPath: string, over: Partial<AuditGitFacts> = {}): AuditGitFacts {
  return {
    vaultPath,
    initialized: true,
    clean: true,
    headHash: 'f'.repeat(40),
    error: null,
    commits: [],
    ...over,
  }
}

/** A healthy shared vault: layout, .INTENTS.md, two notes, state file. */
function healthyVault(path = hostPath('/vault/notes')): { dirs: string[], files: Record<string, string> } {
  const files: Record<string, string> = {
    [`${path}/${INTENTS_FILE}`]: renderIntentsFile(),
    [`${path}/alpha.md`]: noteFixture({ index_title: 'Alpha: one', read_count: 5, last_read_at: '2026-11-05' }),
    [`${path}/beta.md`]: noteFixture({ index_title: 'Beta: two', type: 'domain', read_count: 1, last_read_at: '2026-10-01' }),
    [`${path}/.obsidian-mem/metadata/${STATE_FILE_NAME}`]: JSON.stringify({
      version: 2,
      modelId: 'Xenova/multilingual-e5-small',
      vectorDim: 384,
      files: {
        'alpha.md': { contentHash: 'a', mtimeMs: 1, chunkIds: [1, 2] },
        'beta.md': { contentHash: 'b', mtimeMs: 1, chunkIds: [3] },
      },
    }),
  }
  return { dirs: [path, `${path}/.obsidian-mem/metadata`, modelCacheDir(HOME)], files }
}

function seedHealthy(): MemAuditFs {
  const seed = healthyVault()
  return new MemAuditFs({ dirs: seed.dirs, files: seed.files })
}

const READY_PROBE = async (): Promise<CollectionProbeResult> => ({
  reachable: true,
  exists: true,
  dim: 384,
  count: 3,
  error: null,
})

interface DepsOptions {
  fs: MemAuditFs
  vaults?: VaultEntry[]
  status?: Partial<ObsidianMemStatus>
  globalIndex?: ReturnType<typeof globalIndexFixture>
  collection?: (() => Promise<CollectionProbeResult>) | null
  config?: ObsidianMemConfig
  /** Git facts the injected reader answers (default: git answers nothing). */
  gitFacts?: AuditGitFacts[]
}

function run(deps: DepsOptions, request = {}) {
  const vaults = deps.vaults ?? [vault(hostPath('/vault/notes'))]
  return runStoreAudit({
    vaults,
    status: statusFixture(deps.status ?? {}),
    // The engine reads plugin state from config.milvus.dbPath; the fixture
    // keeps status and config on the same dbPath.
    config: configFixture({ milvus: { dbPath: DB }, ...(deps.config ?? {}) }),
    globalIndex: deps.globalIndex ?? globalIndexFixture(),
    homedir: HOME,
    fs: deps.fs,
    collection: deps.collection === undefined ? READY_PROBE : deps.collection,
    gitHistory: async () => deps.gitFacts ?? [],
  }, request)
}

function issueIds(report: AuditReport): string[] {
  return report.issues.map((entry) => entry.id)
}

function findIssue(report: AuditReport, id: string) {
  return report.issues.find((entry) => entry.id === id)
}

// ---------------------------------------------------------------------------

describe('runStoreAudit: healthy store', () => {
  it('reports ok with context INFO lines only', async () => {
    const report = await run({ fs: seedHealthy() })
    expect(report.ok).toBe(true)
    expect(issueIds(report).filter((id) => report.issues.find((i) => i.id === id)?.severity === 'ISSUE'))
      .toEqual([])
    expect(issueIds(report)).toContain('index.live')
    expect(issueIds(report)).toContain('dream.last')
    expect(report.stats.noteCount).toBe(2)
    expect(report.stats.sharedVaultCount).toBe(1)
    expect(report.stats.expectedChunks).toBe(3)
    expect(report.rows.map((row) => row.path))
      .toEqual([hostPath('/vault/notes/alpha.md'), hostPath('/vault/notes/beta.md')])
    expect(report.rows[0]?.indexed).toBe(true)
    expect(report.rows[0]?.readCount).toBe(5)
  })

  it('answers the indexed flag by state-file membership: in-state true, absent false', async () => {
    const fs = seedHealthy()
    // The state file knows alpha.md only: beta.md stays a walked note,
    // unindexed (the indexed-vs-not pair behind the F4 key Set).
    fs.files.set(`/vault/notes/.obsidian-mem/metadata/${STATE_FILE_NAME}`, JSON.stringify({
      version: 2,
      modelId: DEFAULT_MODEL_ID,
      vectorDim: VECTOR_DIM_DEFAULT,
      files: { 'alpha.md': { contentHash: 'a', mtimeMs: 1, chunkIds: [1, 2] } },
    }))
    const report = await run({ fs })
    expect(report.rows.map((row) => row.path)).toEqual([hostPath('/vault/notes/alpha.md'), hostPath('/vault/notes/beta.md')])
    expect(report.rows[0]?.indexed).toBe(true)
    expect(report.rows[1]?.indexed).toBe(false)
  })

  it('flags the seed-only .INTENTS.md with the nine empty markers', async () => {
    const report = await run({ fs: seedHealthy() })
    const empty = findIssue(report, 'intents.empty')
    expect(empty?.severity).toBe('INFO')
    expect(empty?.detail).toContain('all nine, the file is seed-only')
    for (const marker of INTENT_MARKERS) {
      expect(empty?.detail).toContain(`"${marker}"`)
    }
  })

  it('stops reporting intents as empty once one marker records a line', async () => {
    const fs = seedHealthy()
    fs.files.set(`/vault/notes/${INTENTS_FILE}`, `${renderIntentsFile()}${'- use notes for who decisions\n'}`)
    // The line lands under the last marker (troubleshoot); eight remain empty.
    const report = await run({ fs })
    const empty = findIssue(report, 'intents.empty')
    expect(empty?.detail).not.toContain('troubleshoot')
    expect(empty?.detail).not.toContain('all nine')
    expect(empty?.detail).toContain('"who"')
  })

  it('reports the budget echo as unmeasured while the cycle counter is inactive', async () => {
    const report = await run({ fs: seedHealthy() })
    const budget = findIssue(report, 'budget.tracker')
    expect(budget?.detail).toContain('no turn-start memory injected in this development cycle')
    expect(budget?.remediation).toBe('none: usage counts tokens a turn start injects in this development cycle; a new root session starts a fresh cycle and a host restart clears the counter')
    expect(report.budget.measured).toBe(false)
    expect(report.budget.overBudget).toBe(false)
  })
})

describe('runStoreAudit: vault problems', () => {
  it('reports a missing vault as an ISSUE', async () => {
    const report = await run({ fs: new MemAuditFs(), vaults: [vault(hostPath('/vault/gone'))] })
    expect(report.ok).toBe(false)
    expect(findIssue(report, 'vault.missing')?.severity).toBe('ISSUE')
    expect(findIssue(report, 'vault.missing')?.remediation).toContain('restart')
  })

  it('reports a vault root that is not a directory as ISSUE and a missing sidecar dir as INFO', async () => {
    // In the new layout the vault root IS the note root, so the
    // rootIsDirectory failure shape is a root that is a plain file.
    const fs = new MemAuditFs({ files: { [hostPath('/vault/notes')]: 'not a directory' } })
    const report = await run({ fs })
    expect(findIssue(report, 'vault.root-not-directory')?.severity).toBe('ISSUE')
    expect(findIssue(report, 'vault.sidecar-missing')?.severity).toBe('INFO')
    expect(findIssue(report, 'intents.missing')?.severity).toBe('ISSUE')
  })

  it('reports a shared vault that is not writable and a read-only vault that is', async () => {
    const seed = healthyVault(hostPath('/vault/shared'))
    const other = healthyVault(hostPath('/vault/ro'))
    const fs = new MemAuditFs({
      dirs: [...seed.dirs, ...other.dirs],
      files: { ...seed.files, ...other.files },
      writable: { [hostPath('/vault/shared')]: false, [hostPath('/vault/ro')]: true },
    })
    const report = await run({ fs, vaults: [vault(hostPath('/vault/shared')), vault(hostPath('/vault/ro'), 'read-only')] })
    expect(findIssue(report, 'vault.writable')?.severity).toBe('ISSUE')
    expect(findIssue(report, 'vault.writable')?.remediation).toContain('read-only')
    expect(findIssue(report, 'vault.readonly-writable')?.severity).toBe('INFO')
  })

  it('announces the pending default vault when no shared vault exists, without creating it', async () => {
    const fs = new MemAuditFs()
    const report = await run({ fs, vaults: [] })
    const pending = findIssue(report, 'vaults.default-pending')
    expect(pending?.detail).toContain(JSON.stringify(defaultVaultPath(HOME)))
    expect(pending?.detail).toContain('will be created')
    expect(report.ok).toBe(true)
    expect(fs.reads.some((path) => path.includes('obsidian-mem'))).toBe(false)
  })

  it('restates the default-vault notice when one is in use', async () => {
    const notice = 'Obsidian Mem is using the default memory vault at /home/test/.dsh/obsidian-mem. Add your own vaults in the Obsidian Mem settings card to override it.'
    const report = await run({ fs: seedHealthy(), status: { notice } })
    const echo = findIssue(report, 'vaults.default-in-use')
    expect(echo?.severity).toBe('INFO')
    expect(echo?.detail).toContain('default memory vault')
  })
})

describe('runStoreAudit: index pipeline', () => {
  it('degraded reports an ISSUE with the error echoed quoted', async () => {
    const report = await run({ fs: seedHealthy(), status: { state: 'degraded', milvus: { mode: 'spawn', dbPath: DB, address: '', version: '', degraded: false, error: 'uvx exited with 1', readinessTimeoutMs: DEFAULT_READINESS_TIMEOUT_MS } }, collection: null })
    const degraded = findIssue(report, 'index.degraded')
    expect(degraded?.severity).toBe('ISSUE')
    expect(degraded?.detail).toContain('"uvx exited with 1"')
    expect(issueIds(report)).not.toContain('collection.dim-drift')
  })

  it('cold reports INFO and never contacts the probe', async () => {
    let probeCalls = 0
    const report = await run({
      fs: seedHealthy(),
      status: { state: 'inactive', indexer: null, milvus: { mode: 'spawn', dbPath: DB, address: '', version: '', degraded: false, error: '', readinessTimeoutMs: DEFAULT_READINESS_TIMEOUT_MS } },
      collection: async () => {
        probeCalls += 1
        return { reachable: true, exists: true, dim: 384, count: 0, error: null }
      },
    })
    expect(findIssue(report, 'index.cold')?.severity).toBe('INFO')
    expect(probeCalls).toBe(0)
    expect(report.stats.indexer).toBeNull()
    expect(report.stats.collectionCount).toBeNull()
  })

  it('surfaces dim drift, a missing collection, an unreachable probe, and count drift', async () => {
    const dimDrift = await run({
      fs: seedHealthy(),
      collection: async () => ({ reachable: true, exists: true, dim: 256, count: 3, error: null }),
    })
    expect(findIssue(dimDrift, 'collection.dim-drift')?.detail).toContain('256-d')

    const missing = await run({
      fs: seedHealthy(),
      collection: async () => ({ reachable: true, exists: false, dim: null, count: null, error: null }),
    })
    expect(findIssue(missing, 'collection.missing')?.severity).toBe('ISSUE')

    const unreachable = await run({
      fs: seedHealthy(),
      collection: async () => ({ reachable: false, exists: false, dim: null, count: null, error: 'connection refused' }),
    })
    expect(findIssue(unreachable, 'index.probe')?.detail).toContain('"connection refused"')

    const drift = await run({
      fs: seedHealthy(),
      collection: async () => ({ reachable: true, exists: true, dim: 384, count: 9, error: null }),
    })
    expect(findIssue(drift, 'index.count-drift')?.severity).toBe('INFO')
    expect(findIssue(drift, 'index.count-drift')?.detail).toContain('drift 6')
  })

  it('maps indexer progress counts to severities', async () => {
    const report = await run({
      fs: seedHealthy(),
      status: { indexer: { indexed: 10, pending: 2, errors: 1, llmErrors: 3 } },
    })
    expect(findIssue(report, 'indexer.errors')?.severity).toBe('ISSUE')
    expect(findIssue(report, 'indexer.llm-errors')?.severity).toBe('INFO')
    // TASK-002: after the apiKeyEnv sentinel fix the timeout, baseUrl,
    // model, and endpoint reachability are the honest first checks.
    expect(findIssue(report, 'indexer.llm-errors')?.remediation).toContain('llm.timeoutMs')
    expect(findIssue(report, 'indexer.pending')?.severity).toBe('INFO')
    expect(report.stats.indexer).toEqual({ indexed: 10, pending: 2, errors: 1, llmErrors: 3 })
  })

  it('reads the per-vault state file: missing, corrupt, and stale builds', async () => {
    const noState = new MemAuditFs({
      dirs: [hostPath('/v'), hostPath('/v/.obsidian-mem/metadata')],
      files: { [hostPath('/v/a.md')]: noteFixture() },
    })
    expect(findIssue(await run({ fs: noState, vaults: [vault(hostPath('/v'))] }), 'state.missing')?.severity).toBe('INFO')

    const corrupt = new MemAuditFs({
      dirs: [hostPath('/v'), hostPath('/v/.obsidian-mem/metadata')],
      files: {
        [hostPath('/v/a.md')]: noteFixture(),
        [`/v/.obsidian-mem/metadata/${STATE_FILE_NAME}`]: '{ broken',
      },
    })
    expect(findIssue(await run({ fs: corrupt, vaults: [vault(hostPath('/v'))] }), 'state.unreadable')?.severity).toBe('ISSUE')

    const stale = new MemAuditFs({
      dirs: [hostPath('/v'), hostPath('/v/.obsidian-mem/metadata')],
      files: {
        [hostPath('/v/a.md')]: noteFixture(),
        [`/v/.obsidian-mem/metadata/${STATE_FILE_NAME}`]: JSON.stringify({ version: 2, modelId: 'other/model', vectorDim: 256, files: {} }),
      },
    })
    const report = await run({ fs: stale, vaults: [vault(hostPath('/v'))] })
    expect(findIssue(report, 'state.stale-model')?.severity).toBe('ISSUE')
    expect(findIssue(report, 'state.stale-dim')?.severity).toBe('ISSUE')
  })

  it('flags misplaced reserved protocol files, a root DREAMS.md included', async () => {
    // The sidecar home of DREAMS.md is dot-hidden, so any reachable copy is
    // misplaced, the pre-migration root copy included; other reserved names
    // are only misplaced below the root.
    const fs = new MemAuditFs({
      dirs: [hostPath('/v'), hostPath('/v/deep'), hostPath('/v/.obsidian-mem/metadata')],
      files: {
        [hostPath('/v/DREAMS.md')]: '# diary at the wrong place',
        [hostPath('/v/deep/a_history.md')]: '# history in the wrong place',
        [hostPath('/v/a.md')]: noteFixture(),
      },
    })
    const report = await run({ fs, vaults: [vault(hostPath('/v'))] })
    const misplaced = findIssue(report, 'reserved.placement')
    expect(misplaced?.severity).toBe('ISSUE')
    expect(misplaced?.detail).toContain(JSON.stringify(hostPath('/v/DREAMS.md')))
    expect(misplaced?.detail).toContain(JSON.stringify(hostPath('/v/deep/a_history.md')))
    expect(misplaced?.remediation).toContain('move it to <vault>/.obsidian-mem/metadata/')
  })
})

describe('runStoreAudit: note bloat classes', () => {
  it('flags a huge note WITHOUT reading it', async () => {
    const huge = `${'x'.repeat(4 * 1024 * 1024 + 16)}`
    const fs = new MemAuditFs({
      dirs: [hostPath('/v'), hostPath('/v/.obsidian-mem/metadata')],
      files: { [hostPath('/v/planted.md')]: huge, [hostPath('/v/a.md')]: noteFixture() },
    })
    const report = await run({ fs, vaults: [vault(hostPath('/v'))] })
    const flagged = findIssue(report, 'notes.huge-not-read')
    expect(flagged?.severity).toBe('INFO')
    expect(flagged?.detail).toContain('planted.md')
    expect(fs.reads).not.toContain(hostPath('/v/planted.md'))
    expect(report.stats.hugeNotReadNotes).toEqual([hostPath('/v/planted.md')])
    const row = report.rows.find((entry) => entry.path === hostPath('/v/planted.md'))
    expect(row?.flaggedNotRead).toBe(true)
    expect(row?.sizeBytes).toBeGreaterThan(4 * 1024 * 1024)
  })

  it('reports oversized notes as the timeline INFO with the _history remediation', async () => {
    const fat = noteFixture({ index_title: 'Timeline: pr by pr' }) + 'y'.repeat(12 * 1024)
    const fs = new MemAuditFs({
      dirs: [hostPath('/v'), hostPath('/v/.obsidian-mem/metadata')],
      files: { [hostPath('/v/timeline.md')]: fat },
    })
    const report = await run({ fs, vaults: [vault(hostPath('/v'))] })
    const oversized = findIssue(report, 'notes.oversized')
    expect(oversized?.severity).toBe('INFO')
    expect(oversized?.remediation).toContain('_history.md')
    expect(report.rows[0]?.oversized).toBe(true)
  })

  it('reports malformed frontmatter as an ISSUE with the parse error echoed quoted', async () => {
    const fs = new MemAuditFs({
      dirs: [hostPath('/v'), hostPath('/v/.obsidian-mem/metadata')],
      files: { [hostPath('/v/bad.md')]: '---\nfoo: [unclosed\nbar: "unterminated\n---\nbody\n' },
    })
    const report = await run({ fs, vaults: [vault(hostPath('/v'))] })
    const malformed = findIssue(report, 'notes.malformed')
    expect(malformed?.severity).toBe('ISSUE')
    expect(malformed?.detail).toContain('bad.md')
  })
})

describe('runStoreAudit: wikilink resolution (TASK-013)', () => {
  // linkedNote: a note whose body carries one `[[target]]` per entry.
  function linkedNote(targets: string[], over: Partial<NoteMeta> = {}): string {
    return serializeNoteWithRaw(
      { meta: meta(over), body: `${targets.map((target) => `[[${target}]]`).join(' and ')}.\n` },
    )
  }

  function bodyNote(body: string, over: Partial<NoteMeta> = {}): string {
    return serializeNoteWithRaw({ meta: meta(over), body })
  }

  function linkFs(files: Record<string, string>): MemAuditFs {
    return new MemAuditFs({
      dirs: [hostPath('/v'), hostPath('/v/.obsidian-mem/metadata')],
      files: { [`/v/${INTENTS_FILE}`]: renderIntentsFile(), ...files },
    })
  }

  function linkIssueIds(report: AuditReport): string[] {
    return issueIds(report).filter((id) => id.startsWith('links.'))
  }

  it('stays silent when links resolve by title, filename, or heading anchor', async () => {
    const fs = linkFs({
      [hostPath('/v/alpha.md')]: noteFixture({ index_title: 'Alpha: one' }),
      [hostPath('/v/beta.md')]: linkedNote(['Alpha: one', 'alpha', 'Alpha: one#Deep']),
    })
    const report = await run({ fs, vaults: [vault(hostPath('/v'))] })
    expect(linkIssueIds(report)).toEqual([])
    expect(report.ok).toBe(true)
  })

  it('resolves alias links through the modelled aliases of the target note (TASK-009)', async () => {
    const fs = linkFs({
      // aliases arrives through NoteMeta now, not a second raw parse.
      [hostPath('/v/gamma.md')]: linkedNote([], { index_title: 'Gamma: aliased', aliases: ['Alfy', 'Gammish'] }),
      [hostPath('/v/delta.md')]: linkedNote(['Alfy', 'Gammish']),
    })
    const report = await run({ fs, vaults: [vault(hostPath('/v'))] })
    expect(linkIssueIds(report)).toEqual([])
  })

  it('names source note and target in one INFO line per miss, deduped per note', async () => {
    const fs = linkFs({
      [hostPath('/v/alpha.md')]: linkedNote(['nonexistent-note', 'nonexistent-note']),
    })
    const report = await run({ fs, vaults: [vault(hostPath('/v'))] })
    const miss = findIssue(report, 'links.unresolved')
    expect(miss?.severity).toBe('INFO')
    expect(miss?.detail).toContain('has 1 unresolved wikilink target:')
    expect(miss?.detail).toContain('"nonexistent-note" in ' + JSON.stringify(hostPath('/v/alpha.md')))
    expect(miss?.remediation).toContain('forward stub')
    expect(report.ok).toBe(true)
  })

  it('ignores links owned by archived notes and resolves links TO archived notes', async () => {
    const fs = linkFs({
      [hostPath('/v/gone.md')]: noteFixture({ index_title: 'Gone: retired', archive: true }),
      [hostPath('/v/old.md')]: linkedNote(['dead-dead-dead'], { index_title: 'Old: retired author', archive: true }),
      [hostPath('/v/live.md')]: linkedNote(['gone', 'Gone: retired']),
    })
    const report = await run({ fs, vaults: [vault(hostPath('/v'))] })
    expect(linkIssueIds(report)).toEqual([])
  })

  it('reports the debt ISSUE at the threshold and INFO one below it', async () => {
    const targets = (count: number) => Array.from({ length: count }, (_, i) => `missing-${i + 1}`)

    const at = await run({
      fs: linkFs({ [hostPath('/v/alpha.md')]: linkedNote(targets(UNRESOLVED_LINK_ISSUE_THRESHOLD)) }),
      vaults: [vault(hostPath('/v'))],
    })
    const debt = findIssue(at, 'links.unresolved-debt')
    expect(debt?.severity).toBe('ISSUE')
    expect(debt?.detail).toContain(`has ${String(UNRESOLVED_LINK_ISSUE_THRESHOLD)} unresolved wikilink targets:`)
    expect(debt?.remediation).toContain('link sweep')
    expect(findIssue(at, 'links.unresolved')).toBeUndefined()
    expect(at.ok).toBe(false)

    const below = await run({
      fs: linkFs({ [hostPath('/v/alpha.md')]: linkedNote(targets(UNRESOLVED_LINK_ISSUE_THRESHOLD - 1)) }),
      vaults: [vault(hostPath('/v'))],
    })
    expect(findIssue(below, 'links.unresolved')?.severity).toBe('INFO')
    expect(findIssue(below, 'links.unresolved-debt')).toBeUndefined()
    expect(below.ok).toBe(true)
  })

  it('escalates a target matching several notes to the links.ambiguous ISSUE', async () => {
    // [[Dup]] answers BOTH dup.md's filename (and its stem key) and q.md's
    // index_title: neither note owns the target alone.
    const fs = linkFs({
      [hostPath('/v/dup.md')]: noteFixture({ index_title: 'Different Heading' }),
      [hostPath('/v/q.md')]: noteFixture({ index_title: 'Dup' }),
      [hostPath('/v/linker.md')]: linkedNote(['Dup']),
    })
    const report = await run({ fs, vaults: [vault(hostPath('/v'))] })
    const ambiguous = findIssue(report, 'links.ambiguous')
    expect(ambiguous?.severity).toBe('ISSUE')
    expect(ambiguous?.detail).toContain('"Dup" -> ' + JSON.stringify(hostPath('/v/dup.md')) + ', ' + JSON.stringify(hostPath('/v/q.md')))
    expect(report.ok).toBe(false)
  })

  it('resolves embeds of attachment files that are not notes', async () => {
    const fs = linkFs({
      [hostPath('/v/flow.png')]: 'PNG bytes',
      [hostPath('/v/diagram.md')]: bodyNote('Diagram: ![[flow.png]]\n', { index_title: 'Flow: diagram' }),
    })
    const report = await run({ fs, vaults: [vault(hostPath('/v'))] })
    expect(linkIssueIds(report)).toEqual([])
  })

  it('skips anchor-only links and the whole check for read-only vaults', async () => {
    const anchored = await run({
      fs: linkFs({ [hostPath('/v/a.md')]: bodyNote('see [[#Own Section]] below\n', { index_title: 'A: self anchor' }) }),
      vaults: [vault(hostPath('/v'))],
    })
    expect(linkIssueIds(anchored)).toEqual([])

    const readOnly = await run({
      fs: linkFs({ [hostPath('/v/a.md')]: linkedNote(['missing-target'], { index_title: 'A: links out' }) }),
      vaults: [vault(hostPath('/v'), 'read-only')],
    })
    expect(linkIssueIds(readOnly)).toEqual([])
  })
})

describe('runStoreAudit: model cache and dreaming lines', () => {
  it('reports an uncached embedding model', async () => {
    const report = await run({ fs: seedHealthy() })
    expect(findIssue(report, 'model.uncached')?.detail).toContain(JSON.stringify(modelCacheDir(HOME)))
  })

  it('stays quiet about the model once the cache dir has content', async () => {
    const seed = healthyVault()
    const fs = new MemAuditFs({
      dirs: [...seed.dirs, modelCacheDir(HOME)],
      files: { ...seed.files, [`${modelCacheDir(HOME)}/model.onnx`]: 'ONNX' },
    })
    const report = await run({ fs })
    expect(issueIds(report)).not.toContain('model.uncached')
  })

  it('probes a configured model.cacheDir, empty meaning uncached, named not the default dir', async () => {
    const seed = healthyVault()
    // The default dir is seeded WITH content; only the configured custom
    // dir (empty) can hold the probe's attention, pinning that the audit
    // reads the config, not the layout default.
    const fs = new MemAuditFs({
      dirs: [...seed.dirs, hostPath('/cache/models')],
      files: { ...seed.files, [`${modelCacheDir(HOME)}/model.onnx`]: 'ONNX' },
    })
    const report = await run({ fs, config: { model: { cacheDir: hostPath('/cache/models') } } })
    const uncached = findIssue(report, 'model.uncached')
    expect(uncached?.detail).toContain(JSON.stringify(hostPath('/cache/models')))
    expect(uncached?.detail).not.toContain(modelCacheDir(HOME))
  })

  it('stays quiet when the configured model.cacheDir has content', async () => {
    const seed = healthyVault()
    const fs = new MemAuditFs({
      dirs: [...seed.dirs, hostPath('/cache/models')],
      files: { ...seed.files, [hostPath('/cache/models/model.onnx')]: 'ONNX' },
    })
    const report = await run({ fs, config: { model: { cacheDir: hostPath('/cache/models') } } })
    expect(issueIds(report)).not.toContain('model.uncached')
  })

  it('echoes the last dream stamp and the dreaming schedules', async () => {
    const fs = seedHealthy()
    fs.files.set(`${DB}/state/state.json`, JSON.stringify({ lastDreamAt: 1730000000000 }))
    const report = await run({
      fs,
      status: { dreaming: { schedules: [{ id: 'nightly', label: 'Nightly compact', expression: '0 3 * * *' }], model: '', nearDuplicateThreshold: DREAM_NEAR_DUPLICATE_THRESHOLD } },
    })
    expect(report.stats.lastDreamAt).toBe(1730000000000)
    expect(findIssue(report, 'dream.last')?.detail).toContain('2024-10-27')
    expect(findIssue(report, 'dreaming.schedules')?.detail).toContain('Nightly compact')
  })
})

describe('runStoreAudit: global budget section', () => {
  function budgetFs(): MemAuditFs {
    return new MemAuditFs({
      dirs: [hostPath('/v'), hostPath('/v/.obsidian-mem/metadata'), modelCacheDir(HOME)],
      files: {
        [hostPath('/v/unread.md')]: noteFixture({ index_title: 'Unread: global', type: 'global' }),
        [hostPath('/v/read-once.md')]: noteFixture({ index_title: 'Once: global', type: 'global', read_count: 1, last_read_at: '2026-10-01' }),
        [hostPath('/v/popular.md')]: noteFixture({ index_title: 'Popular: global', type: 'global', read_count: 9, last_read_at: '2026-11-10' }),
        [hostPath('/v/domain-note.md')]: noteFixture({ index_title: 'Domain: not global', type: 'domain' }),
        [hostPath('/v/archived-global.md')]: noteFixture({ index_title: 'Archived: global', type: 'global', archive: true }),
      },
    })
  }

  it('lists live global notes least-read first, excluding archived and non-global', async () => {
    const report = await run({ fs: budgetFs(), collection: null, vaults: [vault(hostPath('/v'))] })
    expect(report.budget.globalNotePaths).toEqual([
      hostPath('/v/unread.md'),
      hostPath('/v/read-once.md'),
      hostPath('/v/popular.md'),
    ])
    expect(report.budget.globalNoteCount).toBe(3)
    // No note here is /v's globalFile (GLOBAL.md), so all stay compactable.
    expect(report.budget.compactableGlobalNotePaths).toEqual(report.budget.globalNotePaths)
  })

  it('over budget: reports an ISSUE naming the manual compaction list and the memory_dream suggestion', async () => {
    const report = await run({ fs: budgetFs(), globalIndex: globalIndexFixture({ usedTokens: 2000 }), vaults: [vault(hostPath('/v'))] })
    const over = findIssue(report, 'budget.over')
    expect(over?.severity).toBe('ISSUE')
    expect(over?.remediation).toContain('as the lighter remedy, compact the global memory only, least-read first')
    expect(over?.remediation).toContain('survey with memory_search, review with memory_read, merge or correct with memory_write, retire the weakest with archive: true')
    expect(over?.remediation).toContain('ask the user to approve this manual compaction and do not start until the user approves')
    expect(over?.remediation).toContain('the much heavier memory_dream is available for a more complete optimization of the whole memory store')
    const remediation = over?.remediation ?? ''
    expect(remediation.indexOf('unread.md')).toBeLessThan(remediation.indexOf('popular.md'))
    expect(issueIds(report)).not.toContain('budget.tracker')
    expect(report.ok).toBe(false)
  })

  // PLAN-budget-split TASK-010: the finding names Budget B's window (the
  // turn-start channel of one development cycle) and what resets it, never
  // Budget A's summed-since-the-last-dream window.
  it('budget.over names the channel and the cycle window that resets it', async () => {
    const report = await run({ fs: budgetFs(), globalIndex: globalIndexFixture({ usedTokens: 2000 }), vaults: [vault(hostPath('/v'))] })
    const over = findIssue(report, 'budget.over')
    expect(over?.detail).toContain('2000 of 1500 tokens injected by turn start in this development cycle')
    expect(over?.detail).toContain('a new root session starts a fresh cycle and a host restart clears the counter')
    expect(over?.detail).not.toContain('since the last successful dream or host restart')
    expect(over?.remediation).toContain('as the lighter remedy, compact the global memory only, least-read first')
  })

  it('honors the tracker overBudget echo even at zero used tokens', async () => {
    const report = await run({ fs: budgetFs(), globalIndex: globalIndexFixture({ usedTokens: 0, overBudget: true }), vaults: [vault(hostPath('/v'))] })
    expect(report.budget.measured).toBe(true)
    expect(report.budget.overBudget).toBe(true)
    expect(issueIds(report)).toContain('budget.over')
  })

  // TASK-015: each vault's own globalFile target is protected from the
  // dreaming pass, vault by vault. Vault B configures a different
  // globalFile, so B's GLOBAL.md is an ordinary note.
  function perVaultGlobalFs(): MemAuditFs {
    return new MemAuditFs({
      dirs: [hostPath('/vA'), hostPath('/vB'), hostPath('/vB/notes'), modelCacheDir(HOME)],
      files: {
        [hostPath('/vA/GLOBAL.md')]: noteFixture({ index_title: 'A global', type: 'global' }),
        [hostPath('/vA/loose.md')]: noteFixture({ index_title: 'Loose global', type: 'global', read_count: 1, last_read_at: '2026-10-01' }),
        [hostPath('/vB/GLOBAL.md')]: noteFixture({ index_title: 'B ordinary', type: 'global' }),
        [hostPath('/vB/notes/MAIN.md')]: noteFixture({ index_title: 'B global', type: 'global' }),
      },
    })
  }

  it('drops each vault\'s own globalFile from the compactable list but still counts it', async () => {
    const report = await run({
      fs: perVaultGlobalFs(),
      collection: null,
      globalIndex: globalIndexFixture({ usedTokens: 2000 }),
      vaults: [vault(hostPath('/vA')), vault(hostPath('/vB'), 'shared', 'notes/MAIN.md')],
    })
    // Budget math honesty: every live global note injects, protected included.
    expect(report.budget.globalNoteCount).toBe(4)
    expect(report.budget.globalNotePaths).toEqual([
      hostPath('/vA/GLOBAL.md'),
      hostPath('/vB/GLOBAL.md'),
      hostPath('/vB/notes/MAIN.md'),
      hostPath('/vA/loose.md'),
    ])
    // Protection is per-vault: A's GLOBAL.md and B's notes/MAIN.md drop;
    // B's GLOBAL.md stays compactable because B names a different file.
    expect(report.budget.compactableGlobalNotePaths).toEqual([hostPath('/vB/GLOBAL.md'), hostPath('/vA/loose.md')])
    const remediation = findIssue(report, 'budget.over')?.remediation ?? ''
    expect(remediation).toContain(JSON.stringify(hostPath('/vB/GLOBAL.md')))
    expect(remediation).toContain(JSON.stringify(hostPath('/vA/loose.md')))
    expect(remediation).not.toContain(hostPath('/vA/GLOBAL.md'))
    expect(remediation).not.toContain(hostPath('/vB/notes/MAIN.md'))
  })

  it('protected-only over budget: the remediation says compaction cannot help and names the file', async () => {
    const fs = new MemAuditFs({
      dirs: [hostPath('/v'), modelCacheDir(HOME)],
      files: {
        [hostPath('/v/GLOBAL.md')]: noteFixture({ index_title: 'Vault global', type: 'global' }),
        [hostPath('/v/domain-note.md')]: noteFixture({ index_title: 'Domain', type: 'domain' }),
      },
    })
    const report = await run({ fs, collection: null, globalIndex: globalIndexFixture({ usedTokens: 2000 }), vaults: [vault(hostPath('/v'))] })
    expect(report.budget.globalNoteCount).toBe(1)
    expect(report.budget.compactableGlobalNotePaths).toEqual([])
    const over = findIssue(report, 'budget.over')
    expect(over?.severity).toBe('ISSUE')
    expect(over?.remediation).toContain('compaction cannot help')
    expect(over?.remediation).toContain('with the user\'s approval, manually tighten')
    expect(over?.remediation).toContain(JSON.stringify(hostPath('/v/GLOBAL.md')))
    expect(over?.remediation).not.toContain('memory_dream')
  })
})

describe('runStoreAudit: bounded views', () => {
  function viewFs(): MemAuditFs {
    const old = (readCount: number, last: string | undefined, title: string) => {
      const over: Partial<NoteMeta> = { index_title: title, type: 'domain', read_count: readCount }
      if (last !== undefined) {
        over.last_read_at = last
      }
      return noteFixture(over)
    }
    const files: Record<string, string> = {
      [hostPath('/v/never.md')]: old(0, undefined, 'Never: read'),
      [hostPath('/v/stale.md')]: old(1, '2026-01-01', 'Stale: read'),
      [hostPath('/v/fresh.md')]: old(7, '2026-11-09', 'Fresh: read'),
      [hostPath('/v/archived.md')]: old(0, undefined, 'Archived: note'),
      [hostPath('/v/old-unread.md')]: old(0, undefined, 'Old: unread'),
    }
    files[hostPath('/v/archived.md')] = serializeNoteWithRaw({
      meta: meta({ index_title: 'Archived: note', type: 'domain', archive: true }),
      body: 'gone',
    })
    return new MemAuditFs({ dirs: [hostPath('/v'), hostPath('/v/.obsidian-mem/metadata')], files })
  }

  it('full lists every note by path and bounds rows by limit', async () => {
    const report = await run({ fs: viewFs(), collection: null, vaults: [vault(hostPath('/v'))] }, { limit: 2 })
    expect(report.rows.length).toBe(2)
    expect(report.totalRows).toBe(5)
    expect(report.rows[0]?.path).toBe(hostPath('/v/archived.md'))
    expect(report.view).toBe('full')
    expect(report.limit).toBe(2)
  })

  it('topStale ranks never-read before stale before fresh and drops archived', async () => {
    const report = await run({ fs: viewFs(), collection: null, vaults: [vault(hostPath('/v'))] }, { view: 'topStale' })
    expect(report.rows.map((row) => row.path)).toEqual([
      hostPath('/v/never.md'),
      hostPath('/v/old-unread.md'),
      hostPath('/v/stale.md'),
      hostPath('/v/fresh.md'),
    ])
  })

  it('oldestUnread keeps only unread live notes, oldest on disk first', async () => {
    const fs = viewFs()
    // Give old-unread.md the older mtime by seeding it into an older dir map.
    const report = await run({ fs, collection: null, vaults: [vault(hostPath('/v'))] }, { view: 'oldestUnread' })
    expect(report.rows.map((row) => row.path)).toEqual([hostPath('/v/never.md'), hostPath('/v/old-unread.md')])
  })

  it('checkpoint lists exactly the full rows, order, and totals', async () => {
    const full = await run({ fs: viewFs(), collection: null, vaults: [vault(hostPath('/v'))] }, { limit: 3 })
    const checkpoint = await run({ fs: viewFs(), collection: null, vaults: [vault(hostPath('/v'))] }, { view: 'checkpoint', limit: 3 })
    expect(checkpoint.view).toBe('checkpoint')
    expect(checkpoint.rows).toEqual(full.rows)
    expect(checkpoint.totalRows).toBe(full.totalRows)
    expect(checkpoint.rows.length).toBe(3)
  })
})

describe('runStoreAudit: rollups and walk', () => {
  it('counts usage bytes across the vault tree excluding dot dirs', async () => {
    const seed = healthyVault()
    const fs = new MemAuditFs({ dirs: seed.dirs, files: seed.files })
    const report = await run({ fs, collection: null })
    const notesBytes = Object.entries(seed.files)
      .filter(([path]) => !path.includes('.obsidian-mem') && !path.includes(INTENTS_FILE))
      .reduce((sum, [, contents]) => sum + contents.length, 0)
    expect(report.stats.totalBytes).toBe(notesBytes)
    expect(report.stats.vaultUsage).toEqual([{ vault: hostPath('/vault/notes'), notes: 2, bytes: notesBytes }])
  })
})

// ---------------------------------------------------------------------------

describe('runStoreAudit: git churn and the git rollups (TASK-008)', () => {
  /** Two-vault seed: /v1 and /v2 each own a note at the rel `alpha.md`. */
  function twoVaultFs(): MemAuditFs {
    return new MemAuditFs({
      dirs: [hostPath('/v1'), hostPath('/v1/.obsidian-mem/metadata'), hostPath('/v2'), hostPath('/v2/.obsidian-mem/metadata')],
      files: {
        [hostPath('/v1/alpha.md')]: noteFixture({ index_title: 'Alpha: one' }),
        [hostPath('/v2/alpha.md')]: noteFixture({ index_title: 'Alpha: two' }),
        // Seeded intents keep intents.missing from deciding report.ok in
        // the degradation pins, so ok reflects git influence only.
        [`/v1/${INTENTS_FILE}`]: renderIntentsFile(),
      },
    })
  }

  it('rows carry churn fractions measured over the young store', async () => {
    const report = await run({
      fs: seedHealthy(),
      gitFacts: [gitFact(hostPath('/vault/notes'), {
        headHash: 'c1',
        commits: [
          gitCommit('c1', 'alpha.md', ['alpha.md', 'beta.md']),
          gitCommit('c2', 'beta.md', ['notes/gamma.md', 'beta.md']),
        ],
      })],
    })
    // Two commits in a young store: the denominator is the store's own
    // length, and each commit credits only the note its subject names.
    const alpha = report.rows.find((row) => row.path === hostPath('/vault/notes/alpha.md'))
    const beta = report.rows.find((row) => row.path === hostPath('/vault/notes/beta.md'))
    expect(alpha?.churn).toBe(0.5)
    expect(beta?.churn).toBe(0.5)
    expect(report.stats.git).toEqual([
      { vault: hostPath('/vault/notes'), initialized: true, clean: true, headHash: 'c1', error: null },
    ])
    expect(issueIds(report).filter((id) => id.startsWith('git-'))).toEqual([])
    expect(report.ok).toBe(true)
  })

  it('keys churn by (vaultPath, rel): an unadopted vault note churns 0', async () => {
    const report = await run({
      fs: twoVaultFs(),
      collection: null,
      vaults: [vault(hostPath('/v1')), vault(hostPath('/v2'))],
      gitFacts: [gitFact(hostPath('/v1'), { commits: [gitCommit('c1', 'alpha.md')] })],
    })
    expect(report.rows.find((row) => row.path === hostPath('/v1/alpha.md'))?.churn).toBe(1)
    expect(report.rows.find((row) => row.path === hostPath('/v2/alpha.md'))?.churn).toBe(0)
    // A shared vault the reader says nothing about stays out of the rollup.
    expect(report.stats.git.map((entry) => entry.vault)).toEqual([hostPath('/v1')])
  })

  it('degrades one failed vault to its error without failing the audit', async () => {
    const report = await run({
      fs: twoVaultFs(),
      collection: null,
      vaults: [vault(hostPath('/v1')), vault(hostPath('/v2'))],
      gitFacts: [
        gitFact(hostPath('/v1'), { commits: [gitCommit('c1', 'alpha.md')] }),
        gitFact(hostPath('/v2'), {
          clean: null,
          headHash: null,
          error: 'git log failed for this vault; see the plugin log for the command error',
          commits: [],
        }),
      ],
    })
    expect(report.stats.git[1]).toEqual({
      vault: hostPath('/v2'),
      initialized: true,
      clean: null,
      headHash: null,
      error: 'git log failed for this vault; see the plugin log for the command error',
    })
    expect(report.rows.find((row) => row.path === hostPath('/v2/alpha.md'))?.churn).toBe(0)
    const error = findIssue(report, 'git-error')
    expect(error?.severity).toBe('INFO')
    expect(error?.detail).toContain(hostPath('/v2'))
    expect(error?.detail).toContain('git log failed')
    expect(error?.remediation).toBe('check the vault\'s git state; the Obsidian Mem card owns the Use Git toggle')
    expect(issueIds(report)).not.toContain('git-not-adopted')
    expect(report.ok).toBe(true)
  })

  it('reports a shared vault with no repository as git-not-adopted INFO', async () => {
    const report = await run({
      fs: seedHealthy(),
      gitFacts: [gitFact(hostPath('/vault/notes'), { initialized: false, clean: null, headHash: null })],
    })
    const notAdopted = findIssue(report, 'git-not-adopted')
    expect(notAdopted?.severity).toBe('INFO')
    expect(notAdopted?.detail).toContain(JSON.stringify(hostPath('/vault/notes')))
    expect(notAdopted?.remediation).toContain('Use Git toggle')
    expect(report.stats.git[0]?.initialized).toBe(false)
    expect(report.rows.every((row) => row.churn === 0)).toBe(true)
    expect(issueIds(report)).not.toContain('git-error')
    expect(report.ok).toBe(true)
  })

  it('a disabled git gate answers the empty list: churn 0 everywhere, empty rollup', async () => {
    const report = await run({ fs: seedHealthy() })
    expect(report.stats.git).toEqual([])
    expect(report.rows.every((row) => row.churn === 0)).toBe(true)
    expect(issueIds(report).filter((id) => id.startsWith('git-'))).toEqual([])
  })

  it('read-only vaults never appear in the git rollup and never churn', async () => {
    const report = await run({
      fs: twoVaultFs(),
      collection: null,
      vaults: [vault(hostPath('/v1')), vault(hostPath('/v2'), 'read-only')],
      // A reader that wrongly hands facts for the read-only vault: the
      // engine still refuses it a rollup line and a churn map.
      gitFacts: [
        gitFact(hostPath('/v1'), { commits: [gitCommit('c1', 'alpha.md')] }),
        gitFact(hostPath('/v2'), { commits: [gitCommit('c1', 'alpha.md')] }),
      ],
    })
    expect(report.stats.git.map((entry) => entry.vault)).toEqual([hostPath('/v1')])
    expect(report.rows.find((row) => row.path === hostPath('/v2/alpha.md'))?.churn).toBe(0)
    expect(report.rows.find((row) => row.path === hostPath('/v1/alpha.md'))?.churn).toBe(1)
  })
})

// ---------------------------------------------------------------------------

describe('inventoryVault + seam shape', () => {
  it('the audit fs seam exposes no write method at all', () => {
    expect(Object.keys(nodeAuditFs).sort()).toEqual(['exists', 'listDirectory', 'readFile', 'stat'])
  })

  it('a vault entry that is not a directory yields the empty inventory', () => {
    const fs = new MemAuditFs({ files: { [hostPath('/not-a-dir')]: 'x' } })
    const inventory = inventoryVault(vault(hostPath('/not-a-dir')), fs)
    expect(inventory.facts.exists).toBe(true)
    expect(inventory.facts.rootIsDirectory).toBe(false)
    expect(inventory.facts.sidecarPresent).toBe(false)
    expect(inventory.notes).toEqual([])
  })
})

// ---------------------------------------------------------------------------

function fakeCtx() {
  const ctx = {
    reflect: {
      provide: () => () => {},
    },
    logger: () => ({ info: () => {}, warn: () => {}, error: () => {}, debug: () => {} }),
    effect: (execute: () => () => void) => {
      const dispose = execute()
      return () => {
        dispose()
      }
    },
    get: () => undefined,
  }
  return ctx as unknown as Context
}

describe('ObsidianMemService.audit(): doctor, not accessor', () => {
  it('never provisions and mutates nothing on a never-touched service', async () => {
    const seed = healthyVault()
    const fs = new MemAuditFs({ dirs: seed.dirs, files: seed.files })
    const service = new ObsidianMemService(
      fakeCtx(),
      { vaults: [{ path: hostPath('/vault/notes'), mode: 'shared' }], milvus: { dbPath: DB } },
      { homedir: () => HOME, fs, auditFs: fs },
    )
    const report = await service.audit()
    expect(fs.mutations).toEqual([])
    expect(report.stats.vaultCount).toBe(1)
    expect(report.stats.noteCount).toBe(2)
    // Never provisioned: index cold (INFO), collection never contacted.
    expect(issueIds(report)).toContain('index.cold')
    expect(report.stats.collectionCount).toBeNull()
    // ensureMemoryAccess side effects (default vault, intents seed, dbDir)
    // would all show up as mutations; none happened.
    expect(fs.exists(defaultVaultPath(HOME))).toBe(false)
  })
})

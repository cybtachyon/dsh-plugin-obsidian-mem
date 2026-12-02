/**
 * DreamOrchestrator spec (TASK-035 DoD): candidate ranking with faked
 * vectors and stats, the golden work-plan text, prompt seed-once with
 * render-on-load tunables, the single-flight guard armed before the first
 * await, the ext launch sequence (session dream-<uuid> with resolved
 * provider/model AgentOptions, followup, whenIdle, dispose) with the
 * full launch-message identity pin (PLAN-dream-transcript-fix TASK-003),
 * the provider/model precedence and blocked resolution (dream-launch
 * TASK-001), the host agentDefaultModel route (TASK-002), failed-turn
 * detection from the session log (TASK-003), the load-bearing scoring
 * order (relevancy scored against the PREVIOUS stamp, THEN lastDreamAt
 * written), the ok-path onRunSucceeded dep firing exactly once
 * (PLAN-budget-rebaseline TASK-002), the ok-path memory git commit
 * seam with its summary fold (PLAN-git-versioning TASK-006), the launch-time
 * Pre-Sync fetch seam with its launch-text roots block (PLAN-findings-ledger
 * TASK-013), and the launch prompt-isolation setup
 * handed to create (PLAN-dream-isolation TASK-002), the dream-log
 * operations with their read-before-write guard plus the service.dream()
 * routing (PLAN-dream-log-ops TASK-004), and the delegation preset launch
 * with its memoized register and composed setup mount (PLAN-dream-delegation
 * TASK-005). Everything external is a fake:
 * ServiceFs in memory, inventories as data, a fake agents gateway (whose
 * agent double answers ownEvents with a scripted transcript), a fake host
 * default-model route, a fake agentPresets registry, faked vectors.
 */

import { describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'

import { DEFAULT_CHURN_THRESHOLD_PERCENT, DEFAULT_CHURN_WINDOW_COMMITS, GLOBAL_MEMORY_FILE_DEFAULT, NOTE_TIMELINE_BYTES } from '../../core/lib/index.js'
import { hostPath } from '../../core/tests/host-path.ts'
import type { NoteMeta } from '../../core/lib/index.js'
import { DEFAULT_DREAM_PROMPT, DREAM_AGENT_PRESET_ID, DreamBlockedError, DreamBusyError, DreamLogReadRequiredError, DreamLogStaleError, DreamOrchestrator, dreamPromptIsolationSetup, renderPromptTunables } from '../src/dream.ts'
import type { DreamDeps, DreamVectorTarget } from '../src/dream.ts'
import type { DreamAgentPresetDefinition, DreamAgentPresetsGateway, DreamAgentPromptScope, DreamAgentsGateway, DreamLaunchUserMessage } from '../src/dream-gateways.ts'
import { createdEntry, failedTurnError, fakeGateway, turnEndRecord } from './dream-testkit.ts'
import type { AuditedNote, AuditFs, VaultInventory } from '../src/audit.ts'
import { DEFAULT_BUDGETS } from '../src/config.ts'
import type { ObsidianMemConfig, ResolvedObsidianMemConfig } from '../src/config.ts'
import { ObsidianMemService } from '../src/service.ts'
import type { ObsidianMemHooks, ServiceFs } from '../src/service.ts'

const DB = hostPath('/data/mem-db')
const SHARED = hostPath('/vault/shared')
const READ_ONLY = hostPath('/vault/ro')
const LAST_DREAM_ISO = '2026-06-01T12:00:00Z'
const HOME = hostPath('/home/test')

// The one DREAMS.md the log operations resolve (PLAN-dream-log-ops Q3):
// <first existing shared vault>/.obsidian-mem/metadata/DREAMS.md.
const DIARY = hostPath(`${SHARED}/.obsidian-mem/metadata/DREAMS.md`)
const DIARY_TEXT = '# Dream Diary\n\n## 2026-11-02 Step 1: Post-Cognition\n\nMerged the near-duplicate cluster.\n'

// Guard and resolution-failure messages from dream.ts, pinned verbatim:
// the tool maps the two error classes to kind values and the plain Error
// is the user-facing remedy text (PLAN-dream-log-ops TASK-001).
const LOG_READ_REQUIRED = 'log_edit needs a preceding log_read of the dream log (run memory_dream with operation "log_read" first)'
const LOG_STALE = 'the dream log changed since the last log_read; run log_read again and rebase the log_edit on its contents'
const NO_SHARED_VAULT = 'the DREAMS.md dream log lives under the first shared vault\'s metadata dir, and no shared vault exists (register a shared vault first)'

// ---------------------------------------------------------------------------
// In-memory ServiceFs with a mutation ledger.

class MemFs implements ServiceFs {
  readonly files = new Map<string, string>()
  readonly dirs = new Set<string>()
  readonly mutations: string[] = []

  // Lookups accept any path flavor (TASK-010): fixture templates may mix
  // a '/'-spelled tail onto a join-form base, so a direct hit is followed
  // by a canonical-form scan. Storage stays as written.
  private static readonly canon = (path: string): string => path.replaceAll('\\', '/')

  private getFile(path: string): string | undefined {
    const direct = this.files.get(path) ?? this.files.get(MemFs.canon(path))
    if (direct !== undefined) {
      return direct
    }
    const wanted = MemFs.canon(path)
    for (const [key, contents] of this.files) {
      if (MemFs.canon(key) === wanted) {
        return contents
      }
    }
    return undefined
  }

  private hasDir(path: string): boolean {
    if (this.dirs.has(path) || this.dirs.has(MemFs.canon(path))) {
      return true
    }
    const wanted = MemFs.canon(path)
    for (const dir of this.dirs) {
      if (MemFs.canon(dir) === wanted) {
        return true
      }
    }
    return false
  }

  constructor(seed: { dirs?: string[]; files?: Record<string, string> } = {}) {
    for (const dir of seed.dirs ?? []) {
      this.dirs.add(dir)
    }
    for (const [path, contents] of Object.entries(seed.files ?? {})) {
      this.files.set(path, contents)
    }
  }

  exists(path: string): boolean {
    return this.getFile(path) !== undefined || this.hasDir(path)
  }

  realpath(path: string): string {
    return path
  }

  mkdirp(path: string): void {
    this.mutations.push(`mkdirp ${path}`)
    this.dirs.add(path)
  }

  readFile(path: string): string | null {
    return this.getFile(path) ?? null
  }

  writeFile(path: string, contents: string): void {
    this.mutations.push(`writeFile ${path}`)
    this.files.set(path, contents)
  }

  rename(from: string, to: string): void {
    this.mutations.push(`rename ${from} -> ${to}`)
    const moved = this.files.get(from)
    this.files.delete(from)
    if (moved !== undefined) {
      this.files.set(to, moved)
    }
  }

  unlink(path: string): void {
    this.mutations.push(`unlink ${path}`)
    this.files.delete(path)
  }

  stat(path: string): { mtimeMs: number } | null {
    return this.exists(path) ? { mtimeMs: 0 } : null
  }
}

// ---------------------------------------------------------------------------
// Fixtures.

function meta(over: Partial<NoteMeta> = {}): NoteMeta {
  return {
    index_title: 'Topic: scenario',
    index_description: 'what this note decides',
    type: 'global',
    archive: false,
    created: '2026-01-01',
    updated: '2026-01-01',
    read_count: 0,
    ...over,
  }
}

function note(
  vaultPath: string,
  name: string,
  over: { meta?: Partial<NoteMeta>; sizeBytes?: number } = {},
): AuditedNote {
  const rel = `${name}.md`
  return {
    path: hostPath(`${vaultPath}/${rel}`),
    vaultPath,
    rel,
    sizeBytes: over.sizeBytes ?? 2048,
    mtimeMs: 1_700_000_000_000,
    flaggedNotRead: false,
    malformed: null,
    meta: meta({ index_title: `${name}: scenario`, ...over.meta }),
    indexed: true,
    linkTargets: [],
    aliases: [],
  }
}

function brokenNote(vaultPath: string, name: string): AuditedNote {
  return { ...note(vaultPath, name), meta: null, malformed: '"bad frontmatter"' }
}

// goneInventory scripts a registered vault whose root is gone from disk
// (facts.exists false): the removed-or-unmounted vault the log path seam
// must skip.
function goneInventory(vaultPath: string, mode: 'shared' | 'read-only'): VaultInventory {
  return {
    ...inventory(vaultPath, mode, []),
    facts: { exists: false, rootIsDirectory: false, sidecarPresent: false, writable: false },
  }
}

function inventory(vaultPath: string, mode: 'shared' | 'read-only', notes: AuditedNote[], globalFile: string = GLOBAL_MEMORY_FILE_DEFAULT): VaultInventory {
  return {
    vault: { path: vaultPath, mode, globalFile, source: 'settings' },
    facts: { exists: true, rootIsDirectory: true, sidecarPresent: true, writable: mode === 'shared' },
    notes,
    reservedMisplaced: [],
    walkTruncated: false,
    usageBytes: notes.reduce((sum, entry) => sum + entry.sizeBytes, 0),
    nonNoteFiles: [],
    state: { path: `${vaultPath}/.obsidian-mem/metadata/state.json`, present: true, parseError: null, modelId: 'm', vectorDim: 384, fileCount: notes.length, expectedChunks: notes.length, fileKeys: notes.map((entry) => entry.rel) },
  }
}

function configFixture(overrides: Partial<ResolvedObsidianMemConfig> = {}): ResolvedObsidianMemConfig {
  return {
    vaults: [],
    vectorDim: 384,
    model: { id: 'model', dtype: 'q8', cacheDir: hostPath(`${DB}/models`) },
    milvus: { mode: 'spawn', address: '', dbPath: DB, readinessTimeoutMs: 1, uvxPath: '' },
    // The dream path reads budgets.globalMemoryTokens for the prompt tunable
    // only, so it carries the shipped default. The sibling knobs stay inert
    // fixture values, kept off the defaults so a wrong-key substitution in
    // renderPromptTunables still fails.
    budgets: {
      ...DEFAULT_BUDGETS,
      turnStartRecallTokens: 500,
      readSections: 4,
    },
    llm: { enabled: false, baseUrl: '', model: '', apiKeyEnv: '', timeoutMs: 45_000 },
    dreaming: { schedules: [], model: '', nearDuplicateThreshold: 0.92 },
    git: {
      enabled: false,
      churnThresholdPercent: DEFAULT_CHURN_THRESHOLD_PERCENT,
      churnWindowCommits: DEFAULT_CHURN_WINDOW_COMMITS,
    },
    ...overrides,
  }
}

function stampedFs(files: Record<string, string> = {}): MemFs {
  return new MemFs({
    files: { [hostPath(`${DB}/state/state.json`)]: JSON.stringify({ lastDreamAt: Date.parse(LAST_DREAM_ISO) }), ...files },
  })
}

interface DepsOptions {
  fs?: MemFs
  inventories?: VaultInventory[]
  config?: ResolvedObsidianMemConfig
  /**
   * GlobalMemoryIndex pair the run reports. Never the shipped cap: the plan
   * goldens print these digits verbatim, and an over-budget case needs
   * usedTokens past budgetTokens, which only a small pair guarantees.
   */
  globalIndex?: { budgetTokens: number; usedTokens: number; remainingTokens: number; overBudget?: boolean }
  gateway?: DreamAgentsGateway | null
  /** Preset seam thunk; the key's absence mirrors the DreamDeps optional seam. */
  agentPresetsGateway?: () => DreamAgentPresetsGateway | undefined
  defaultAgentOptions?: () => { provider?: string; model?: string } | undefined
  vectors?: (targets: readonly DreamVectorTarget[]) => Promise<Map<string, number[]>>
  commitMemory?: (message: string) => Promise<Array<{ vault: string; hash: string | null }>>
  syncMemory?: () => Promise<Array<{ vault: string; fetched: boolean }>>
  onRunSucceeded?: () => void
  logs?: string[]
}

function deps(fixture: DepsOptions): DreamDeps {
  return {
    fs: fixture.fs ?? new MemFs(),
    config: fixture.config ?? configFixture(),
    inventories: () => fixture.inventories ?? [],
    // GlobalMemoryIndex requires overBudget under exactOptionalPropertyTypes;
    // supply the production default (used > budget) when the fixture omits it.
    globalIndex: () => {
      // The idle-index default reads the shipped cap: no case asserts its
      // digits, and a stale literal here would restate the default. The
      // over-budget and headroom cases pass their own small pairs.
      const defaultTokens = DEFAULT_BUDGETS.globalMemoryTokens
      const globalIndex = fixture.globalIndex
        ?? { budgetTokens: defaultTokens, usedTokens: 0, remainingTokens: defaultTokens }
      return { ...globalIndex, overBudget: globalIndex.overBudget ?? globalIndex.usedTokens > globalIndex.budgetTokens }
    },
    agentsGateway: () => fixture.gateway ?? undefined,
    // exactOptionalPropertyTypes: the seam is present only when the fixture
    // passes a thunk; absent means the key never reaches DreamDeps.
    ...(fixture.agentPresetsGateway === undefined
      ? {}
      : { agentPresetsGateway: fixture.agentPresetsGateway }),
    defaultAgentOptions: fixture.defaultAgentOptions ?? (() => ({ provider: 'acme', model: 'm-1' })),
    noteVectors: fixture.vectors ?? (async () => new Map<string, number[]>()),
    commitMemory: fixture.commitMemory ?? (async () => []),
    syncMemory: fixture.syncMemory ?? (async () => []),
    onRunSucceeded: fixture.onRunSucceeded ?? (() => {}),
    log: (message) => {
      ;(fixture.logs ?? []).push(message)
    },
  }
}

// ---------------------------------------------------------------------------
// Mini service harness for the dream() log routing (PLAN-dream-log-ops
// TASK-004). Construction is side-effect free and the log operations touch
// only the fs seams plus the vault registry, so no launcher, client,
// embedder, or indexer is needed; ctx.get answers undefined for every host
// service, so the agents gateway is unmounted and only `run` could ever
// notice (the routing pins prove log requests never look at it).

function fakeCtx() {
  const ctx = {
    reflect: { provide: () => () => {} },
    logger: () => ({ info: () => {}, warn: () => {}, error: () => {}, debug: () => {} }),
    effect: (execute: () => () => unknown) => {
      execute()
      return () => {}
    },
    // Host ctx.get answers undefined for a service that is not mounted.
    get: () => undefined,
  }
  return { ctx: ctx as unknown as Context }
}

function serviceHarness(options: { fs?: MemFs; config?: ObsidianMemConfig } = {}) {
  const fs = options.fs ?? new MemFs({ dirs: [SHARED] })
  const auditFs: AuditFs = {
    exists: (path) => fs.exists(path),
    stat: (path) => fs.exists(path) ? { sizeBytes: 0, mtimeMs: 0, directory: true, writable: true } : null,
    readFile: (path) => fs.readFile(path),
    // Empty tree: the routing pins never read note data.
    listDirectory: () => [],
  }
  const hooks: ObsidianMemHooks = { homedir: () => HOME, fs, auditFs }
  const config: ObsidianMemConfig = options.config ?? { vaults: [{ path: SHARED, mode: 'shared' }], milvus: { dbPath: DB } }
  const service = new ObsidianMemService(fakeCtx().ctx, config, hooks)
  return { fs, service }
}

// CaptureThrow runs fn, returns the thrown error, and fails the test when
// nothing threw. The log guards mutate state on throw (they disarm), so
// the assertions capture once instead of calling the guarded method per
// matcher.
function captureThrow(fn: () => unknown): unknown {
  try {
    fn()
  }
  catch (error: unknown) {
    return error
  }
  throw new Error('expected the call to throw')
}

// ---------------------------------------------------------------------------

describe('plan: candidate ranking', () => {
  it('ranks weighted reasons, skips archived and unparseable, and flags read-only vaults', async () => {
    const shared = inventory(SHARED, 'shared', [
      note(SHARED, 'never-read'),
      note(SHARED, 'hot', { meta: { read_count: 9, last_read_at: '2026-11-10' } }),
      note(SHARED, 'huge-timeline', { meta: { read_count: 2, last_read_at: '2026-11-09' }, sizeBytes: NOTE_TIMELINE_BYTES + 1 }),
      note(SHARED, 'archived', { meta: { archive: true, read_count: 4 } }),
      brokenNote(SHARED, 'broken'),
    ])
    const readOnly = inventory(READ_ONLY, 'read-only', [note(READ_ONLY, 'ro-never-read')])
    const orchestrator = new DreamOrchestrator(deps({
      inventories: [shared, readOnly],
      // A small over-budget pair: the ranking weights below need used > budget.
      globalIndex: { budgetTokens: 1500, usedTokens: 2000, remainingTokens: -500 },
    }))
    const plan = await orchestrator.plan()
    const names = plan.candidates.map((candidate) => candidate.path.split(hostPath('/')).pop())
    // weights: oversized 3 + global-budget 4 > never-read 2 + global-budget 4
    // (path tie-break puts /vault/ro first) > global-budget alone.
    expect(names).toEqual(['huge-timeline.md', 'ro-never-read.md', 'never-read.md', 'hot.md'])
    expect(plan.candidates.some((candidate) => candidate.path.endsWith('archived.md'))).toBe(false)
    expect(plan.candidates.some((candidate) => candidate.path.endsWith('broken.md'))).toBe(false)
    const neverRead = plan.candidates[1]
    expect(neverRead?.mode).toBe('read-only')
    expect(neverRead?.reasons).toEqual(['never-read', 'global-over-budget'])
    expect(plan.candidates[0]?.reasons).toEqual(['oversized-timeline', 'global-over-budget'])
    expect(plan.stats.oversized).toBe(1)
    expect(plan.stats.staleOrUnread).toBe(2)
    expect(plan.budget.overBudget).toBe(true)
    // least-read first, path tie-break.
    expect(plan.budget.globalNotePaths).toEqual([
      hostPath(`${READ_ONLY}/ro-never-read.md`),
      hostPath(`${SHARED}/never-read.md`),
      hostPath(`${SHARED}/huge-timeline.md`),
      hostPath(`${SHARED}/hot.md`),
    ])
    expect(plan.plan).toContain('read-only: raise the review with the user instead of editing')
  })

  it('does not rank previously-read notes until a dream stamp exists', async () => {
    const orchestrator = new DreamOrchestrator(deps({
      inventories: [inventory(SHARED, 'shared', [
        note(SHARED, 'read-long-ago', { meta: { type: 'domain', read_count: 1, last_read_at: '2026-01-05' } }),
      ])],
    }))
    const plan = await orchestrator.plan()
    expect(plan.candidates).toEqual([])
    expect(plan.plan).toBe('No candidates found: the store needs no compaction work this run.')
  })

  it('ranks unread-since-last-dream once a dream stamp exists', async () => {
    const orchestrator = new DreamOrchestrator(deps({
      fs: stampedFs(),
      inventories: [inventory(SHARED, 'shared', [
        note(SHARED, 'stale', { meta: { type: 'domain', read_count: 3, last_read_at: '2026-03-01' } }),
        note(SHARED, 'fresh', { meta: { type: 'domain', read_count: 1, last_read_at: '2026-11-01' } }),
      ])],
    }))
    const plan = await orchestrator.plan()
    expect(plan.candidates.map((candidate) => candidate.path.split(hostPath('/')).pop())).toEqual(['stale.md'])
    expect(plan.candidates[0]?.reasons).toEqual(['unread-since-last-dream'])
    expect(plan.lastDreamAt).toBe(Date.parse(LAST_DREAM_ISO))
  })

  it('clusters near-duplicates over faked vectors and leaves singletons out', async () => {
    const target = (name: string): string => hostPath(`${SHARED}/${name}.md`)
    const orchestrator = new DreamOrchestrator(deps({
      inventories: [inventory(SHARED, 'shared', [
        note(SHARED, 'a'),
        note(SHARED, 'b'),
        note(SHARED, 'c'),
      ])],
      vectors: async () => new Map<string, number[]>([
        [target('a'), [0.98, 0.02]],
        [target('b'), [0.97, 0.03]],
        [target('c'), [0.10, 0.90]],
      ]),
    }))
    const plan = await orchestrator.plan()
    expect(plan.clusters).toEqual([[target('a'), target('b')]])
    expect(plan.skipped).toEqual([])
    expect(plan.plan).toContain(`Merge near-duplicate: memory_read ${target('a')} and ${target('b')}`)
    expect(plan.plan).toContain(`memory_write ${target('b')} with archive=true`)
    // clustered notes get merge actions, not duplicate review lines.
    expect(plan.plan).toContain(`Review (never-read): ${target('c')}`)
    expect(plan.plan).not.toContain(`Review (never-read): ${target('a')}`)
  })

  it('skips the near-duplicate check honestly when vectors answer empty', async () => {
    const orchestrator = new DreamOrchestrator(deps({
      inventories: [inventory(SHARED, 'shared', [note(SHARED, 'a')])],
    }))
    const plan = await orchestrator.plan()
    expect(plan.clusters).toEqual([])
    expect(plan.skipped).toEqual([
      'near-duplicate analysis (no stored vectors available: the vector index is cold or the candidates are unindexed)',
    ])
    expect(plan.plan).toContain('Skipped check')
  })

  // TASK-015: a vault's own globalFile note is never a candidate, so it
  // enters no cluster and no work line, while still counting in the budget.
  it('never ranks or clusters a vault globalFile, and protection is per vault', async () => {
    const a = hostPath(`${SHARED}/a.md`)
    const b = hostPath(`${SHARED}/b.md`)
    const orchestrator = new DreamOrchestrator(deps({
      inventories: [
        inventory(SHARED, 'shared', [
          // Never-read + oversized + global-over-budget: every reason, still skipped.
          note(SHARED, 'GLOBAL', { sizeBytes: NOTE_TIMELINE_BYTES + 1 }),
          note(SHARED, 'a'),
          note(SHARED, 'b'),
        ]),
        // Vault B names a different global file: its GLOBAL.md stays an ordinary note.
        inventory(READ_ONLY, 'read-only', [note(READ_ONLY, 'GLOBAL')], 'notes/MAIN.md'),
      ],
      // Over-budget pair: this case needs the global-over-budget reason on
      // every note, which a small cap is the only way to guarantee.
      globalIndex: { budgetTokens: 1500, usedTokens: 2000, remainingTokens: -500 },
      vectors: async () => new Map<string, number[]>([
        [hostPath(`${SHARED}/GLOBAL.md`), [1, 0]],
        [a, [0.99, 0.01]],
        [b, [0.98, 0.02]],
      ]),
    }))
    const plan = await orchestrator.plan()
    const candidatePaths = plan.candidates.map((candidate) => candidate.path)
    expect(candidatePaths).not.toContain(hostPath(`${SHARED}/GLOBAL.md`))
    expect(candidatePaths).toContain(hostPath(`${READ_ONLY}/GLOBAL.md`))
    // The protected copy carries a near-duplicate vector and still never clusters.
    expect(plan.clusters).toEqual([[a, b]])
    // Budget math honesty: the protected note counts, it just never works.
    expect(plan.budget.globalNoteCount).toBe(4)
    expect(plan.budget.globalNotePaths).toEqual([hostPath(`${READ_ONLY}/GLOBAL.md`), hostPath(`${SHARED}/GLOBAL.md`), a, b])
    expect(plan.budget.compactableGlobalNotePaths).toEqual([hostPath(`${READ_ONLY}/GLOBAL.md`), a, b])
    expect(plan.plan).not.toContain(hostPath(`${SHARED}/GLOBAL.md`))
  })

  it('answers the cannot-help work plan when every live global note is protected', async () => {
    const orchestrator = new DreamOrchestrator(deps({
      inventories: [inventory(SHARED, 'shared', [
        note(SHARED, 'GLOBAL'),
        note(SHARED, 'domain-note', { meta: { type: 'domain', read_count: 1, last_read_at: '2026-11-09' } }),
      ])],
      // 1800 over a 1500 cap: the pair the cannot-help golden line prints.
      globalIndex: { budgetTokens: 1500, usedTokens: 1800, remainingTokens: -300 },
    }))
    const plan = await orchestrator.plan()
    expect(plan.budget.globalNoteCount).toBe(1)
    expect(plan.budget.compactableGlobalNotePaths).toEqual([])
    expect(plan.plan).toBe([
      `1. Global memory is over budget (1800 of 1500 tokens injected by turn start in this development cycle; a new root session starts a fresh cycle and a host restart clears the counter), and every live global note is a vault global file the dreaming pass never compacts: compaction cannot help; with the user's approval, manually tighten ${hostPath('/vault/shared/GLOBAL.md')} to reclaim budget.`,
      '2. Skipped check: near-duplicate analysis (no candidates to compare).',
    ].join('\n'))
  })

  it('answers the golden work plan text for a small over-budget store', async () => {
    const orchestrator = new DreamOrchestrator(deps({
      fs: stampedFs(),
      inventories: [inventory(SHARED, 'shared', [
        note(SHARED, 'stale-global', { meta: { read_count: 1, last_read_at: '2026-03-01' } }),
        note(SHARED, 'timeline', { meta: { type: 'domain', read_count: 2, last_read_at: '2026-11-09' }, sizeBytes: NOTE_TIMELINE_BYTES + 1 }),
      ])],
      // 1800 over a 1500 cap: the pair the golden work plan text prints.
      globalIndex: { budgetTokens: 1500, usedTokens: 1800, remainingTokens: -300 },
    }))
    const plan = await orchestrator.plan()
    expect(plan.plan).toBe([
      `1. Split timeline ${hostPath('/vault/shared/timeline.md')}: keep the conclusion in it and move the history into a ${hostPath('/vault/shared/timeline_history.md')} note at the vault root (reserved, never indexed).`,
      `2. Compact global note ${hostPath('/vault/shared/stale-global.md')}: it injects into every session; tighten it to a conclusion pointer.`,
      `3. Review (unread-since-last-dream, global-over-budget): ${hostPath('/vault/shared/stale-global.md')}: verify it with memory_read; correct it or set archive=true when it no longer holds.`,
      `4. Global memory is over budget (1800 of 1500 tokens injected by turn start in this development cycle; a new root session starts a fresh cycle and a host restart clears the counter). 1 live global notes inject; as the lighter remedy, compact just these notes, least-read first: ${hostPath('/vault/shared/stale-global.md')}; survey with memory_search, review with memory_read, merge or correct with memory_write, retire the weakest with archive: true; ask the user to approve this manual compaction and do not start until the user approves. Also suggest to the user that executing this plan via operation run is the much heavier, more complete optimization of the whole memory store.`,
      '5. Skipped check: near-duplicate analysis (no stored vectors available: the vector index is cold or the candidates are unindexed).',
    ].join('\n'))
  })

  it('answers the windowed headroom work plan for a measured, under-budget tracker', async () => {
    const orchestrator = new DreamOrchestrator(deps({
      inventories: [inventory(SHARED, 'shared', [
        note(SHARED, 'GLOBAL'),
        // Oversized regardless of budget: keeps the plan past the
        // "No candidates found" short-circuit so the headroom line prints.
        note(SHARED, 'timeline', { meta: { type: 'domain', read_count: 2, last_read_at: '2026-11-09' }, sizeBytes: NOTE_TIMELINE_BYTES + 1 }),
      ])],
      // 1200 of a 1500 cap: the under-budget pair the headroom line prints.
      globalIndex: { budgetTokens: 1500, usedTokens: 1200, remainingTokens: 300 },
    }))
    const plan = await orchestrator.plan()
    expect(plan.budget.overBudget).toBe(false)
    expect(plan.plan).toBe([
      `1. Split timeline ${hostPath('/vault/shared/timeline.md')}: keep the conclusion in it and move the history into a ${hostPath('/vault/shared/timeline_history.md')} note at the vault root (reserved, never indexed).`,
      '2. Global budget headroom: 1 live global notes, 1200 of 1500 tokens injected by turn start in this development cycle; a new root session starts a fresh cycle and a host restart clears the counter.',
      '3. Skipped check: near-duplicate analysis (no stored vectors available: the vector index is cold or the candidates are unindexed).',
    ].join('\n'))
  })
})

describe('prompt: seed once, render tunables on every load', () => {
  // PromptBudgetTokens is the budgets magnitude these two specs render: a
  // fixture value kept off the shipped default (the configFixture default) so
  // the digits the renderer prints witness the placeholder substitution
  // instead of restating the default a second time.
  const promptBudgetTokens = 2500
  const promptTunableConfig = (): ResolvedObsidianMemConfig => configFixture({
    budgets: { ...configFixture().budgets, globalMemoryTokens: promptBudgetTokens },
  })

  it('seeds the default prompt file once and renders tunables from config', () => {
    const fs = new MemFs()
    const orchestrator = new DreamOrchestrator(deps({ fs, config: promptTunableConfig() }))
    const first = orchestrator.loadPrompt()
    expect(fs.files.get(hostPath(`${DB}/dream-prompt.md`))).toBe(DEFAULT_DREAM_PROMPT)
    expect(first).toContain('12288')
    expect(first).toContain('2500')
    expect(first).toContain('0.92')
    // TASK-006: the Step 4 churn sentence renders from the git group.
    expect(first).toContain(`50% of the last ${String(DEFAULT_CHURN_WINDOW_COMMITS)}`)
    expect(first).toContain('_history.md')
    // The seeded protocol names the sidecar diary location, not a vault-root
    // DREAMS.md (PLAN-vault-layout TASK-006).
    expect(first).toContain('`DREAMS.md` in the first shared vault\'s .obsidian-mem/metadata/')
    expect(first).not.toContain('at the first shared vault root')
    expect(first).not.toContain('{{')
    expect(fs.mutations).toEqual([`mkdirp ${DB}`, `writeFile ${hostPath(`${DB}/dream-prompt.md`)}`])
    // Second load: no re-seed, same render.
    expect(orchestrator.loadPrompt()).toBe(first)
    expect(fs.mutations).toHaveLength(2)
  })

  it('keeps user edits and re-renders tunables from changed config', () => {
    const fs = new MemFs({ dirs: [DB], files: { [hostPath(`${DB}/dream-prompt.md`)]: 'Split notes above {{NOTE_TIMELINE_BYTES}} bytes; budget {{GLOBAL_MEMORY_TOKENS}}.' } })
    const orchestrator = new DreamOrchestrator(deps({ fs, config: promptTunableConfig() }))
    expect(orchestrator.loadPrompt()).toBe('Split notes above 12288 bytes; budget 2500.')
    // A config change is picked up next load without touching the file; 900 is
    // this case's own magnitude, chosen off both fixture defaults.
    const other = new DreamOrchestrator(deps({
      fs,
      config: configFixture({ budgets: { ...configFixture().budgets, globalMemoryTokens: 900 } }),
    }))
    expect(other.loadPrompt()).toBe('Split notes above 12288 bytes; budget 900.')
    expect(fs.mutations).toEqual([])
    expect(renderPromptTunables('unknown {{PLACEHOLDER}} stays', configFixture())).toBe('unknown {{PLACEHOLDER}} stays')
  })

  it('renders every {{...}} token of the prepared prompt and no stray placeholder survives', () => {
    // Collected first so a failure names the exact token the renderer lost.
    const tokens = [...DEFAULT_DREAM_PROMPT.matchAll(/\{\{[^{}]*\}\}/g)].map((match) => match[0])
    expect(tokens).toEqual(expect.arrayContaining([
      '{{NOTE_TIMELINE_BYTES}}',
      '{{ARCHIVE_HISTORY_SUFFIX}}',
      '{{GLOBAL_MEMORY_TOKENS}}',
      '{{NEAR_DUPLICATE_THRESHOLD}}',
      '{{CHURN_THRESHOLD_PERCENT}}',
      '{{CHURN_WINDOW_COMMITS}}',
    ]))
    const rendered = renderPromptTunables(DEFAULT_DREAM_PROMPT, configFixture())
    expect([...rendered.matchAll(/\{\{[^{}]*\}\}/g)].map((match) => match[0])).toEqual([])
    expect(rendered).toContain(`50% of the last ${String(DEFAULT_CHURN_WINDOW_COMMITS)}`)
    // A custom git group re-renders the Step 4 sentence; no default leaks.
    const custom = renderPromptTunables(DEFAULT_DREAM_PROMPT, configFixture({
      git: { enabled: true, churnThresholdPercent: 30, churnWindowCommits: 4 },
    }))
    expect(custom).toContain('30% of the last 4')
    expect(custom).not.toContain('50%')
    expect([...custom.matchAll(/\{\{[^{}]*\}\}/g)].map((match) => match[0])).toEqual([])
  })
})

describe('run: single flight and the launch sequence', () => {
  it('arms the guard synchronously: the second concurrent run throws immediately', async () => {
    // Order-independent gate: whenIdle resolves immediately once opened,
    // otherwise its resolver waits, wherever the run is in its awaits.
    let opened = false
    const resolvers: Array<() => void> = []
    const recorder = fakeGateway({
      whenIdle: () => (opened ? Promise.resolve() : new Promise<void>((resolve) => { resolvers.push(resolve) })),
    })
    const settle = (): void => {
      opened = true
      resolvers.splice(0).forEach((resolve) => {
        resolve()
      })
    }
    const orchestrator = new DreamOrchestrator(deps({ gateway: recorder.gateway }))
    const first = orchestrator.startRun()
    expect(orchestrator.busy).toBe(true)
    expect(() => orchestrator.startRun()).toThrow(DreamBusyError)
    settle()
    await first.done
    expect(orchestrator.busy).toBe(false)
    const second = orchestrator.startRun()
    await second.done
    expect(recorder.created).toHaveLength(2)
  })

  it('launches session dream-<uuid>, followups the prompt plus plan, disposes, and stamps after scoring', async () => {
    const fs = stampedFs({
      [hostPath(`${DB}/state/relevancy.json`)]: JSON.stringify({ [hostPath(`${SHARED}/going-stale.md`)]: 0.05 }),
    })
    const inventories = [inventory(SHARED, 'shared', [
      note(SHARED, 'touched', { meta: { read_count: 2, last_read_at: '2026-11-01' } }),
      note(SHARED, 'going-stale', { meta: { type: 'domain', read_count: 1, last_read_at: '2026-02-01' } }),
      note(SHARED, 'untouched', { meta: { type: 'domain' } }),
    ])]
    const recorder = fakeGateway()
    const logs: string[] = []
    const orchestrator = new DreamOrchestrator(deps({ fs, inventories, gateway: recorder.gateway, logs }))
    const handle = orchestrator.startRun()
    const summary = await handle.done
    expect(summary.ok).toBe(true)

    expect(handle.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-/i)
    expect(recorder.created).toEqual([createdEntry({ sessionId: `dream-${handle.id}`, provider: 'acme', model: 'm-1', cwd: DB })])
    expect(recorder.calls).toEqual(['create', 'followup', 'whenIdle', 'dispose'])
    // Full launch-message identity pin (TASK-003). The host forwards this
    // followup verbatim into the session's durable user/message event, and
    // the cold-load validator throws "lacks an identified message" for a
    // user/message missing a non-empty id or role, failing the WHOLE stored
    // session. Every member the validator checks is pinned by exact value,
    // so dropping identity from the writer (dream.ts) fails here.
    const message = recorder.followups[0] as DreamLaunchUserMessage
    expect(message.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
    expect(message.role).toBe('user')
    expect(message.content).toHaveLength(1)
    expect(message.content[0]?.type).toBe('text')
    expect(message.content[0]?.text).toContain('# Work plan for Step 1 of this run')
    expect(message.content[0]?.text).toContain('dreaming protocol')
    // Source is the plugin notice form (decision 2); the summary is the
    // notice label, non-empty and within the harness 120-character bound.
    expect(message.source.kind).toBe('plugin:obsidian-mem')
    expect(message.source.form).toBe('notice')
    expect(message.source.summary.length).toBeGreaterThan(0)
    expect(message.source.summary.length).toBeLessThanOrEqual(120)

    // Relevancy: touched bumped to 1.0 (read after the previous stamp),
    // going-stale decayed 0.05 -> 0 (flagged for archive review), untouched
    // never accessed and untracked so it stays out of the sidecar.
    const relevancy = JSON.parse(fs.files.get(hostPath(`${DB}/state/relevancy.json`)) ?? '{}') as Record<string, number>
    expect(relevancy).toEqual({
      [hostPath(`${SHARED}/touched.md`)]: 1,
      [hostPath(`${SHARED}/going-stale.md`)]: 0,
    })
    expect(summary.bumped).toBe(1)
    expect(summary.degraded).toBe(1)
    expect(summary.notes).toBe(3)
    expect(summary.archiveCandidates).toEqual([hostPath(`${SHARED}/going-stale.md`)])

    // Order load-bearing: scoring read the PREVIOUS stamp; only then did
    // the stamp move to now.
    const state = JSON.parse(fs.files.get(hostPath(`${DB}/state/state.json`)) ?? '{}') as { lastDreamAt: number }
    expect(state.lastDreamAt).toBeGreaterThan(Date.parse(LAST_DREAM_ISO))
    expect(logs.some((entry) => entry.includes('done'))).toBe(true)
  })

  it('launches with the host default model when override and config are unset (config empty string is unset)', async () => {
    const recorder = fakeGateway()
    const config = configFixture({ dreaming: { schedules: [], model: '', nearDuplicateThreshold: 0.92 } })
    await new DreamOrchestrator(deps({ gateway: recorder.gateway, config })).startRun().done
    expect(recorder.created[0]).toEqual(createdEntry({ sessionId: expect.stringMatching(/^dream-/), provider: 'acme', model: 'm-1', cwd: DB }))
  })

  it('passes meta.cwd as the configured dbPath so the session lands in a GUI-addressable bucket', async () => {
    // A non-default dbPath pins the value to config.milvus.dbPath rather
    // than a constant: the session boundary keys the persisted transcript
    // bucket off meta.cwd, and its absence is why dream transcripts 404 in
    // the GUI (PLAN-dream-meta-cwd TASK-001).
    const recorder = fakeGateway()
    const config = configFixture({ milvus: { mode: 'spawn', address: '', dbPath: hostPath('/srv/other-mem-db'), readinessTimeoutMs: 1, uvxPath: '' } })
    await new DreamOrchestrator(deps({ gateway: recorder.gateway, config })).startRun().done
    expect(recorder.created).toHaveLength(1)
    expect(recorder.created[0]?.meta).toEqual({ cwd: hostPath('/srv/other-mem-db') })
  })

  it('resolves the model by precedence: per-run override over config, config over host', async () => {
    const config = configFixture({ dreaming: { schedules: [], model: 'cfg/model', nearDuplicateThreshold: 0.92 } })
    const overridden = fakeGateway()
    await new DreamOrchestrator(deps({ gateway: overridden.gateway, config })).startRun({ model: 'some/model-x' }).done
    // The override replaces only the model id; provider routing is host-only.
    expect(overridden.created[0]).toEqual(createdEntry({ sessionId: expect.stringMatching(/^dream-/), provider: 'acme', model: 'some/model-x', cwd: DB }))
    const configured = fakeGateway()
    await new DreamOrchestrator(deps({ gateway: configured.gateway, config })).startRun().done
    expect(configured.created[0]).toEqual(createdEntry({ sessionId: expect.stringMatching(/^dream-/), provider: 'acme', model: 'cfg/model', cwd: DB }))
  })

  it('rejects the run as blocked when no provider/model pair resolves', () => {
    const recorder = fakeGateway()
    // No host route, config dreaming.model stays '', no per-run override.
    const orchestrator = new DreamOrchestrator(deps({
      gateway: recorder.gateway,
      defaultAgentOptions: () => undefined,
    }))
    expect(orchestrator.blockedReason()).toContain('no provider/model can be resolved')
    expect(() => orchestrator.startRun()).toThrow(DreamBlockedError)
    expect(orchestrator.busy).toBe(false)
    expect(recorder.created).toEqual([])
  })

  it('disposes even when whenIdle rejects, and the guard reopens with a failed summary', async () => {
    const fs = new MemFs()
    const recorder = fakeGateway({ whenIdle: () => Promise.reject(new Error('agent died')) })
    const orchestrator = new DreamOrchestrator(deps({ fs, gateway: recorder.gateway }))
    const handle = orchestrator.startRun()
    await expect(handle.done).rejects.toThrow('agent died')
    expect(recorder.calls).toEqual(['create', 'followup', 'whenIdle', 'dispose'])
    expect(orchestrator.busy).toBe(false)
    expect(orchestrator.lastSummary?.ok).toBe(false)
    expect(orchestrator.lastSummary?.error).toContain('agent died')
    // Failed run: no stamp, but the prompt seed (from plan) stands.
    expect(fs.files.has(hostPath(`${DB}/state/state.json`))).toBe(false)
    expect(fs.files.has(hostPath(`${DB}/dream-prompt.md`))).toBe(true)
  })

  it('rejects the run as blocked when no agents service is mounted', () => {
    const orchestrator = new DreamOrchestrator(deps({ gateway: null }))
    expect(orchestrator.blockedReason()).toContain('no agents service')
    expect(() => orchestrator.startRun()).toThrow(DreamBlockedError)
    expect(orchestrator.busy).toBe(false)
  })

  it('seeds the DREAMS.md diary once under the first shared vault metadata dir, creating parents', async () => {
    const fs = new MemFs()
    const inventories = [
      inventory(READ_ONLY, 'read-only', []),
      inventory(SHARED, 'shared', []),
    ]
    await new DreamOrchestrator(deps({ fs, inventories, gateway: fakeGateway().gateway })).startRun().done
    // New layout: the diary lives at <vault>/.obsidian-mem/metadata/DREAMS.md
    // and the sidecar dir is created on demand (un-migrated vaults lack it).
    expect(fs.mutations).toContain(`mkdirp ${hostPath(`${SHARED}/.obsidian-mem/metadata`)}`)
    const diary = fs.files.get(hostPath(`${SHARED}/.obsidian-mem/metadata/DREAMS.md`))
    expect(diary).toContain('Dream (run')
    // Never a vault-root diary.
    expect(fs.files.has(hostPath(`${SHARED}/DREAMS.md`))).toBe(false)
    // A second run must not touch the diary (agent-written or seeded).
    const before = fs.mutations.length
    await new DreamOrchestrator(deps({ fs, inventories, gateway: fakeGateway().gateway })).startRun().done
    expect(fs.mutations.slice(before).filter((entry) => entry.includes('DREAMS.md'))).toEqual([])
  })
})

// PLAN-dream-isolation TASK-002: the launch hands create() a creation-time
// setup that registers the empty complete system-prompt section in the
// dream agent's scope and suppresses optional runtime context, so the
// session's whole context is the launch text. The option is additive: a
// gateway that ignores it launches exactly as before.
describe('run: dream prompt isolation setup', () => {
  it('hands create() a setup function and runs unchanged when the gateway never calls it', async () => {
    const recorder = fakeGateway()
    const summary = await new DreamOrchestrator(deps({ gateway: recorder.gateway })).startRun().done
    expect(summary.ok).toBe(true)
    expect(recorder.calls).toEqual(['create', 'followup', 'whenIdle', 'dispose'])
    expect(typeof recorder.created[0]?.setup).toBe('function')
  })

  it('registers the empty complete section and suppresses runtime context on the agent scope', async () => {
    const recorder = fakeGateway()
    await new DreamOrchestrator(deps({ gateway: recorder.gateway })).startRun().done
    const setup = recorder.created[0]?.setup as (agentCtx: DreamAgentPromptScope) => void
    const sections: unknown[] = []
    const suppressions: string[] = []
    setup({
      systemPrompt: {
        section: (options) => {
          sections.push(options)
          return undefined
        },
        suppressRuntimeContext: () => {
          suppressions.push('suppressed')
          return undefined
        },
      },
    })
    expect(sections).toEqual([{
      name: 'obsidian-mem:dream-prompt-complete',
      order: 0,
      interpolate: false,
      complete: true,
      text: '',
    }])
    expect(suppressions).toEqual(['suppressed'])
  })

  it('skips the suppressor when the seam lacks it and a missing seam never throws', () => {
    const setup = dreamPromptIsolationSetup()
    // Section seam present, suppressor absent: section still registers.
    const sections: unknown[] = []
    setup({
      systemPrompt: {
        section: (options) => {
          sections.push(options)
          return undefined
        },
      },
    })
    expect(sections).toHaveLength(1)
    // Absent or hollow seams: nothing registers, nothing throws.
    expect(() => setup({})).not.toThrow()
    expect(() => setup({ systemPrompt: {} } as never)).not.toThrow()
    expect(() => setup({ systemPrompt: { section: undefined as never } })).not.toThrow()
  })
})

// ---------------------------------------------------------------------------
// Delegation-preset fakes (PLAN-dream-delegation TASK-005). The presets
// recorder mirrors the DreamAgentPresetsGateway seam: register records the
// definition and resolves an async disposer; register and mount fail on
// demand; mount can gate on an external promise so a spec can prove the
// captured setup awaits it. A shared order array names the lifecycle order
// (register, then the isolation section, then mount).

interface PresetsRecorder {
  gateway: DreamAgentPresetsGateway
  /** The definitions register received, in call order. */
  registered: DreamAgentPresetDefinition[]
  /** The (agentCtx, id) pairs mount received, in call order. */
  mounted: Array<{ agentCtx: DreamAgentPromptScope; id: string }>
  gatewayCalls: string[]
}

function fakePresets(options: {
  /** When set, register throws it synchronously (not through a rejection). */
  registerThrows?: Error
  /** When set, register answers with this rejection. */
  registerRejects?: Error
  /** When set, mount rejects with it. */
  mountRejects?: Error
  /** When set, mount awaits it before settling (the setup-await probe). */
  mountGate?: Promise<unknown>
  /** Shared order log; 'register' and 'mount' push into it when present. */
  order?: string[]
} = {}): PresetsRecorder {
  const recorder: PresetsRecorder = {
    gateway: null as never,
    registered: [],
    mounted: [],
    gatewayCalls: [],
  }
  recorder.gateway = {
    register(definition: DreamAgentPresetDefinition): Promise<() => unknown> {
      recorder.registered.push(definition)
      recorder.gatewayCalls.push('register')
      options.order?.push('register')
      if (options.registerThrows !== undefined) {
        throw options.registerThrows
      }
      if (options.registerRejects !== undefined) {
        return Promise.reject(options.registerRejects)
      }
      return Promise.resolve(async () => undefined)
    },
    async mount(agentCtx: DreamAgentPromptScope, id: string): Promise<unknown> {
      recorder.mounted.push({ agentCtx, id })
      recorder.gatewayCalls.push('mount')
      options.order?.push('mount')
      if (options.mountGate !== undefined) {
        await options.mountGate
      }
      if (options.mountRejects !== undefined) {
        throw options.mountRejects
      }
      return undefined
    },
  }
  return recorder
}

// FakeAgentScope builds the agent-context double the captured setup runs
// against: it records the isolation section and suppressions and pushes
// into the shared order, mirroring the isolation block's inline doubles.
function fakeAgentScope(order?: string[]): {
  scope: DreamAgentPromptScope
  sections: unknown[]
  suppressions: string[]
} {
  const sections: unknown[] = []
  const suppressions: string[] = []
  const scope: DreamAgentPromptScope = {
    systemPrompt: {
      section: (sectionOptions) => {
        order?.push('section')
        sections.push(sectionOptions)
        return undefined
      },
      suppressRuntimeContext: () => {
        order?.push('suppress')
        suppressions.push('suppressed')
        return undefined
      },
    },
  }
  return { scope, sections, suppressions }
}

// PLAN-dream-delegation TASK-005: the composed delegation-preset launch
// (TASK-003's memoized register + TASK-004's setup mount), driven through
// startRun().done with the captured create() setup invoked per test, the
// isolation block's established idiom. The absent-seam paths are SILENT
// (TASK-003 finding 1 adjudication: a per-run line on hosts without the
// registry is noise); failed register and failed mount each log exactly
// one describeError reason and still launch the run (Q3: delegation is an
// upgrade, never a launch precondition).
describe('run: delegation preset launch', () => {
  it('launches preset-free and silent when deps carry no agentPresetsGateway', async () => {
    const recorder = fakeGateway()
    const logs: string[] = []
    const summary = await new DreamOrchestrator(deps({ gateway: recorder.gateway, logs })).startRun().done
    expect(summary.ok).toBe(true)
    expect(recorder.created).toHaveLength(1)
    const setup = recorder.created[0]?.setup as (agentCtx: DreamAgentPromptScope) => Promise<unknown>
    const { scope, sections, suppressions } = fakeAgentScope()
    await setup(scope)
    // Isolation runs unchanged; with no gateway the composed setup returns
    // after that half, so no mount is possible.
    expect(sections).toHaveLength(1)
    expect(suppressions).toEqual(['suppressed'])
    // The silence pin: the ok-path done line is the whole log; no line
    // names the preset.
    expect(logs).toEqual([expect.stringContaining('done')])
  })

  it('launches preset-free and silent when the seam answers undefined, and the memo stops re-consulting it', async () => {
    const recorder = fakeGateway()
    const logs: string[] = []
    let consults = 0
    // The seam thunk exists (service.ts wires the cast) but the host service
    // is unmounted, so every answer is undefined.
    const orchestrator = new DreamOrchestrator(deps({
      gateway: recorder.gateway,
      logs,
      agentPresetsGateway: () => {
        consults += 1
        return undefined
      },
    }))
    await orchestrator.startRun().done
    await orchestrator.startRun().done
    expect(recorder.created).toHaveLength(2)
    // Parked 'unavailable': the second run answers the memo without touching
    // the seam, so register is never called across any number of launches.
    expect(consults).toBe(1)
    const setup = recorder.created[0]?.setup as (agentCtx: DreamAgentPromptScope) => Promise<unknown>
    const { scope, sections } = fakeAgentScope()
    await setup(scope)
    expect(sections).toHaveLength(1)
    // The silence pin across both runs: two done lines, nothing preset.
    expect(logs).toEqual([expect.stringContaining('done'), expect.stringContaining('done')])
  })

  it('registers the dreaming preset once across two runs, the received definition pinned verbatim', async () => {
    const recorder = fakeGateway()
    const presets = fakePresets()
    const logs: string[] = []
    const orchestrator = new DreamOrchestrator(deps({
      gateway: recorder.gateway,
      logs,
      agentPresetsGateway: () => presets.gateway,
    }))
    await orchestrator.startRun().done
    await orchestrator.startRun().done
    expect(recorder.created).toHaveLength(2)
    // Memoized: exactly one register attempt per orchestrator instance.
    expect(presets.gatewayCalls).toEqual(['register'])
    expect(logs.filter((entry) => entry.includes('delegation'))).toEqual([])
    // The second-voice verbatim pin of what register received: the id, the
    // display fields, and the three delegation rows with their package-name
    // strings and spawn config. Exact structural equality is also what
    // rules out modelSelectionSettings and any other unrequested member.
    expect(presets.registered).toEqual([{
      id: 'obsidian-mem-dream',
      name: 'Obsidian Mem: dreaming',
      description: 'Delegation-only preset for Obsidian Mem dreaming agents: the subagent, send_message, interrupt_agent, and list_agents tools, and nothing else.',
      order: 100,
      plugins: [
        { id: 'tool-subagent-control', name: '@deepseek-ai/dsh-tool-subagent-control' },
        { id: 'tool-subagent-list-agents', name: '@deepseek-ai/dsh-tool-subagent-control/list-agents' },
        { id: 'tool-subagent', name: '@deepseek-ai/dsh-tool-subagent', config: { provider: 'spawn', toolName: 'subagent' } },
      ],
    }])
  })

  it('mounts through the launch setup after isolation with (agentCtx, preset id), and awaits it', async () => {
    const recorder = fakeGateway()
    const order: string[] = []
    let releaseGate: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve
    })
    const presets = fakePresets({ order, mountGate: gate })
    const orchestrator = new DreamOrchestrator(deps({
      gateway: recorder.gateway,
      agentPresetsGateway: () => presets.gateway,
    }))
    await orchestrator.startRun().done
    // Registration landed at launch, before any setup call.
    expect(order).toEqual(['register'])
    const setup = recorder.created[0]?.setup as (agentCtx: DreamAgentPromptScope) => Promise<unknown>
    const { scope, sections } = fakeAgentScope(order)
    const settled: string[] = []
    const setupPromise = setup(scope).then(() => {
      settled.push('setup')
    })
    // The captured call parks on the gated mount: it never settles before
    // the gate opens, so setup genuinely awaits the mount, and the
    // isolation section composed first.
    await Promise.resolve()
    expect(settled).toEqual([])
    expect(order).toEqual(['register', 'section', 'suppress', 'mount'])
    releaseGate()
    await setupPromise
    expect(settled).toEqual(['setup'])
    expect(sections).toHaveLength(1)
    // Exact mount arguments: the same agent-context object, plus the
    // imported preset id constant.
    expect(presets.mounted).toHaveLength(1)
    expect(presets.mounted[0]?.id).toBe(DREAM_AGENT_PRESET_ID)
    expect(presets.mounted[0]?.agentCtx).toBe(scope)
  })

  it('binds the mount through the same gateway record that accepted the registration', async () => {
    const recorder = fakeGateway()
    const accepted = fakePresets()
    const substitute = fakePresets()
    let seamAnswer = accepted.gateway
    const orchestrator = new DreamOrchestrator(deps({
      gateway: recorder.gateway,
      agentPresetsGateway: () => seamAnswer,
    }))
    await orchestrator.startRun().done
    // A later seam answer naming a different registry record must not
    // redirect anything: the memo holds the gateway that accepted the
    // registration.
    seamAnswer = substitute.gateway
    await orchestrator.startRun().done
    expect(accepted.registered).toHaveLength(1)
    expect(substitute.registered).toEqual([])
    for (const entry of recorder.created) {
      const setup = entry.setup as (agentCtx: DreamAgentPromptScope) => Promise<unknown>
      await setup(fakeAgentScope().scope)
    }
    // Both runs' setups mount through the accepted registry only.
    expect(accepted.mounted).toHaveLength(2)
    expect(substitute.mounted).toEqual([])
  })

  it('launches preset-free with one logged reason when register rejects, and the second run does not retry', async () => {
    const recorder = fakeGateway()
    const presets = fakePresets({ registerRejects: new Error('preset registry offline') })
    const logs: string[] = []
    const orchestrator = new DreamOrchestrator(deps({
      gateway: recorder.gateway,
      logs,
      agentPresetsGateway: () => presets.gateway,
    }))
    const first = await orchestrator.startRun().done
    const second = await orchestrator.startRun().done
    expect(first.ok).toBe(true)
    expect(second.ok).toBe(true)
    expect(recorder.created).toHaveLength(2)
    // Memoized 'unavailable': one register attempt total; mount never
    // attempted on any run.
    expect(presets.gatewayCalls).toEqual(['register'])
    expect(presets.mounted).toEqual([])
    // Exactly one preset line for both runs, naming the reason verbatim.
    expect(logs.filter((entry) => entry.includes('delegation'))).toEqual([
      'dream delegation preset registration failed: preset registry offline',
    ])
    // The launch setup stays isolation-only.
    const setup = recorder.created[0]?.setup as (agentCtx: DreamAgentPromptScope) => Promise<unknown>
    const { scope, sections } = fakeAgentScope()
    await setup(scope)
    expect(sections).toHaveLength(1)
  })

  it('treats a synchronously throwing register like a rejection: one reason line, preset-free launch', async () => {
    const recorder = fakeGateway()
    const presets = fakePresets({ registerThrows: new Error('registry exploded') })
    const logs: string[] = []
    const summary = await new DreamOrchestrator(deps({
      gateway: recorder.gateway,
      logs,
      agentPresetsGateway: () => presets.gateway,
    })).startRun().done
    expect(summary.ok).toBe(true)
    expect(recorder.created).toHaveLength(1)
    expect(presets.gatewayCalls).toEqual(['register'])
    expect(presets.mounted).toEqual([])
    expect(logs.filter((entry) => entry.includes('delegation'))).toEqual([
      'dream delegation preset registration failed: registry exploded',
    ])
  })

  it('logs one reason for a mount rejecting inside setup and never reaches the run summary', async () => {
    const recorder = fakeGateway()
    const presets = fakePresets({ mountRejects: new Error('mount refused') })
    const logs: string[] = []
    const orchestrator = new DreamOrchestrator(deps({
      gateway: recorder.gateway,
      logs,
      agentPresetsGateway: () => presets.gateway,
    }))
    const handle = orchestrator.startRun()
    const summary = await handle.done
    // The host runs the captured setup inside create; the rejecting mount
    // must not reject the setup call.
    const setup = recorder.created[0]?.setup as (agentCtx: DreamAgentPromptScope) => Promise<unknown>
    const { scope, sections } = fakeAgentScope()
    await expect(setup(scope)).resolves.toBeUndefined()
    expect(sections).toHaveLength(1)
    expect(presets.mounted).toHaveLength(1)
    // The run outcome is untouched: ok, no error, no failure log line.
    expect(summary.ok).toBe(true)
    expect(summary.error).toBeNull()
    expect(orchestrator.lastSummary?.ok).toBe(true)
    expect(orchestrator.lastSummary?.error).toBeNull()
    expect(logs.filter((entry) => entry.includes('delegation'))).toEqual([
      'dream delegation preset mount failed: mount refused',
    ])
    expect(logs.filter((entry) => entry.includes(`dream ${handle.id} failed`))).toEqual([])
    expect(logs).toHaveLength(2)
  })
})

// PLAN-budget-rebaseline TASK-002: the ok-path dep is how a successful
// compaction rebaselines the service-side global recall budget. Exactly
// once on success, never on any failure, busy, or plan path.
describe('run: onRunSucceeded ok-path dep', () => {
  it('fires exactly once, after the lastDreamAt stamp, on a successful run', async () => {
    const fs = stampedFs()
    const observedStamps: Array<number | null> = []
    const orchestrator = new DreamOrchestrator(deps({
      fs,
      gateway: fakeGateway().gateway,
      onRunSucceeded: () => {
        // Observe the stamp from inside the dep: only the ok-path write
        // moves it past the seeded LAST_DREAM_ISO value.
        const state = JSON.parse(fs.files.get(hostPath(`${DB}/state/state.json`)) ?? 'null') as { lastDreamAt?: number } | null
        observedStamps.push(state?.lastDreamAt ?? null)
      },
    }))
    const summary = await orchestrator.startRun().done
    expect(summary.ok).toBe(true)
    expect(observedStamps).toHaveLength(1)
    expect(observedStamps[0]).not.toBeNull()
    expect(observedStamps[0] as number).toBeGreaterThan(Date.parse(LAST_DREAM_ISO))
  })

  it('never fires when a failed turn aborts the run', async () => {
    let calls = 0
    const orchestrator = new DreamOrchestrator(deps({
      gateway: fakeGateway({ sessionEvents: [failedTurnError('dead agent')] }).gateway,
      onRunSucceeded: () => { calls += 1 },
    }))
    await expect(orchestrator.startRun().done).rejects.toThrow('dream agent turn failed: dead agent')
    expect(calls).toBe(0)
  })

  it('never fires when whenIdle rejects', async () => {
    let calls = 0
    const orchestrator = new DreamOrchestrator(deps({
      gateway: fakeGateway({ whenIdle: () => Promise.reject(new Error('agent died')) }).gateway,
      onRunSucceeded: () => { calls += 1 },
    }))
    await expect(orchestrator.startRun().done).rejects.toThrow('agent died')
    expect(calls).toBe(0)
  })

  it('never fires for a run refused as busy, and fires for the guarded run itself', async () => {
    let opened = false
    const resolvers: Array<() => void> = []
    const recorder = fakeGateway({
      whenIdle: () => (opened ? Promise.resolve() : new Promise<void>((resolve) => { resolvers.push(resolve) })),
    })
    let calls = 0
    const orchestrator = new DreamOrchestrator(deps({
      gateway: recorder.gateway,
      onRunSucceeded: () => { calls += 1 },
    }))
    const first = orchestrator.startRun()
    expect(() => orchestrator.startRun()).toThrow(DreamBusyError)
    expect(calls).toBe(0)
    opened = true
    resolvers.splice(0).forEach((resolve) => {
      resolve()
    })
    await first.done
    expect(calls).toBe(1)
  })

  it('never fires for a blocked startRun or a plan', async () => {
    let calls = 0
    const blocked = new DreamOrchestrator(deps({
      gateway: null,
      onRunSucceeded: () => { calls += 1 },
    }))
    expect(() => blocked.startRun()).toThrow(DreamBlockedError)
    await blocked.plan()
    expect(calls).toBe(0)
    await new DreamOrchestrator(deps({
      gateway: fakeGateway().gateway,
      onRunSucceeded: () => { calls += 1 },
    })).plan()
    expect(calls).toBe(0)
  })
})

// PLAN-git-versioning TASK-006: the ok path closes with ONE memory git
// commit pass after the stamp and before the rebaseline dep. Committed
// hashes fold into the summary; a clean pass adds nothing; a throwing
// git seam logs and never flips ok; plan and failed runs never reach it.
describe('run: memory git commit seam', () => {
  it('calls commitMemory exactly once, after the lastDreamAt stamp and before onRunSucceeded, with the pinned message', async () => {
    const fs = stampedFs()
    const order: string[] = []
    const messages: string[] = []
    const stampsSeen: Array<number | null> = []
    const orchestrator = new DreamOrchestrator(deps({
      fs,
      gateway: fakeGateway().gateway,
      commitMemory: async (message) => {
        order.push('commit')
        messages.push(message)
        // Observe the stamp from inside the dep: only the ok-path write
        // moves it past the seeded LAST_DREAM_ISO value.
        const state = JSON.parse(fs.files.get(hostPath(`${DB}/state/state.json`)) ?? 'null') as { lastDreamAt?: number } | null
        stampsSeen.push(state?.lastDreamAt ?? null)
        return [{ vault: SHARED, hash: 'a'.repeat(40) }]
      },
      onRunSucceeded: () => {
        order.push('succeeded')
      },
    }))
    const summary = await orchestrator.startRun().done
    expect(summary.ok).toBe(true)
    expect(order).toEqual(['commit', 'succeeded'])
    expect(messages).toEqual([
      expect.stringMatching(/^obsidian-mem: dream \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/),
    ])
    expect(stampsSeen).toHaveLength(1)
    expect(stampsSeen[0] as number).toBeGreaterThan(Date.parse(LAST_DREAM_ISO))
  })

  it('folds committed hashes into the summary and reads clean trees as clean', async () => {
    const orchestrator = new DreamOrchestrator(deps({
      gateway: fakeGateway().gateway,
      commitMemory: async () => [
        { vault: SHARED, hash: `${'b'.repeat(40)}` },
        { vault: READ_ONLY, hash: null },
      ],
    }))
    const summary = await orchestrator.startRun().done
    expect(summary.summary).toBe(
      `dreamed 0 notes: 0 bumped, 0 degraded, 0 flagged for archive review; git: ${SHARED}=${'b'.repeat(7)}, ${READ_ONLY}=clean`,
    )
  })

  it('leaves the summary untouched when nothing committed', async () => {
    const orchestrator = new DreamOrchestrator(deps({
      gateway: fakeGateway().gateway,
      commitMemory: async () => [{ vault: SHARED, hash: null }],
    }))
    const summary = await orchestrator.startRun().done
    expect(summary.ok).toBe(true)
    expect(summary.summary).toBe('dreamed 0 notes: 0 bumped, 0 degraded, 0 flagged for archive review')
  })

  it('logs a throwing commitMemory and keeps ok true with no git clause', async () => {
    const logs: string[] = []
    const orchestrator = new DreamOrchestrator(deps({
      gateway: fakeGateway().gateway,
      logs,
      commitMemory: async () => {
        throw new Error('git exploded')
      },
    }))
    const summary = await orchestrator.startRun().done
    expect(summary.ok).toBe(true)
    expect(summary.summary).not.toContain('git:')
    expect(logs.some((entry) => entry.includes('memory git commit failed') && entry.includes('git exploded'))).toBe(true)
    expect(orchestrator.busy).toBe(false)
  })

  it('never commits for a plan, a refused start, or a failed run', async () => {
    let calls = 0
    const orchestrator = new DreamOrchestrator(deps({
      gateway: fakeGateway({ whenIdle: () => Promise.reject(new Error('agent died')) }).gateway,
      commitMemory: async () => {
        calls += 1
        return []
      },
    }))
    await orchestrator.plan()
    expect(calls).toBe(0)
    await expect(orchestrator.startRun().done).rejects.toThrow('agent died')
    expect(calls).toBe(0)
  })
})

// Pre-Sync moved into the plugin (PLAN-findings-ledger TASK-013): drive()
// awaits the syncMemory fetch seam exactly once before agents.create and
// the launch text names what the plugin fetched; a pass that reports
// failures, or a dep that throws outright, still launches. The prompt's
// Step 0 carries no shell for the agent.
describe('run: launch text carries the Pre-Sync fetch outcomes', () => {
  const launchText = (followup: unknown): string =>
    (followup as { content: Array<{ type: string; text: string }> }).content[0]?.text ?? ''

  it('awaits syncMemory exactly once before agents.create and appends the roots block', async () => {
    const recorder = fakeGateway()
    let syncCalls = 0
    const orchestrator = new DreamOrchestrator(deps({
      gateway: recorder.gateway,
      syncMemory: async () => {
        // Observed at call time: the launch order is plan, fetch, create.
        expect(recorder.calls).toEqual([])
        syncCalls += 1
        return [{ vault: hostPath('/vault/one'), fetched: true }, { vault: hostPath('/vault/two'), fetched: true }]
      },
    }))
    const summary = await orchestrator.startRun().done
    expect(summary.ok).toBe(true)
    expect(syncCalls).toBe(1)
    const text = launchText(recorder.followups[0])
    expect(text).toContain('# Work plan for Step 1 of this run')
    expect(text.endsWith(`Memory git roots fetched by the plugin before this launch: ${hostPath('/vault/one')}, ${hostPath('/vault/two')}\n`)).toBe(true)
  })

  it('marks a vault whose fetch did not complete and still launches honestly', async () => {
    const recorder = fakeGateway()
    const orchestrator = new DreamOrchestrator(deps({
      gateway: recorder.gateway,
      syncMemory: async () => [
        { vault: hostPath('/vault/one'), fetched: true },
        { vault: hostPath('/vault/two'), fetched: false },
      ],
    }))
    const summary = await orchestrator.startRun().done
    expect(summary.ok).toBe(true)
    expect(launchText(recorder.followups[0]).endsWith(
      `Memory git roots fetched by the plugin before this launch: ${hostPath('/vault/one')}, ${hostPath('/vault/two')} (fetch did not complete)\n`,
    )).toBe(true)
  })

  it('launches and logs when the syncMemory dep itself throws (the belt)', async () => {
    const recorder = fakeGateway()
    const logs: string[] = []
    const orchestrator = new DreamOrchestrator(deps({
      gateway: recorder.gateway,
      logs,
      syncMemory: async () => {
        throw new Error('lanes exploded')
      },
    }))
    const summary = await orchestrator.startRun().done
    expect(summary.ok).toBe(true)
    expect(logs.some((entry) => entry.includes('memory git fetch pass failed') && entry.includes('lanes exploded'))).toBe(true)
    expect(launchText(recorder.followups[0])).not.toContain('Memory git roots')
  })

  it('omits the roots block entirely when syncMemory answers empty (git off)', async () => {
    const recorder = fakeGateway()
    await new DreamOrchestrator(deps({ gateway: recorder.gateway })).startRun().done
    const text = launchText(recorder.followups[0])
    expect(text).not.toContain('Memory git roots')
    expect(text.endsWith('verify each candidate with memory_read before acting.\n')).toBe(true)
  })
})

describe('run: failed-turn detection from the session log (TASK-003)', () => {
  // The exact failure that killed every dream session since 2026-11-08:
  // agent-loop contains the turn error, whenIdle still resolves, and only
  // the transcript shows the dead agent.
  it('rejects the run on a turn/end error record, stamping nothing and running no post-pass', async () => {
    const fs = stampedFs()
    const inventories = [inventory(SHARED, 'shared', [
      note(SHARED, 'touched', { meta: { read_count: 2, last_read_at: '2026-11-01' } }),
    ])]
    const message = 'prompt variable "{{model}}" has no value for this assembly (section "deployment:persona-prefix")'
    const recorder = fakeGateway({ sessionEvents: [failedTurnError(message)] })
    const orchestrator = new DreamOrchestrator(deps({ fs, inventories, gateway: recorder.gateway }))
    const handle = orchestrator.startRun()
    await expect(handle.done).rejects.toThrow(`dream agent turn failed: ${message}`)
    expect(orchestrator.lastSummary?.ok).toBe(false)
    expect(orchestrator.lastSummary?.error).toContain(message)
    expect(orchestrator.busy).toBe(false)
    // The scan ran before dispose, and dispose still ran.
    expect(recorder.calls).toEqual(['create', 'followup', 'whenIdle', 'dispose'])
    // Failed run: previous stamp untouched, no relevancy sidecar, no diary seed.
    expect(orchestrator.lastDreamAt()).toBe(Date.parse(LAST_DREAM_ISO))
    expect(fs.files.has(hostPath(`${DB}/state/relevancy.json`))).toBe(false)
    expect(fs.mutations.some((entry) => entry.includes('DREAMS.md'))).toBe(false)
  })

  it('falls back to "unknown error" when the error record carries no message', async () => {
    const recorder = fakeGateway({ sessionEvents: [turnEndRecord({ kind: 'error', error: {} })] })
    const orchestrator = new DreamOrchestrator(deps({ gateway: recorder.gateway }))
    await expect(orchestrator.startRun().done).rejects.toThrow('dream agent turn failed: unknown error')
    expect(orchestrator.lastSummary?.ok).toBe(false)
  })

  it('runs the post-pass and stamps on a clean transcript (turn/end reason kind "completed")', async () => {
    const fs = stampedFs()
    const inventories = [inventory(SHARED, 'shared', [
      note(SHARED, 'touched', { meta: { read_count: 2, last_read_at: '2026-11-01' } }),
    ])]
    const orchestrator = new DreamOrchestrator(deps({ fs, inventories, gateway: fakeGateway().gateway }))
    const summary = await orchestrator.startRun().done
    expect(summary.ok).toBe(true)
    expect(summary.bumped).toBe(1)
    const state = JSON.parse(fs.files.get(hostPath(`${DB}/state/state.json`)) ?? '{}') as { lastDreamAt: number }
    expect(state.lastDreamAt).toBeGreaterThan(Date.parse(LAST_DREAM_ISO))
    expect(fs.files.has(hostPath(`${DB}/state/relevancy.json`))).toBe(true)
  })

  it('completes with a warning naming the slice when session or ownEvents is absent', async () => {
    const noSession = fakeGateway({ session: null })
    const noLogs: string[] = []
    const noSessionRun = await new DreamOrchestrator(deps({ gateway: noSession.gateway, logs: noLogs })).startRun().done
    expect(noSessionRun.ok).toBe(true)
    expect(noLogs.some((entry) => entry.includes('failed-turn check skipped') && entry.includes('agent.session'))).toBe(true)

    // A session object that lacks ownEvents is the second runtime lie.
    const hollowSession = fakeGateway({ session: { ownEvents: undefined } as never })
    const hollowLogs: string[] = []
    const hollowRun = await new DreamOrchestrator(deps({ gateway: hollowSession.gateway, logs: hollowLogs })).startRun().done
    expect(hollowRun.ok).toBe(true)
    expect(hollowLogs.some((entry) => entry.includes('failed-turn check skipped') && entry.includes('agent.session.ownEvents'))).toBe(true)
  })
})

// PLAN-dream-log-ops TASK-004: the DREAMS.md diary operations on the
// orchestrator and their read-before-write guard. Q2: a missing log reads
// '' and still arms the guard. Append is unguarded and never refreshes
// the armed hash, so a log_edit right after a self-append is stale. Edit
// requires an armed read matching the bytes on disk; every throw and every
// successful write disarms.
describe('dream log: readDreamLog, appendDreamLog, editDreamLog', () => {
  it('log_read answers the exact text and the first existing shared vault path', () => {
    const fs = new MemFs({ files: { [DIARY]: DIARY_TEXT } })
    const inventories = [
      goneInventory(hostPath('/vault/gone'), 'shared'),
      inventory(READ_ONLY, 'read-only', []),
      inventory(SHARED, 'shared', []),
    ]
    const orchestrator = new DreamOrchestrator(deps({ fs, inventories }))
    expect(orchestrator.readDreamLog()).toEqual({ path: DIARY, contents: DIARY_TEXT })
    // A read stays pure: no parent dir created, nothing written.
    expect(fs.mutations).toEqual([])
  })

  it('log_read on a missing log answers empty contents and arms the guard, so the next log_edit creates the log (Q2)', () => {
    const fs = new MemFs()
    const orchestrator = new DreamOrchestrator(deps({ fs, inventories: [inventory(SHARED, 'shared', [])] }))
    expect(orchestrator.readDreamLog()).toEqual({ path: DIARY, contents: '' })
    const created = '## 2026-11-03 Dream\n'
    expect(orchestrator.editDreamLog(created)).toEqual({
      path: DIARY,
      message: `replaced the dream log at ${DIARY} with ${String(created.length)} characters`,
    })
    expect(fs.files.get(DIARY)).toBe(created)
    expect(fs.mutations).toContain(`mkdirp ${hostPath(`${SHARED}/.obsidian-mem/metadata`)}`)
  })

  it('log_append creates a missing log with its parent dir and never needs a preceding log_read', () => {
    const fs = new MemFs()
    const orchestrator = new DreamOrchestrator(deps({ fs, inventories: [inventory(SHARED, 'shared', [])] }))
    const section = '## 2026-11-03 Step 0: Pre-Sync\n'
    expect(orchestrator.appendDreamLog(section)).toEqual({
      path: DIARY,
      message: `appended ${String(section.length)} characters to the dream log at ${DIARY}`,
    })
    expect(fs.files.get(DIARY)).toBe(section)
    expect(fs.mutations).toContain(`mkdirp ${hostPath(`${SHARED}/.obsidian-mem/metadata`)}`)
  })

  it('log_append newline-separates the old text without touching it', () => {
    // Separator rules: add one when the existing text lacks a trailing
    // newline, never double one, and an empty log takes the text verbatim.
    const cases: Array<readonly [string, string]> = [
      ['old text', 'old text\nnew line'],
      ['old text\n', 'old text\nnew line'],
      ['', 'new line'],
    ]
    for (const [existing, expected] of cases) {
      const fs = new MemFs({ files: { [DIARY]: existing } })
      const orchestrator = new DreamOrchestrator(deps({ fs, inventories: [inventory(SHARED, 'shared', [])] }))
      orchestrator.appendDreamLog('new line')
      expect(fs.files.get(DIARY)).toBe(expected)
    }
  })

  it('log_append never refreshes the armed hash: a log_edit right after a self-append is stale', () => {
    const fs = new MemFs({ files: { [DIARY]: DIARY_TEXT } })
    const orchestrator = new DreamOrchestrator(deps({ fs, inventories: [inventory(SHARED, 'shared', [])] }))
    orchestrator.readDreamLog()
    orchestrator.appendDreamLog('appended section\n')
    // The append moved the bytes under the armed hash, even though the
    // orchestrator wrote them itself: the edit must re-read.
    const thrown = captureThrow(() => orchestrator.editDreamLog('whole rewrite'))
    expect(thrown).toBeInstanceOf(DreamLogStaleError)
    expect((thrown as Error).message).toBe(LOG_STALE)
    expect(fs.files.get(DIARY)).toBe(`${DIARY_TEXT}appended section\n`)
    // The stale throw disarmed: only a re-read rebases the edit.
    orchestrator.readDreamLog()
    expect(orchestrator.editDreamLog('whole rewrite').message).toBe(`replaced the dream log at ${DIARY} with ${String('whole rewrite'.length)} characters`)
    expect(fs.files.get(DIARY)).toBe('whole rewrite')
  })

  it('log_edit with no armed log_read throws DreamLogReadRequiredError and writes nothing', () => {
    const fs = new MemFs({ files: { [DIARY]: DIARY_TEXT } })
    const orchestrator = new DreamOrchestrator(deps({ fs, inventories: [inventory(SHARED, 'shared', [])] }))
    const thrown = captureThrow(() => orchestrator.editDreamLog('rewrite'))
    expect(thrown).toBeInstanceOf(DreamLogReadRequiredError)
    expect((thrown as Error).message).toBe(LOG_READ_REQUIRED)
    expect(fs.files.get(DIARY)).toBe(DIARY_TEXT)
    expect(fs.mutations).toEqual([])
  })

  it('log_read then log_edit writes the contents verbatim, whitespace kept, then disarms the guard', () => {
    const fs = new MemFs({ files: { [DIARY]: DIARY_TEXT } })
    const orchestrator = new DreamOrchestrator(deps({ fs, inventories: [inventory(SHARED, 'shared', [])] }))
    const replacement = '  # Dream Diary\n\n\t## merged section  \n\n\n  '
    orchestrator.readDreamLog()
    expect(orchestrator.editDreamLog(replacement)).toEqual({
      path: DIARY,
      message: `replaced the dream log at ${DIARY} with ${String(replacement.length)} characters`,
    })
    expect(fs.files.get(DIARY)).toBe(replacement)
    // A successful write disarms: a second edit needs a fresh read.
    expect(captureThrow(() => orchestrator.editDreamLog('again'))).toBeInstanceOf(DreamLogReadRequiredError)
    expect(fs.files.get(DIARY)).toBe(replacement)
  })

  it('log_edit after an outside change throws DreamLogStaleError, writes nothing, and disarms the guard', () => {
    const fs = new MemFs({ files: { [DIARY]: DIARY_TEXT } })
    const orchestrator = new DreamOrchestrator(deps({ fs, inventories: [inventory(SHARED, 'shared', [])] }))
    orchestrator.readDreamLog()
    fs.writeFile(DIARY, 'tampered by an outside writer')
    const thrown = captureThrow(() => orchestrator.editDreamLog('rewrite'))
    expect(thrown).toBeInstanceOf(DreamLogStaleError)
    expect((thrown as Error).message).toBe(LOG_STALE)
    expect(fs.files.get(DIARY)).toBe('tampered by an outside writer')
    // Disarmed, not just refused: the retry without a read is a missing
    // read, not another stale report.
    expect(captureThrow(() => orchestrator.editDreamLog('rewrite'))).toBeInstanceOf(DreamLogReadRequiredError)
  })

  it('the read guard is per-orchestrator-instance state', () => {
    const fs = new MemFs({ files: { [DIARY]: DIARY_TEXT } })
    const inventories = [inventory(SHARED, 'shared', [])]
    const reader = new DreamOrchestrator(deps({ fs, inventories }))
    const other = new DreamOrchestrator(deps({ fs, inventories }))
    reader.readDreamLog()
    // Another instance's read cannot arm this one's guard.
    expect(captureThrow(() => other.editDreamLog('rewrite'))).toBeInstanceOf(DreamLogReadRequiredError)
    other.readDreamLog()
    expect(other.editDreamLog('rewrite').message).toContain('replaced the dream log')
    expect(fs.files.get(DIARY)).toBe('rewrite')
  })

  it('with no shared vault every log operation throws a plain Error naming the missing shared vault and writes nothing', () => {
    // dreamLogPath stays unresolved for a registry with no shared vault
    // and for one whose only shared vault is gone from disk.
    for (const inventories of [[inventory(READ_ONLY, 'read-only', [])], [goneInventory(hostPath('/vault/gone'), 'shared')]]) {
      const fs = new MemFs()
      const orchestrator = new DreamOrchestrator(deps({ fs, inventories }))
      for (const operation of [
        () => orchestrator.readDreamLog(),
        () => orchestrator.appendDreamLog('append'),
        () => orchestrator.editDreamLog('edit'),
      ]) {
        const thrown = captureThrow(operation)
        expect(thrown).toBeInstanceOf(Error)
        expect((thrown as Error).name).toBe('Error')
        expect((thrown as Error).message).toBe(NO_SHARED_VAULT)
      }
      expect(fs.files.size).toBe(0)
      expect(fs.mutations).toEqual([])
    }
  })

  it('a log operation never arms the single-flight guard and never touches the agents gateway', () => {
    const fs = new MemFs({ files: { [DIARY]: DIARY_TEXT } })
    const recorder = fakeGateway()
    const orchestrator = new DreamOrchestrator(deps({ fs, inventories: [inventory(SHARED, 'shared', [])], gateway: recorder.gateway }))
    orchestrator.readDreamLog()
    expect(orchestrator.busy).toBe(false)
    orchestrator.appendDreamLog('## step\n')
    expect(orchestrator.busy).toBe(false)
    orchestrator.readDreamLog()
    expect(orchestrator.editDreamLog('# Dream Diary\n').message).toContain('replaced the dream log')
    expect(orchestrator.busy).toBe(false)
    expect(recorder.created).toEqual([])
    expect(recorder.calls).toEqual([])
  })
})

// PLAN-dream-log-ops TASK-002's routing, pinned at the seam: the total
// switch over request.operation means a log request reaches the engine's
// log methods (never startRun) on the ONE lazily built orchestrator, so
// the read guard survives across dream() calls while the busy seam stays
// false. The harness ctx.get answers undefined for every host service: an
// unmounted agents gateway is exactly what a blocked run would report, so
// a successful log routing here proves only `run` consults it.
describe('dream log: service.dream() routing', () => {
  it('routes log_read, log_edit, and log_append to the orchestrator and answers the discriminated results', async () => {
    const fs = new MemFs({ dirs: [SHARED], files: { [DIARY]: DIARY_TEXT } })
    const { service } = serviceHarness({ fs })
    expect(await service.dream({ operation: 'log_read' })).toEqual({ operation: 'log_read', path: DIARY, contents: DIARY_TEXT })
    // The armed read survived into the next dream() call: one lazy engine.
    expect(await service.dream({ operation: 'log_edit', contents: 'new diary\n' })).toEqual({
      operation: 'log_edit',
      path: DIARY,
      message: `replaced the dream log at ${DIARY} with ${String('new diary\n'.length)} characters`,
    })
    expect(await service.dream({ operation: 'log_append', contents: '## step 0\n' })).toEqual({
      operation: 'log_append',
      path: DIARY,
      message: `appended ${String('## step 0\n'.length)} characters to the dream log at ${DIARY}`,
    })
    expect(fs.files.get(DIARY)).toBe('new diary\n## step 0\n')
    expect(service.dreamRunBusy()).toBe(false)
  })

  it('routes a log_edit with no preceding log_read to the read guard and keeps the busy seam false', async () => {
    const fs = new MemFs({ dirs: [SHARED], files: { [DIARY]: DIARY_TEXT } })
    const { service } = serviceHarness({ fs })
    const thrown = await service.dream({ operation: 'log_edit', contents: 'rewrite' }).catch((error: unknown) => error)
    expect(thrown).toBeInstanceOf(DreamLogReadRequiredError)
    expect((thrown as Error).message).toBe(LOG_READ_REQUIRED)
    expect(fs.files.get(DIARY)).toBe(DIARY_TEXT)
    expect(service.dreamRunBusy()).toBe(false)
  })
})

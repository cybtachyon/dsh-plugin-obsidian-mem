/**
 * The dreaming engine (TASK-035, the service side of `memory_dream`).
 * `plan` is the deterministic candidate analysis sharing the audit
 * engine's note inventory and budget math; `run` launches a dedicated
 * dream agent through the reflection gateway `ctx.get('agents')` only
 * (never a typed import of agents internals), following the engramory-ext
 * §2.6 sequence: single flight armed synchronously before the first await,
 * session `dream-<uuid>` created with a resolved provider/model
 * `AgentOptions` (model precedence: per-run override, then config
 * `dreaming.model`, then the host default model; the provider comes only
 * from the host default, so a model override never changes the provider
 * route), followup then whenIdle then a failed-turn scan of the session's
 * own records (agent-loop contains turn errors and whenIdle resolves
 * anyway, so a `turn/end` with `reason.kind === 'error'` throws before the
 * stamp and the post-pass; TASK-003), then dispose, and a deterministic
 * post-pass that re-scores relevancy purely from frontmatter read
 * evidence, THEN stamps lastDreamAt (order load-bearing) and only then
 * fires the optional `onRunSucceeded` dep, the ok-path global-budget
 * rebaseline (PLAN-budget-rebaseline TASK-002).
 *
 * Git (PLAN-git-versioning TASK-006, PLAN-findings-ledger TASK-013): with
 * config `git.enabled` the shared vaults are git repos owned by the
 * VaultGitManager; drive() awaits the syncMemory fetch pass before
 * launching and the launch text names the roots it ran, so the prompt's
 * Step 0 Pre-Sync needs no shell from the dream agent; the ok path closes
 * with one commitMemory pass over every shared vault, and the Step 4 prompt
 * interpolates `git.churnThresholdPercent` and `git.churnWindowCommits` as
 * the agent's advisory churn guidance (TASK-007: nothing thresholds churn
 * for the agent; the audit reports raw churn shares).
 * The dream agent moves memory through memory_read/memory_write (service
 * applyWrite); the only files this engine writes are plugin-owned: the
 * editable prompt seed, the state stamp, the relevancy sidecar, and the
 * DREAMS.md diary fallback (gitignored sidecar dir, never committed).
 * Archive candidates are flagged, never auto-deleted.
 * @module dsh-plugin-obsidian-mem/service/dream
 */

import { randomUUID } from 'node:crypto'
import { dirname, join } from 'node:path'
import {
  ARCHIVE_HISTORY_SUFFIX,
  contentHash,
  datedCommitMessage,
  dbStateDir,
  DEGRADATION_STEP,
  DREAM_PROMPT_FILE,
  DREAM_RUN_SUGGESTION,
  DREAM_SESSION_PREFIX,
  DREAMS_FILE,
  MANUAL_COMPACTION_APPROVAL,
  MANUAL_COMPACTION_RECIPE,
  metadataDir,
  NOTE_TIMELINE_BYTES,
  PLUGIN_METADATA_REL,
  RELEVANCY_BUMP_TARGET,
  RELEVANCY_FILE,
  SCOPE_GLOBAL,
  VAULT_MODE_SHARED,
} from '../../core/lib/index.js'
import type { MemoryGitBranchFact, VaultMode } from '../../core/lib/index.js'
import type { ResolvedObsidianMemConfig } from './config.js'
import type { DreamAgentHandle, DreamAgentPresetDefinition, DreamAgentPresetsGateway, DreamAgentPromptScope, DreamAgentsGateway } from './dream-gateways.js'
import { describeError } from './errors.js'
import type { VaultGitCommitOutcome, VaultGitFetchOutcome } from './vault-git.js'
import { budgetCycleUsage, budgetProtectedOnly, dayEnd, dreamStatePath, globalBudgetReport, globalFileTargets, readLastDreamAt } from './audit.js'
import type { AuditedNote, GlobalBudgetReport, VaultInventory } from './audit.js'
import type { GlobalMemoryIndex, ServiceFs } from './service.js'

/**
 * DEFAULT_DREAM_PROMPT seeds `<dbDir>/dream-prompt.md` once. The seeded
 * file keeps the `{{...}}` tunable placeholders; every load renders them
 * from the CURRENT resolved config, so user edits survive and tunables
 * follow config changes (ext seed-once + render-on-load pattern). It ships
 * as a TS constant because installs carry build output (lib), not source
 * assets.
 */
export const DEFAULT_DREAM_PROMPT = `# Obsidian Mem: dreaming protocol

You are the dreaming agent for the user's shared memory vaults. Work only
through the memory tools: open notes with memory_read, write with
memory_write (never raw shell or file tools), and never delete a note:
retire it by writing it back with archive=true.

Ground rules:
 - Resolve contradictions toward the newer, more relevant memory; fold the
   older information into the surviving note as background.
 - Merge near-duplicate notes: keep the richer note, move every unique fact
   into it, then archive=true on the others.
 - A note larger than {{NOTE_TIMELINE_BYTES}} bytes is a timeline: keep the
   conclusion in the note and move the history into a note named after it
   with the suffix {{ARCHIVE_HISTORY_SUFFIX}} at the vault root (reserved,
   never indexed).
 - Never change the frontmatter fields read_count or last_read_at; the
   plugin scores relevancy deterministically after this run.
 - After each step, append a dated section "## <YYYY-MM-DD> Step <N>: <step
   name>" to \`DREAMS.md\` in the first shared vault's ${PLUGIN_METADATA_REL}/
   directory.
   Maintain it with \`memory_dream\` instead of file tools: read it with
   \`operation: 'log_read'\`, add a section with \`operation:
   'log_append'\` and \`contents\`, and rewrite the whole log with
   \`operation: 'log_edit'\` and \`contents\` only after a \`log_read\`.
   The diary is a plain file log: never treat it as a memory note and
   never write a memory note into it.

## Step 0: Pre-Sync

The plugin ran \`git fetch\` on each memory git root it manages (the
launch text names them) before this launch: Pre-Sync is already done.
You never run git, shell, or file tools for Pre-Sync. Merging and
pulling are the plugin's and the user's work, never this run's. When a
repository looks behind, or a merge looks open, proceed to Step 1
anyway and record the doubt in the diary. Never edit a memory while a
merge is open.

## Step 1: Post-Cognition

Light sleep.
Sort, rewrite, and tidy the store using this process for each file in the
work plan below:

1. Re-sort: move data to where it is most relevant. A memory
   may be coalesced from several files into one, or split apart for cleaner
   relevancy.
2. Re-title: each memory index_title phrased as the reader's next action.
   Write the primary, most-unique verb keyword(s) for the topic, then the
   remaining relevant title words.
3. Review: Check memories for contradictions. Resolve cognitive dissonance
   toward the newer, more relevant information; keep the older information
   as background. Discard outdated, irrelevant, or dangling references.
4. Distill: remove fluff language, keeping the core semantic principles and 
   abstract learnings.
5. Tighten: Rewrite index_description to the recall hook that decides whether to
   open the note and keep the body settled facts only.
6. Make presentable: correct run-on sentences into short
   statements, put line breaks between ideas, use white-space formatting
   for complex ideas, and turn list-sentences into bulleted lists.
7. Layer: when one topic holds a large number of memories,
   place them in a subdirectory and add a topical overview pointer memory
   that directs the reader to the subdirectory's index. Move archived notes
   to the \`archive\` subdirectory.

## Step 2: Cognitive Abstraction

REM sleep.
Pressure-test each memory by simulating its use:

1. Think of the memory in the most abstract manner possible.
2. Imagine an example scenario that uses the memory together with the
   memories most likely related to it. Re-add to the abstraction the
   important details that affect its meaning.
3. Use the \`subagent\` tool with a \`prompt\`: reason about the imagined scenario,
   providing it only the scenario and the relevant abstractions. This
   is a reasoning task and must not result in any changes to the file system.
4. Compare the subagent's result from the \`send_message\` tool against the
   original memory for semantic principles and learnings.
5. Correct whatever that scenario exposes as wrong, vague, or stale, then
   ensure the memory note covers lessons learned.

## Step 3: Post-Cognition Re-run

Post-cognition again: repeat Step 1 without the work plan;
Step 2 churned the notes.

## Step 4: Long-Term Memory, Bias, and Forgetting

Deep sleep.
Settle relevancy, surface stressors, and forget on purpose:

1. Identify stressors: memories with high relevancy and consistent churn.
   From git history, a stressor is a file edited in over
   {{CHURN_THRESHOLD_PERCENT}}% of the last {{CHURN_WINDOW_COMMITS}}
   commits. Annotate each stressor with a set of investigative questions
   oriented toward reducing its future churn, and instruct future agents
   to resolve them at the next memory edit.
2. For each near-duplicate cluster, merge and archive the losers.
3. Forget on positive evidence. For each stale or never-read candidate,
   first name what fact would void it: a branch it awaits landing, or a
   version or pin it names being superseded. Ask the plugin with
   \`memory_dream\`: \`operation: 'git_branches'\` with the repo the note
   names answers whether a branch has merged into \`main\`;
   \`operation: 'git_history'\` with the same repo answers recent commit
   subjects (add \`path\` for the file whose version or pin it pins),
   where bumps appear. Set archive=true ONLY when the answer voids the
   note: the awaited branch is merged, or the pinned version was
   superseded. Never archive on absence of evidence: when the facts do
   not void the claim, keep the note and record the abstention and the
   missing evidence in the diary.

Global memory injection budget: {{GLOBAL_MEMORY_TOKENS}} tokens.
Near-duplicate cosine threshold: {{NEAR_DUPLICATE_THRESHOLD}}.

Proceed with Steps 0 - 4.
Here is the work plan for Step 1:

`

// ---------------------------------------------------------------------------
// Public shapes.

/** Default commit window a dream `git_history` facts read answers. */
export const GIT_HISTORY_DEFAULT_COUNT = 20

/** Upper bound on the commit window a dream `git_history` facts read answers. */
export const GIT_HISTORY_MAX_COUNT = 100

/**
 * One dreaming request; `plan` never calls a model, `run` launches one, the
 * three `log_*` operations maintain the DREAMS.md diary in place of the
 * file tools (PLAN-dream-log-ops), and the two `git_*` operations read
 * forgetting-evidence facts from a repo the request names (TASK-014).
 */
export interface DreamRequest {
  operation?: 'plan' | 'run' | 'log_edit' | 'log_read' | 'log_append' | 'git_history' | 'git_branches'
  /**
   * Per-run model override; empty counts as unset and falls through to
   * config dreaming.model, then the host default model. It never changes
   * the provider route, which only the host default supplies.
   */
  model?: string
  /**
   * The string a `log_edit` writes as the whole dream log or a `log_append`
   * appends to it. Ignored by every other operation.
   */
  contents?: string
  /**
   * The git repository a `git_history` or `git_branches` read answers
   * from: any path (absolute, or `~`-prefixed), not registry-scoped.
   * Ignored by every other operation.
   */
  repo?: string
  /** `git_history`: narrow the subjects to commits touching this repo-relative path. */
  path?: string
  /** `git_history`: how many commit subjects to read; the service clamps it. */
  count?: number
  /** `git_branches`: answer for this one branch instead of listing them all. */
  branch?: string
}

/** A note the plan proposes work for. */
export interface DreamCandidate {
  path: string
  vaultPath: string
  /** Vault-relative posix path: the vector lookup key (source_path). */
  rel: string
  mode: VaultMode
  reasons: string[]
  readCount: number
  lastReadAt: string
  sizeBytes: number
}

/** The deterministic plan: prompt, ranked work, clusters, budget math. */
export interface DreamPlan {
  generatedAt: number
  lastDreamAt: number | null
  /** Current editable prompt, tunables rendered (what a run would send). */
  prompt: string
  /** Numbered work plan text (also the run message's work section). */
  plan: string
  candidates: DreamCandidate[]
  clusters: string[][]
  stats: {
    notes: number
    globalNotes: number
    oversized: number
    staleOrUnread: number
    totalBytes: number
  }
  budget: GlobalBudgetReport
  skipped: string[]
}

/** What one completed (or failed) run recorded for status and audit. */
export interface DreamRunSummary {
  id: string
  startedAt: number
  finishedAt: number
  ok: boolean
  notes: number
  bumped: number
  degraded: number
  /** Flagged for the next review; the engine never archives by itself. */
  archiveCandidates: string[]
  /** One-line outcome, diary and status appropriate. */
  summary: string
  error: string | null
}

/** The immediate answer of a launched run; attach a swallowing catch. */
export interface DreamRunHandle {
  id: string
  done: Promise<DreamRunSummary>
}

/**
 * DreamGitHistoryFacts is the settled `git_history` answer (TASK-014):
 * recent commit subjects of a named repo, newest first. A failed read
 * answers the same shape with `error` naming the cause and no subjects;
 * the read never rejects and never adopts, inits, or writes anything.
 */
export interface DreamGitHistoryFacts {
  /** The expanded repo path the read ran at. */
  repo: string
  /** The path filter, or null when the whole-repo log was read. */
  path: string | null
  /** Commit subjects, newest first; empty on failure or no history. */
  subjects: string[]
  /** null on success; the settled failure cause otherwise. */
  error: string | null
}

/**
 * DreamGitBranchFacts is the settled `git_branches` answer (TASK-014):
 * local branches with the merged-into-main fact. A failed read answers
 * the same shape with `error` naming the cause and no branches.
 */
export interface DreamGitBranchFacts {
  /** The expanded repo path the read ran at. */
  repo: string
  /** The branch filter, or null when every local branch was listed. */
  branch: string | null
  /** Branch facts, git's order; empty on failure or no branches. */
  branches: MemoryGitBranchFact[]
  /** null on success; the settled failure cause otherwise. */
  error: string | null
}

/** The seam answer for any dream request, discriminated by operation. */
export type DreamEngineResult
  = { operation: 'plan', plan: DreamPlan }
  | { operation: 'run', id: string, done: Promise<DreamRunSummary> }
  | { operation: 'log_read', path: string, contents: string }
  | { operation: 'log_edit', path: string, message: string }
  | { operation: 'log_append', path: string, message: string }
  | { operation: 'git_history', facts: DreamGitHistoryFacts }
  | { operation: 'git_branches', facts: DreamGitBranchFacts }

/** Thrown when a second run arrives while one is in flight. */
export class DreamBusyError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DreamBusyError'
  }
}

/** Thrown when no agents service exists to host the dream agent. */
export class DreamBlockedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DreamBlockedError'
  }
}

/** Thrown by a log_edit that arrives with no preceding log_read (PLAN-dream-log-ops). */
export class DreamLogReadRequiredError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DreamLogReadRequiredError'
  }
}

/** Thrown by a log_edit whose recorded read no longer matches the bytes on disk. */
export class DreamLogStaleError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DreamLogStaleError'
  }
}

/**
 * DreamAgentRoute is the provider/model pair that travels together from the
 * host default selection, through the launch resolver, into
 * `agents.create`. Either half may be unresolved until the pair is complete.
 */
export interface DreamAgentRoute {
  provider?: string
  model?: string
}

// The host-object mirrors these routes flow through (DreamAgentsGateway,
// DreamAgentPromptScope, DreamDefaultModelGateway, DreamAgentHandle) are
// declared in dream-gateways.ts, the dream boundary file.

// The sole prompt section of a dream session; empty text renders an
// empty system prompt (PLAN-dream-isolation questionnaire Q2 answer).
const DREAM_PROMPT_SECTION_NAME = 'obsidian-mem:dream-prompt-complete'

/**
 * DreamPromptIsolationSetup returns the `setup` callback `drive()` passes
 * to `agents.create`: it registers the empty complete system-prompt
 * section in the dream agent's own scope and calls `suppressRuntimeContext()`
 * when the seam answers it, so the dream session carries no deployment
 * persona, no tool guidance, and no session runtime context. Its whole
 * session context is the launch text (dream-prompt.md plus the work
 * plan). Every hop is guarded structurally: the seam may be absent on a
 * host that predates it, and a missing seam must never throw out of
 * setup, where a throw would fail the launch itself.
 */
export function dreamPromptIsolationSetup(): (agentCtx: DreamAgentPromptScope) => void {
  return (agentCtx: DreamAgentPromptScope): void => {
    const systemPrompt = agentCtx.systemPrompt
    if (systemPrompt === undefined) {
      return
    }
    if (typeof systemPrompt.section === 'function') {
      systemPrompt.section({
        name: DREAM_PROMPT_SECTION_NAME,
        order: 0,
        interpolate: false,
        complete: true,
        text: '',
      })
    }
    if (typeof systemPrompt.suppressRuntimeContext === 'function') {
      systemPrompt.suppressRuntimeContext()
    }
  }
}

/**
 * DREAM_AGENT_PRESET_ID is the identity of the minimal delegation preset
 * this plugin declares for dream sessions (PLAN-dream-delegation Q1:
 * a dedicated preset rather than the deployment default, whose bash, fs,
 * todo, and workflow rows are against the prompt's "work only through the
 * memory tools" rule). Its appearance in the GUI preset roster is
 * accepted; the orchestrator registers and mounts it (TASK-003,
 * TASK-004).
 */
export const DREAM_AGENT_PRESET_ID = 'obsidian-mem-dream'

// Presets sort ascending by order (unnumbered presets read as Infinity),
// and the shipped Web roster uses 1 through 4; this number parks the
// dreaming preset behind every shipped row without hiding it.
const DREAM_AGENT_PRESET_ORDER = 100

/**
 * DreamAgentPresetDefinition returns the declaration of the dreaming
 * preset (the row strings live only here). Why a preset at all: the
 * dsh-web-app bundle patch disables the dsh-base root delegation rows, so
 * a dream session launched without a preset never sees `subagent` or
 * `send_message` and cannot carry out the prompt's Step 2 Cognitive
 * Abstraction; presets are the host's per-agent tool composition seam
 * (presets are also what GUI sessions bind). Children spawned by the dream
 * agent inherit the parent's mounted preset revision, so a Step 2
 * reasoning child lands with this same delegation-only face and zero file
 * or shell tools, which keeps the prompt's "must not result in any real
 * change to the file system" rule structural rather than hoped for. The
 * three rows are the Q2 answer: control (registers `send_message` and
 * `interrupt_agent`, one inseparable package), its list-agents subpath
 * (registers `list_agents`), and the spawn provider of the subagent tool
 * package as `subagent`. No `modelSelectionSettings` on the last row: it
 * would require the host `subagentModelSelection` service, not wanted for
 * dream runs. The package names are strings the HOST plugin loader
 * resolves from the profile tree; this file never imports them.
 */
export function dreamAgentPresetDefinition(): DreamAgentPresetDefinition {
  return {
    id: DREAM_AGENT_PRESET_ID,
    name: 'Obsidian Mem: dreaming',
    description: 'Delegation-only preset for Obsidian Mem dreaming agents: the subagent, send_message, interrupt_agent, and list_agents tools, and nothing else.',
    order: DREAM_AGENT_PRESET_ORDER,
    plugins: [
      { id: 'tool-subagent-control', name: '@deepseek-ai/dsh-tool-subagent-control' },
      { id: 'tool-subagent-list-agents', name: '@deepseek-ai/dsh-tool-subagent-control/list-agents' },
      { id: 'tool-subagent', name: '@deepseek-ai/dsh-tool-subagent', config: { provider: 'spawn', toolName: 'subagent' } },
    ],
  }
}

/** A note the plan needs stored vectors for, keyed by absolute path. */
export interface DreamVectorTarget {
  path: string
  vaultPath: string
  rel: string
}

/** Everything external is injected: no os, no cordis imports in the class. */
export interface DreamDeps {
  /** Plugin-owned file writes (prompt seed, stamp, sidecar, diary). */
  fs: ServiceFs
  config: ResolvedObsidianMemConfig
  /** Live note inventories from the audit enumeration (read-only seam). */
  inventories: () => VaultInventory[]
  globalIndex: () => GlobalMemoryIndex & { overBudget?: boolean }
  /** Reflection gateway: undefined until an agents service mounts. */
  agentsGateway: () => DreamAgentsGateway | undefined
  /**
   * Reflection gateway to the host `agentPresets` registry
   * (`ctx.get('agentPresets')`); undefined when the host offers no preset
   * service. Consumed by ensureDelegationPreset, which drive() calls
   * lazily at launch and memoizes per instance (TASK-003); the setup
   * dreamLaunchSetup builds for agents.create mounts the registered
   * preset (TASK-004). An absent
   * gateway degrades to a preset-free launch exactly as today (Q3:
   * delegation is an upgrade, never a launch precondition), and the
   * optional seam keeps every current call site compiling.
   */
  agentPresetsGateway?: () => DreamAgentPresetsGateway | undefined
  /**
   * Host default provider/model route for spawned agents; undefined when
   * the host offers no default-model service. It is the only provider
   * source: model overrides never change the provider route.
   */
  defaultAgentOptions: () => DreamAgentRoute | undefined
  /** Stored chunk vectors averaged per note; empty map when index cold. */
  noteVectors: (targets: readonly DreamVectorTarget[]) => Promise<Map<string, number[]>>
  /**
   * CommitMemory records one git commit pass over every shared vault at
   * the end of the ok path (the service wires the VaultGitManager
   * commitAllShared seam; a disabled git gate answers the empty list). A
   * null hash means the vault tree was clean. The orchestrator catches
   * throws: git is the history book and can never flip a landed memory
   * run (PLAN-git-versioning TASK-006).
   */
  commitMemory: (message: string) => Promise<VaultGitCommitOutcome[]>
  /**
   * SyncMemory runs the Pre-Sync fetch pass over every shared vault at
   * dream launch (the service wires the VaultGitManager fetchAllShared
   * seam; a disabled git gate answers the empty list). drive() awaits it
   * before composing the launch text, which names the per-vault outcomes,
   * so Step 0 Pre-Sync is a plugin fact the agent reads, never a command
   * it runs (PLAN-findings-ledger TASK-013). The seam never rejects and
   * its per-vault failures ride on: git can never block a launch.
   */
  syncMemory: () => Promise<VaultGitFetchOutcome[]>
  /**
   * Fires on the ok path only, right after the lastDreamAt stamp: the
   * service wires it to the session registry's budget reset, so a
   * successful compaction rebaselines the global recall window
   * (PLAN-budget-rebaseline TASK-002). A failed run, a busy or blocked
   * throw, and `plan` never reach it.
   */
  onRunSucceeded?: () => void
  log: (message: string) => void
}

// Candidate reason codes: these strings are model-facing (the plan's
// candidate reasons and work lines) and every ranking and plan-shaping
// decision reads them from here (single home for the values).
const REASON_GLOBAL_OVER_BUDGET = 'global-over-budget'
const REASON_OVERSIZED_TIMELINE = 'oversized-timeline'
const REASON_NEVER_READ = 'never-read'
const REASON_UNREAD_SINCE_DREAM = 'unread-since-last-dream'

/** The reasons that mark a candidate as stale-or-unread plan work. */
const STALE_REASONS: readonly string[] = [REASON_NEVER_READ, REASON_UNREAD_SINCE_DREAM]

// Candidate ranking weights keyed by reason; heavier acts first in the
// work plan.
const CANDIDATE_WEIGHTS: Record<string, number> = {
  [REASON_GLOBAL_OVER_BUDGET]: 4,
  [REASON_OVERSIZED_TIMELINE]: 3,
  [REASON_NEVER_READ]: 2,
  [REASON_UNREAD_SINCE_DREAM]: 2,
}

/** Work lists in the plan text stay bounded; the stats never lie about it. */
const PLAN_CANDIDATE_CAP = 25
const VECTOR_TARGET_CAP = 24
const ARCHIVE_CANDIDATE_CAP = 50

// Relevancy decay is rounded to three decimals; the scale is that rounding.
const RELEVANCY_DECAY_SCALE = 1000

// Shared by blockedReason and the launch guard so the card banner and a
// raced launch report one provider/model resolution failure.
const NO_AGENT_MODEL_ROUTE = 'no provider/model can be resolved for the dream agent (mount the host agentDefaultModel service or set dreaming.model)'

// The run-summary git fold abbreviates commit hashes to this width; the
// full 40-char hash adds nothing a `git log` at the vault cannot print.
const SUMMARY_HASH_ABBREV = 7

// The harness bound on one notice summary. packages/events states the same
// bound for its own recall injections; the packages share no source
// dependency, so this package declares its own copy.
const DREAM_NOTICE_SUMMARY_MAX_CHARS = 120

/**
 * GitSummaryFold renders the ok-path summary's `; git:` clause
 * (PLAN-git-versioning TASK-006): one `<vault>=<abbrev>` pair per outcome,
 * `clean` for a tree the pass had nothing to record. It returns '' when the
 * pass committed nowhere (git off, trees clean), leaving the summary as it
 * read before git existed.
 */
function gitSummaryFold(outcomes: readonly VaultGitCommitOutcome[]): string {
  if (!outcomes.some((outcome) => outcome.hash !== null)) {
    return ''
  }
  const pairs = outcomes.map((outcome) => (
    `${outcome.vault}=${outcome.hash === null ? 'clean' : outcome.hash.slice(0, SUMMARY_HASH_ABBREV)}`
  ))
  return `; git: ${pairs.join(', ')}`
}

/** The deterministic post-pass counts, recorded onto DreamRunSummary. */
interface DreamScoring {
  notes: number
  bumped: number
  degraded: number
  archiveCandidates: string[]
}

/** Cosine-similarity union-find clusters over the candidate vectors. */
function similarityClusters(
  paths: readonly string[],
  vectors: ReadonlyMap<string, number[]>,
  threshold: number,
): string[][] {
  const usable = paths.filter((path) => vectors.has(path))
  const parent = new Map<string, string>(usable.map((path) => [path, path]))
  const rootOf = (path: string): string => {
    let current = path
    for (;;) {
      const next = parent.get(current) ?? current
      if (next === current) {
        return current
      }
      current = next
    }
  }
  for (let i = 0; i < usable.length; i += 1) {
    for (let j = i + 1; j < usable.length; j += 1) {
      const first = usable[i] as string
      const second = usable[j] as string
      if (cosine(vectors.get(first) as number[], vectors.get(second) as number[]) < threshold) {
        continue
      }
      const rootFirst = rootOf(first)
      const rootSecond = rootOf(second)
      if (rootFirst !== rootSecond) {
        parent.set(rootSecond, rootFirst)
      }
    }
  }
  const groups = new Map<string, string[]>()
  for (const path of usable) {
    const root = rootOf(path)
    const group = groups.get(root) ?? []
    group.push(path)
    groups.set(root, group)
  }
  return [...groups.values()].filter((group) => group.length > 1).sort()
}

function cosine(a: readonly number[], b: readonly number[]): number {
  if (a.length === 0 || a.length !== b.length) {
    return 0
  }
  let dot = 0
  let normA = 0
  let normB = 0
  for (let i = 0; i < a.length; i += 1) {
    dot += (a[i] as number) * (b[i] as number)
    normA += (a[i] as number) ** 2
    normB += (b[i] as number) ** 2
  }
  if (normA === 0 || normB === 0) {
    return 0
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB))
}

/** FirstNonEmpty returns the first non-empty string argument, else undefined. */
function firstNonEmpty(...values: readonly (string | undefined)[]): string | undefined {
  return values.find((value) => value !== undefined && value !== '')
}

/** AsRecord narrows unknown session-event payload to a field bag. */
function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null ? value as Record<string, unknown> : undefined
}

/**
 * FailedTurnMessage returns the first `turn/end` record whose
 * `data.reason.kind` is 'error' as its `data.reason.error.message`
 * (empty or absent message reads as 'unknown error'); undefined when no
 * turn failed. The `turn/end` reason is a closed union whose error variant
 * always carries `{ message, code }`; the session slice here is
 * structural, so every hop is checked.
 */
function failedTurnMessage(events: readonly { type: string, data?: unknown }[]): string | undefined {
  for (const event of events) {
    if (event.type !== 'turn/end') {
      continue
    }
    const reason = asRecord(asRecord(event.data)?.reason)
    if (reason?.kind !== 'error') {
      continue
    }
    const message = asRecord(reason.error)?.message
    return typeof message === 'string' && message !== '' ? message : 'unknown error'
  }
  return undefined
}

/**
 * DreamOrchestrator holds the ONE single-flight guard that converges the
 * tool, the settings-card button, and scheduled triggers (ext §2.6): the
 * state is armed synchronously before the first await of a run, so two
 * concurrent run requests cannot both slip through.
 */
export class DreamOrchestrator {
  private readonly deps: DreamDeps
  private state: 'idle' | 'running' = 'idle'
  private lastSummaryValue: DreamRunSummary | null = null
  // The read-before-write guard for editDreamLog: the hash of the bytes the
  // last readDreamLog answered with, null when no read arms an edit.
  private lastDreamLogRead: { contentHash: string } | null = null
  // The delegation preset memo (PLAN-dream-delegation TASK-003): null is
  // 'unset'; the first ensureDelegationPreset consult of the agentPresets
  // seam parks the answer here, and every later call answers the parked
  // value without touching the gateway. On 'ready', `disposer` is the
  // unregister disposer a successful register hands back (the declaring
  // plugin owns it, so it is held on the instance; no run path calls it)
  // and `gateway` is the registry that accepted the registration, so the
  // launch setup mount (TASK-004) binds through the same registry that
  // holds the preset instead of re-resolving the seam.
  private delegationPreset: {
    state: 'ready'
    disposer: () => unknown
    gateway: DreamAgentPresetsGateway
  } | {
    state: 'unavailable'
  } | null = null

  constructor(deps: DreamDeps) {
    this.deps = deps
  }

  /** The summary of the most recent run, or null before the first. */
  get lastSummary(): DreamRunSummary | null {
    return this.lastSummaryValue
  }

  /** True while a run owns the guard. */
  get busy(): boolean {
    return this.state === 'running'
  }

  /**
   * Why no run can start at all (no agents gateway, or no provider/model
   * pair resolves from config plus the host default); null when ready.
   * The status-facing gate resolves without a per-run override (there is
   * no run at status time); drive re-checks the pair at launch with the
   * run's own override.
   */
  blockedReason(): string | null {
    if (this.deps.agentsGateway() === undefined) {
      return 'the host provides no agents service, so no dream agent can run (mount dsh-agent and an agent driver)'
    }
    if (this.launchRoute() === null) {
      return NO_AGENT_MODEL_ROUTE
    }
    return null
  }

  /** Absolute path of the editable dream prompt (seeded on first use). */
  promptPath(): string {
    return join(this.deps.config.milvus.dbPath, DREAM_PROMPT_FILE)
  }

  /** Editable prompt file content with tunables rendered for this config. */
  loadPrompt(): string {
    const path = this.promptPath()
    const existing = this.deps.fs.readFile(path)
    if (existing !== null) {
      return renderPromptTunables(existing, this.deps.config)
    }
    this.deps.fs.mkdirp(dirname(path))
    this.deps.fs.writeFile(path, DEFAULT_DREAM_PROMPT)
    return renderPromptTunables(DEFAULT_DREAM_PROMPT, this.deps.config)
  }

  /** Last dream stamp (<dbDir>/state/state.json), null when never. */
  lastDreamAt(): number | null {
    return readLastDreamAt(this.deps.fs, this.deps.config.milvus.dbPath)
  }

  /**
   * ReadDreamLog answers the DREAMS.md diary for auditing and arms the
   * log_edit guard with the hash of the returned contents. A missing log
   * answers '' and still arms the guard, so the edit that follows creates
   * the file (PLAN-dream-log-ops Q2).
   */
  readDreamLog(): { path: string, contents: string } {
    const path = this.requireDreamLogPath()
    const contents = this.deps.fs.readFile(path) ?? ''
    this.lastDreamLogRead = { contentHash: contentHash(contents) }
    return { path, contents }
  }

  /**
   * AppendDreamLog adds contents to the diary separated by a newline,
   * creating the file and its parent dir when missing. No read guard: an
   * append is additive and never overwrites bytes it has not seen.
   */
  appendDreamLog(contents: string): { path: string, message: string } {
    const path = this.requireDreamLogPath()
    const existing = this.deps.fs.readFile(path) ?? ''
    const separator = existing === '' || existing.endsWith('\n') ? '' : '\n'
    this.deps.fs.mkdirp(dirname(path))
    this.deps.fs.writeFile(path, `${existing}${separator}${contents}`)
    return { path, message: `appended ${String(contents.length)} characters to the dream log at ${path}` }
  }

  /**
   * EditDreamLog replaces the whole diary with contents verbatim under the
   * read-before-write rule the edit and memory_write tools enforce: no
   * armed read throws DreamLogReadRequiredError; bytes that changed since
   * the armed read throw DreamLogStaleError and disarm the guard, so the
   * retry must read again. A successful write also disarms it.
   */
  editDreamLog(contents: string): { path: string, message: string } {
    const path = this.requireDreamLogPath()
    if (this.lastDreamLogRead === null) {
      throw new DreamLogReadRequiredError('log_edit needs a preceding log_read of the dream log (run memory_dream with operation "log_read" first)')
    }
    const onDisk = this.deps.fs.readFile(path) ?? ''
    if (contentHash(onDisk) !== this.lastDreamLogRead.contentHash) {
      this.lastDreamLogRead = null
      throw new DreamLogStaleError('the dream log changed since the last log_read; run log_read again and rebase the log_edit on its contents')
    }
    this.deps.fs.mkdirp(dirname(path))
    this.deps.fs.writeFile(path, contents)
    this.lastDreamLogRead = null
    return { path, message: `replaced the dream log at ${path} with ${String(contents.length)} characters` }
  }

  /**
   * Plan is the deterministic analysis (no model call): ranked candidates
   * from read-staleness and bloat heuristics, near-duplicate clusters from
   * stored vectors when the index answers, and the global budget section
   * with its headroom math.
   */
  async plan(): Promise<DreamPlan> {
    const generatedAt = Date.now()
    const inventories = this.deps.inventories()
    const allNotes = inventories.flatMap((inventory) => inventory.notes)
    const lastDreamAt = this.lastDreamAt()
    const vaults = inventories.map((inventory) => inventory.vault)
    const budget = globalBudgetReport(allNotes, vaults, this.deps.globalIndex())
    const skipped: string[] = []

    // TASK-015: a vault's own globalFile note is never a candidate, so it
    // lands in no work list, no timeline pick, no review pick, and never a
    // near-duplicate cluster (clusters only span candidates).
    const protectedTargets = globalFileTargets(vaults)
    const candidates: DreamCandidate[] = []
    for (const inventory of inventories) {
      for (const note of inventory.notes) {
        if (protectedTargets.has(note.path)) {
          continue
        }
        const candidate = rankCandidate(note, inventory.vault.mode, budget.overBudget, lastDreamAt)
        if (candidate !== null) {
          candidates.push(candidate)
        }
      }
    }
    candidates.sort((a, b) => candidateScore(b) - candidateScore(a) || (a.path < b.path ? -1 : 1))
    const chosen = candidates.slice(0, PLAN_CANDIDATE_CAP)

    const targets: DreamVectorTarget[] = chosen
      .slice(0, VECTOR_TARGET_CAP)
      .map((candidate) => ({ path: candidate.path, vaultPath: candidate.vaultPath, rel: candidate.rel }))
    let clusters: string[][] = []
    if (targets.length === 0) {
      if (allNotes.length > 0) {
        skipped.push('near-duplicate analysis (no candidates to compare)')
      }
    } else {
      const vectors = await this.deps.noteVectors(targets)
      if (vectors.size === 0) {
        skipped.push('near-duplicate analysis (no stored vectors available: the vector index is cold or the candidates are unindexed)')
      } else {
        clusters = similarityClusters(targets.map((target) => target.path), vectors, this.nearDuplicateThreshold())
      }
    }

    const oversized = allNotes.filter((note) => !note.flaggedNotRead && note.sizeBytes > NOTE_TIMELINE_BYTES)
    const staleOrUnread = candidates.filter((candidate) => candidate.reasons.some((reason) => STALE_REASONS.includes(reason)))

    return {
      generatedAt,
      lastDreamAt,
      prompt: this.loadPrompt(),
      plan: renderPlanText({ chosen, clusters, budget, skipped }),
      candidates: chosen,
      clusters,
      stats: {
        notes: allNotes.length,
        globalNotes: budget.globalNoteCount,
        oversized: oversized.length,
        staleOrUnread: staleOrUnread.length,
        totalBytes: inventories.reduce((sum, inventory) => sum + inventory.usageBytes, 0),
      },
      budget,
      skipped,
    }
  }

  /**
   * StartRun arms the single-flight guard synchronously (before the first
   * await) and returns the {id, done} pair immediately; the caller attaches
   * a swallowing logging catch to done and never awaits it inline. `done`
   * rejects when the run failed; the summary is recorded either way.
   */
  startRun(options: { model?: string } = {}): DreamRunHandle {
    const blocked = this.blockedReason()
    if (blocked !== null) {
      throw new DreamBlockedError(blocked)
    }
    if (this.state !== 'idle') {
      throw new DreamBusyError('a dream run is already in flight (orchestrator state running)')
    }
    const id = randomUUID()
    this.state = 'running'
    const done = this.drive(id, options.model)
    return { id, done }
  }

  private nearDuplicateThreshold(): number {
    return this.deps.config.dreaming.nearDuplicateThreshold
  }

  /**
   * LaunchRoute is the single home of the launch model rule: the
   * model is the first non-empty of the per-run override, config
   * dreaming.model, and the host default model (empty string counts as
   * unset); the provider comes only from the host default selection, so
   * model overrides never change the provider route. Returns the complete
   * provider/model pair, or null when either half is unresolved;
   * blockedReason and drive read the pair from here and nowhere else.
   */
  private launchRoute(modelOverride?: string): { provider: string, model: string } | null {
    const host = this.deps.defaultAgentOptions() ?? {}
    const model = firstNonEmpty(modelOverride, this.deps.config.dreaming.model, host.model)
    if (host.provider === undefined || model === undefined) {
      return null
    }
    return { provider: host.provider, model }
  }

  /**
   * EnsureDelegationPreset lazily registers the dreaming delegation preset
   * (dreamAgentPresetDefinition) through the agentPresets seam, at most
   * once per orchestrator instance: the parked memo answers every later
   * call without touching the gateway; the first call consults it and
   * parks 'ready' (register resolved; its unregister disposer and the
   * gateway are held on the instance) or 'unavailable' (no seam at all,
   * or register threw or rejected, one logged reason line). Returns
   * whether the preset is registered; drive() composes the agents.create
   * setup mount on a true answer (TASK-004). The method never throws:
   * delegation is an upgrade, never a launch precondition (Q3), and
   * startRun/blockedReason keep their current refusals only for the
   * existing reasons. drive() is the only caller and the single-flight
   * run guard serializes it, so one register attempt per instance is
   * structural, not a race won.
   */
  private async ensureDelegationPreset(): Promise<boolean> {
    if (this.delegationPreset !== null) {
      return this.delegationPreset.state === 'ready'
    }
    const gateway = this.deps.agentPresetsGateway?.()
    if (gateway === undefined) {
      this.delegationPreset = { state: 'unavailable' }
      return false
    }
    try {
      const disposer = await gateway.register(dreamAgentPresetDefinition())
      this.delegationPreset = { state: 'ready', disposer, gateway }
      return true
    } catch (error: unknown) {
      this.delegationPreset = { state: 'unavailable' }
      this.deps.log(`dream delegation preset registration failed: ${describeError(error)}`)
      return false
    }
  }

  /**
   * DreamLaunchSetup builds the `setup` callback `drive()` hands
   * `agents.create`: the prompt-isolation setup runs verbatim first (the
   * empty complete section, then `suppressRuntimeContext`), and only when
   * the delegation preset is registered does the callback then await
   * `mount(agentCtx, DREAM_AGENT_PRESET_ID)` through the gateway that
   * accepted the registration. Both halves compose in the same
   * creation-time scope as the isolation section, before the agent's
   * first prompt assembly (the host awaits setup before publication).
   * The mount is try/catch-logged because a setup throw would roll the
   * launch back: delegation is an upgrade, never a launch precondition
   * (Q3), so a failed mount launches preset-free with one logged reason
   * and the run outcome untouched.
   */
  private dreamLaunchSetup(presetReady: boolean): (agentCtx: DreamAgentPromptScope) => Promise<void> {
    const isolationSetup = dreamPromptIsolationSetup()
    const presets = presetReady && this.delegationPreset?.state === 'ready'
      ? this.delegationPreset.gateway
      : undefined
    return async (agentCtx: DreamAgentPromptScope): Promise<void> => {
      isolationSetup(agentCtx)
      if (presets === undefined) {
        return
      }
      try {
        await presets.mount(agentCtx, DREAM_AGENT_PRESET_ID)
      } catch (error: unknown) {
        this.deps.log(`dream delegation preset mount failed: ${describeError(error)}`)
      }
    }
  }

  /**
   * ApplyDreamScoring assembles the private DreamScoring state record in a
   * deterministic post-pass: relevancy is bumped to the target from
   * frontmatter read evidence newer than the PREVIOUS
   * stamp, tracked-but-unaccessed notes decay one step (floor 0), archive
   * candidates are flagged only, and only THEN is lastDreamAt stamped.
   */
  private applyDreamScoring(): DreamScoring {
    const lastDreamAt = this.lastDreamAt()
    const relevancy = this.readRelevancy()
    const allNotes = this.deps.inventories().flatMap((inventory) => inventory.notes)
    let bumped = 0
    let degraded = 0
    const archiveCandidates: string[] = []
    for (const note of allNotes) {
      if (note.meta === null || note.meta.archive === true) {
        continue
      }
      const last = note.meta.last_read_at ?? ''
      const readCount = note.meta.read_count ?? 0
      const accessed = lastDreamAt === null
        ? last !== '' || readCount > 0
        : last !== '' && dayEnd(last) > lastDreamAt
      const tracked = accessed || last !== '' || readCount > 0 || relevancy.has(note.path)
      if (!tracked) {
        continue
      }
      if (accessed) {
        relevancy.set(note.path, RELEVANCY_BUMP_TARGET)
        bumped += 1
        continue
      }
      const next = Math.max(0, Math.round(((relevancy.get(note.path) ?? 0) - DEGRADATION_STEP) * RELEVANCY_DECAY_SCALE) / RELEVANCY_DECAY_SCALE)
      relevancy.set(note.path, next)
      degraded += 1
      // Decay to zero is the archive-REVIEW flag; nothing is ever deleted.
      if (next === 0 && archiveCandidates.length < ARCHIVE_CANDIDATE_CAP) {
        archiveCandidates.push(note.path)
      }
    }
    this.writeRelevancy(relevancy)
    return { notes: allNotes.length, bumped, degraded, archiveCandidates }
  }

  private setLastDream(at: number): void {
    const path = dreamStatePath(this.deps.config.milvus.dbPath)
    this.deps.fs.mkdirp(dirname(path))
    this.deps.fs.writeFile(path, `${JSON.stringify({ lastDreamAt: at }, null, 2)}\n`)
  }

  // Path of the relevancy sidecar under the plugin state dir; read and
  // write share it so the two halves cannot name different files.
  private relevancyPath(): string {
    return join(dbStateDir(this.deps.config.milvus.dbPath), RELEVANCY_FILE)
  }

  private readRelevancy(): Map<string, number> {
    const path = this.relevancyPath()
    const raw = this.deps.fs.readFile(path)
    if (raw === null) {
      return new Map()
    }
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>
      return new Map(Object.entries(parsed).filter((entry): entry is [string, number] => typeof entry[1] === 'number'))
    } catch (error: unknown) {
      // Recoverable score data, not a dead plugin: start empty, say so.
      this.deps.log(`relevancy sidecar unreadable (${path}): ${describeError(error)}; starting empty`)
      return new Map()
    }
  }

  private writeRelevancy(relevancy: Map<string, number>): void {
    const path = this.relevancyPath()
    const record: Record<string, number> = {}
    for (const key of [...relevancy.keys()].sort()) {
      record[key] = relevancy.get(key) as number
    }
    this.deps.fs.mkdirp(dirname(path))
    this.deps.fs.writeFile(path, `${JSON.stringify(record, null, 2)}\n`)
  }

  // The one DREAMS.md the log operations and the diary seed share
  // (PLAN-dream-log-ops Q3): <first existing shared vault>/<sidecar
  // metadata dir>/DREAMS.md, resolved through core's metadataDir layout
  // constant. Undefined when no shared vault exists on disk.
  private dreamLogPath(): string | undefined {
    const first = this.deps.inventories().find((inventory) => inventory.vault.mode === VAULT_MODE_SHARED && inventory.facts.exists)
    return first === undefined ? undefined : join(metadataDir(first.vault.path), DREAMS_FILE)
  }

  // The log operations all fail the same way when the path cannot resolve.
  private requireDreamLogPath(): string {
    const path = this.dreamLogPath()
    if (path === undefined) {
      throw new Error('the DREAMS.md dream log lives under the first shared vault\'s metadata dir, and no shared vault exists (register a shared vault first)')
    }
    return path
  }

  // Diary fallback (ext seedDreamsDiary): create-once only, so the agent's
  // own appended sections are never touched. The path comes from the same
  // dreamLogPath seam the log operations read. Parents are created here
  // because a pre-TASK-013 vault may not have `.obsidian-mem/metadata/` on
  // disk yet.
  private seedDreamsDiary(id: string): void {
    const diary = this.dreamLogPath()
    if (diary === undefined || this.deps.fs.exists(diary)) {
      return
    }
    const day = new Date().toISOString().slice(0, 10)
    this.deps.fs.mkdirp(dirname(diary))
    this.deps.fs.writeFile(diary, [
      '# Dream Diary',
      '',
      `## ${day} Dream (run ${id})`,
      '',
      'The dreaming agent recorded no diary sections for this run.',
      '',
    ].join('\n'))
  }

  // AssertNoFailedTurn fails the run on the session log's own evidence:
  // any `turn/end` record whose `data.reason.kind` is 'error' throws with
  // its error message. agent-loop contains turn errors inside kick() and
  // whenIdle() still resolves, so without this scan a dead agent records
  // as success (dream-launch TASK-003). When the structural session slice
  // is absent at runtime the check is impossible: log a warning naming the
  // missing slice rather than silently passing.
  private assertNoFailedTurn(id: string, agent: DreamAgentHandle['agent']): void {
    const session = agent.session
    if (session === undefined || typeof session.ownEvents !== 'function') {
      const missing = session === undefined ? 'agent.session' : 'agent.session.ownEvents'
      this.deps.log(`dream ${id}: failed-turn check skipped, ${missing} is missing on the agent`)
      return
    }
    const message = failedTurnMessage(session.ownEvents())
    if (message !== undefined) {
      throw new Error(`dream agent turn failed: ${message}`)
    }
  }

  private async drive(id: string, model: string | undefined): Promise<DreamRunSummary> {
    const startedAt = Date.now()
    const finish = (
      ok: boolean,
      error: string | null,
      scoring: DreamScoring | null,
      gitOutcomes: readonly VaultGitCommitOutcome[] = [],
    ): DreamRunSummary => {
      // Git fold (TASK-006): committed vaults ride the summary via
      // gitSummaryFold; the clause appears only when the pass committed.
      const gitNote = gitSummaryFold(gitOutcomes)
      const summary: DreamRunSummary = {
        id,
        startedAt,
        finishedAt: Date.now(),
        ok,
        notes: scoring?.notes ?? 0,
        bumped: scoring?.bumped ?? 0,
        degraded: scoring?.degraded ?? 0,
        archiveCandidates: scoring?.archiveCandidates ?? [],
        summary: ok
          ? `dreamed ${String(scoring?.notes ?? 0)} notes: ${String(scoring?.bumped ?? 0)} bumped, ${String(scoring?.degraded ?? 0)} degraded, ${String(scoring?.archiveCandidates?.length ?? 0)} flagged for archive review${gitNote}`
          : `dream run failed: ${error ?? 'unknown error'}`,
        error,
      }
      this.lastSummaryValue = summary
      this.state = 'idle'
      return summary
    }

    try {
      const plan = await this.plan()
      const gateway = this.deps.agentsGateway()
      if (gateway === undefined) {
        throw new DreamBlockedError('the agents service disappeared before the run could launch')
      }
      // Pre-Sync (PLAN-findings-ledger TASK-013): the plugin fetches the
      // shared memory git roots here, before the launch text composes, so
      // the agent never runs git. The manager seam never rejects; the
      // catch is the belt against a throwing dep (same reasoning as the
      // commitMemory belt below): no git answer may block or fail a
      // launch. Empty outcomes (git off) leave the launch text unchanged.
      let syncOutcomes: VaultGitFetchOutcome[] = []
      try {
        syncOutcomes = await this.deps.syncMemory()
      } catch (error: unknown) {
        this.deps.log(`dream ${id}: memory git fetch pass failed: ${describeError(error)}`)
      }
      const rootsLine = syncOutcomes.length === 0
        ? ''
        : `Memory git roots fetched by the plugin before this launch: ${syncOutcomes
          .map((outcome) => (outcome.fetched ? outcome.vault : `${outcome.vault} (fetch did not complete)`))
          .join(', ')}\n`
      const launchText = `${plan.prompt}\n---\n\n# Work plan for Step 1 of this run\n\n${plan.plan}\n\nVaults, budgets, and cluster detail above are authoritative; verify each candidate with memory_read before acting.\n${rootsLine}`
      const route = this.launchRoute(model)
      if (route === null) {
        // startRun's blockedReason already gates this; the host default
        // route is live, so re-check it at the moment of launch.
        throw new DreamBlockedError(NO_AGENT_MODEL_ROUTE)
      }
      // Delegation preset (PLAN-dream-delegation TASK-003): registered
      // lazily and best-effort right before the launch, so the host
      // registry holds the preset by the time agents.create composes the
      // agent. A parked true lets the launch setup below mount it; an
      // unavailable preset (absent seam, failed register) launches
      // preset-free exactly as today (Q3), and the call never throws.
      const presetReady = await this.ensureDelegationPreset()
      const handle = await gateway.create({
        sessionId: `${DREAM_SESSION_PREFIX}${id}`,
        agentOptions: route,
        // meta.cwd is durable header data the session boundary validates and
        // snapshots; without it the header has no cwd, the transcript lands
        // in the _no-cwd bucket, and inspectApiSession answers
        // session/not-found for every GUI open (PLAN-dream-meta-cwd). The
        // plugin dbPath is absolute by config contract, one deterministic
        // bucket, no fallback chain.
        meta: { cwd: this.deps.config.milvus.dbPath },
        // Launch setup (PLAN-dream-isolation TASK-002, PLAN-dream-
        // delegation TASK-004): the prompt-isolation section, then the
        // delegation preset mount when registered, compose in the same
        // creation-time scope before the first assembly, so the published
        // agent carries the empty complete section and the preset's tool
        // face (or neither, preset-free).
        setup: this.dreamLaunchSetup(presetReady),
      })
      try {
        // Identity (id + role) rides the payload because the host persists
        // the followup verbatim as the durable user/message record and the
        // cold load validates it (PLAN-dream-transcript-fix); the notice
        // source labels the launch as a plugin notice in the GUI.
        const noticeSummary = `dream ${id}: ${String(plan.candidates.length)} candidates, ${String(plan.stats.notes)} notes`
        handle.agent.followup({
          id: randomUUID(),
          role: 'user',
          content: [{ type: 'text', text: launchText }],
          source: {
            kind: 'plugin:obsidian-mem',
            form: 'notice',
            summary: noticeSummary.slice(0, DREAM_NOTICE_SUMMARY_MAX_CHARS),
          },
        })
        await handle.agent.whenIdle()
        // Inside the try, before the seed/stamp/post-pass: a failed turn
        // throws through the existing catch so nothing is recorded as
        // success (TASK-003).
        this.assertNoFailedTurn(id, handle.agent)
      } finally {
        await handle.dispose()
      }
      this.seedDreamsDiary(id)
      // Order load-bearing (ext): score against the PREVIOUS stamp, then
      // stamp lastDreamAt.
      const scoring = this.applyDreamScoring()
      this.setLastDream(Date.now())
      // Memory git commit (TASK-006): one closing pass over every shared
      // vault, after the stamp so plugin state is settled. The manager
      // never rejects and a disabled gate answers []; the catch is the
      // belt against a throwing dep, because the memory work landed and
      // ok stays true.
      let gitOutcomes: VaultGitCommitOutcome[] = []
      try {
        gitOutcomes = await this.deps.commitMemory(datedCommitMessage('dream'))
      } catch (error: unknown) {
        this.deps.log(`dream ${id}: memory git commit failed: ${describeError(error)}`)
      }
      // Budget rebaseline (PLAN-budget-rebaseline TASK-002): the ok path
      // zeroes the live per-session recall counters through the wired dep,
      // so the global budget window starts at this run. Failed paths never
      // reach here, so a dead agent never reopens the gate.
      this.deps.onRunSucceeded?.()
      this.deps.log(`dream ${id} done: ${String(scoring.bumped)} bumped, ${String(scoring.degraded)} degraded, ${String(scoring.archiveCandidates.length)} archive candidates`)
      return finish(true, null, scoring, gitOutcomes)
    } catch (error: unknown) {
      const message = describeError(error)
      this.deps.log(`dream ${id} failed: ${message}`)
      finish(false, message, null)
      throw error instanceof Error ? error : new Error(message)
    }
  }
}

// ---------------------------------------------------------------------------
// Plan shaping helpers (pure; exported pieces serve the tool and tests).

function rankCandidate(
  note: AuditedNote,
  mode: VaultMode,
  overBudget: boolean,
  lastDreamAt: number | null,
): DreamCandidate | null {
  if (note.meta === null || note.meta.archive === true) {
    return null
  }
  const reasons: string[] = []
  const last = note.meta.last_read_at ?? ''
  const readCount = note.meta.read_count ?? 0
  if (last === '' && readCount === 0) {
    reasons.push(REASON_NEVER_READ)
  } else if (last !== '' && lastDreamAt !== null && dayEnd(last) <= lastDreamAt) {
    reasons.push(REASON_UNREAD_SINCE_DREAM)
  }
  if (!note.flaggedNotRead && note.sizeBytes > NOTE_TIMELINE_BYTES) {
    reasons.push(REASON_OVERSIZED_TIMELINE)
  }
  if (overBudget && note.meta.type === SCOPE_GLOBAL) {
    reasons.push(REASON_GLOBAL_OVER_BUDGET)
  }
  if (reasons.length === 0) {
    return null
  }
  return {
    path: note.path,
    vaultPath: note.vaultPath,
    rel: note.rel,
    mode,
    reasons,
    readCount,
    lastReadAt: last,
    sizeBytes: note.sizeBytes,
  }
}

function candidateScore(candidate: DreamCandidate): number {
  return candidate.reasons.reduce((sum, reason) => sum + (CANDIDATE_WEIGHTS[reason] ?? 0), 0)
}

function renderPlanText(input: {
  chosen: readonly DreamCandidate[]
  clusters: readonly (readonly string[])[]
  budget: GlobalBudgetReport
  skipped: readonly string[]
}): string {
  const lines: string[] = []
  let step = 0
  const next = (): string => {
    step += 1
    return `${String(step)}.`
  }
  const clustered = new Set(input.clusters.flat())
  if (input.chosen.length === 0 && input.clusters.length === 0 && !input.budget.overBudget) {
    return 'No candidates found: the store needs no compaction work this run.'
  }
  for (const cluster of input.clusters) {
    const [survivor, ...losers] = cluster
    for (const loser of losers) {
      lines.push(`${next()} Merge near-duplicate: memory_read ${String(survivor)} and ${loser}; write the merged note to ${String(survivor)} via memory_write, then memory_write ${loser} with archive=true.`)
    }
  }
  for (const candidate of input.chosen) {
    if (candidate.reasons.includes(REASON_OVERSIZED_TIMELINE) && !clustered.has(candidate.path)) {
      lines.push(`${next()} Split timeline ${candidate.path}: keep the conclusion in it and move the history into a ${candidate.path.replace(/\.md$/, '')}${ARCHIVE_HISTORY_SUFFIX} note at the vault root (reserved, never indexed).`)
    }
  }
  for (const candidate of input.chosen) {
    if (candidate.reasons.includes(REASON_GLOBAL_OVER_BUDGET)) {
      lines.push(`${next()} Compact global note ${candidate.path}: it injects into every session; tighten it to a conclusion pointer.`)
    }
  }
  for (const candidate of input.chosen) {
    const review = candidate.reasons.filter((reason) => STALE_REASONS.includes(reason))
    if (review.length === 0 || clustered.has(candidate.path)) {
      continue
    }
    const action = candidate.mode === VAULT_MODE_SHARED
      ? 'verify it with memory_read; correct it or set archive=true when it no longer holds'
      : 'its vault is read-only: raise the review with the user instead of editing'
    lines.push(`${next()} Review (${candidate.reasons.join(', ')}): ${candidate.path}: ${action}.`)
  }
  // The budget section closes the plan: Budget B's numbers with the cycle
  // window they cover (PLAN-budget-split TASK-010), over-budget naming the
  // same remedy the audit carries, under-budget naming the headroom.
  const usage = budgetCycleUsage(input.budget.usedTokens, input.budget.budgetTokens)
  if (input.budget.overBudget) {
    if (budgetProtectedOnly(input.budget)) {
      lines.push(`${next()} Global memory is over budget (${usage}), and every live global note is a vault global file the dreaming pass never compacts: compaction cannot help; with the user's approval, manually tighten ${input.budget.globalNotePaths.join(', ')} to reclaim budget.`)
    } else {
      lines.push(`${next()} Global memory is over budget (${usage}). ${String(input.budget.globalNoteCount)} live global notes inject; as the lighter remedy, compact just these notes, least-read first: ${input.budget.compactableGlobalNotePaths.join(', ')}; ${MANUAL_COMPACTION_RECIPE}; ${MANUAL_COMPACTION_APPROVAL}. ${DREAM_RUN_SUGGESTION}`)
    }
  } else {
    lines.push(`${next()} Global budget headroom: ${String(input.budget.globalNoteCount)} live global notes, ${usage}.`)
  }
  for (const skip of input.skipped) {
    lines.push(`${next()} Skipped check: ${skip}.`)
  }
  return lines.join('\n')
}

/** RenderPromptTunables substitutes the {{PLACEHOLDER}}s from live config. */
export function renderPromptTunables(template: string, config: ResolvedObsidianMemConfig): string {
  return template
    .replaceAll('{{NOTE_TIMELINE_BYTES}}', String(NOTE_TIMELINE_BYTES))
    .replaceAll('{{ARCHIVE_HISTORY_SUFFIX}}', ARCHIVE_HISTORY_SUFFIX)
    .replaceAll('{{GLOBAL_MEMORY_TOKENS}}', String(config.budgets.globalMemoryTokens))
    .replaceAll('{{NEAR_DUPLICATE_THRESHOLD}}', String(config.dreaming.nearDuplicateThreshold))
    .replaceAll('{{CHURN_THRESHOLD_PERCENT}}', String(config.git.churnThresholdPercent))
    .replaceAll('{{CHURN_WINDOW_COMMITS}}', String(config.git.churnWindowCommits))
}

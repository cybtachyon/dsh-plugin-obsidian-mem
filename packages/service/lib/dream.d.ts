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
import type { MemoryGitBranchFact, VaultMode } from '../../core/lib/index.js';
import type { ResolvedObsidianMemConfig } from './config.js';
import type { DreamAgentPresetDefinition, DreamAgentPresetsGateway, DreamAgentPromptScope, DreamAgentsGateway } from './dream-gateways.js';
import type { VaultGitCommitOutcome, VaultGitFetchOutcome } from './vault-git.js';
import type { GlobalBudgetReport, VaultInventory } from './audit.js';
import type { GlobalMemoryIndex, ServiceFs } from './service.js';
/**
 * DEFAULT_DREAM_PROMPT seeds `<dbDir>/dream-prompt.md` once. The seeded
 * file keeps the `{{...}}` tunable placeholders; every load renders them
 * from the CURRENT resolved config, so user edits survive and tunables
 * follow config changes (ext seed-once + render-on-load pattern). It ships
 * as a TS constant because installs carry build output (lib), not source
 * assets.
 */
export declare const DEFAULT_DREAM_PROMPT = "# Obsidian Mem: dreaming protocol\n\nYou are the dreaming agent for the user's shared memory vaults. Work only\nthrough the memory tools: open notes with memory_read, write with\nmemory_write (never raw shell or file tools), and never delete a note:\nretire it by writing it back with archive=true.\n\nGround rules:\n - Resolve contradictions toward the newer, more relevant memory; fold the\n   older information into the surviving note as background.\n - Merge near-duplicate notes: keep the richer note, move every unique fact\n   into it, then archive=true on the others.\n - A note larger than {{NOTE_TIMELINE_BYTES}} bytes is a timeline: keep the\n   conclusion in the note and move the history into a note named after it\n   with the suffix {{ARCHIVE_HISTORY_SUFFIX}} at the vault root (reserved,\n   never indexed).\n - Never change the frontmatter fields read_count or last_read_at; the\n   plugin scores relevancy deterministically after this run.\n - After each step, append a dated section \"## <YYYY-MM-DD> Step <N>: <step\n   name>\" to `DREAMS.md` in the first shared vault's .obsidian-mem/metadata/\n   directory.\n   Maintain it with `memory_dream` instead of file tools: read it with\n   `operation: 'log_read'`, add a section with `operation:\n   'log_append'` and `contents`, and rewrite the whole log with\n   `operation: 'log_edit'` and `contents` only after a `log_read`.\n   The diary is a plain file log: never treat it as a memory note and\n   never write a memory note into it.\n\n## Step 0: Pre-Sync\n\nThe plugin ran `git fetch` on each memory git root it manages (the\nlaunch text names them) before this launch: Pre-Sync is already done.\nYou never run git, shell, or file tools for Pre-Sync. Merging and\npulling are the plugin's and the user's work, never this run's. When a\nrepository looks behind, or a merge looks open, proceed to Step 1\nanyway and record the doubt in the diary. Never edit a memory while a\nmerge is open.\n\n## Step 1: Post-Cognition\n\nLight sleep.\nSort, rewrite, and tidy the store using this process for each file in the\nwork plan below:\n\n1. Re-sort: move data to where it is most relevant. A memory\n   may be coalesced from several files into one, or split apart for cleaner\n   relevancy.\n2. Re-title: each memory index_title phrased as the reader's next action.\n   Write the primary, most-unique verb keyword(s) for the topic, then the\n   remaining relevant title words.\n3. Review: Check memories for contradictions. Resolve cognitive dissonance\n   toward the newer, more relevant information; keep the older information\n   as background. Discard outdated, irrelevant, or dangling references.\n4. Distill: remove fluff language, keeping the core semantic principles and \n   abstract learnings.\n5. Tighten: Rewrite index_description to the recall hook that decides whether to\n   open the note and keep the body settled facts only.\n6. Make presentable: correct run-on sentences into short\n   statements, put line breaks between ideas, use white-space formatting\n   for complex ideas, and turn list-sentences into bulleted lists.\n7. Layer: when one topic holds a large number of memories,\n   place them in a subdirectory and add a topical overview pointer memory\n   that directs the reader to the subdirectory's index. Move archived notes\n   to the `archive` subdirectory.\n\n## Step 2: Cognitive Abstraction\n\nREM sleep.\nPressure-test each memory by simulating its use:\n\n1. Think of the memory in the most abstract manner possible.\n2. Imagine an example scenario that uses the memory together with the\n   memories most likely related to it. Re-add to the abstraction the\n   important details that affect its meaning.\n3. Use the `subagent` tool with a `prompt`: reason about the imagined scenario,\n   providing it only the scenario and the relevant abstractions. This\n   is a reasoning task and must not result in any changes to the file system.\n4. Compare the subagent's result from the `send_message` tool against the\n   original memory for semantic principles and learnings.\n5. Correct whatever that scenario exposes as wrong, vague, or stale, then\n   ensure the memory note covers lessons learned.\n\n## Step 3: Post-Cognition Re-run\n\nPost-cognition again: repeat Step 1 without the work plan;\nStep 2 churned the notes.\n\n## Step 4: Long-Term Memory, Bias, and Forgetting\n\nDeep sleep.\nSettle relevancy, surface stressors, and forget on purpose:\n\n1. Identify stressors: memories with high relevancy and consistent churn.\n   From git history, a stressor is a file edited in over\n   {{CHURN_THRESHOLD_PERCENT}}% of the last {{CHURN_WINDOW_COMMITS}}\n   commits. Annotate each stressor with a set of investigative questions\n   oriented toward reducing its future churn, and instruct future agents\n   to resolve them at the next memory edit.\n2. For each near-duplicate cluster, merge and archive the losers.\n3. Forget on positive evidence. For each stale or never-read candidate,\n   first name what fact would void it: a branch it awaits landing, or a\n   version or pin it names being superseded. Ask the plugin with\n   `memory_dream`: `operation: 'git_branches'` with the repo the note\n   names answers whether a branch has merged into `main`;\n   `operation: 'git_history'` with the same repo answers recent commit\n   subjects (add `path` for the file whose version or pin it pins),\n   where bumps appear. Set archive=true ONLY when the answer voids the\n   note: the awaited branch is merged, or the pinned version was\n   superseded. Never archive on absence of evidence: when the facts do\n   not void the claim, keep the note and record the abstention and the\n   missing evidence in the diary.\n\nGlobal memory injection budget: {{GLOBAL_MEMORY_TOKENS}} tokens.\nNear-duplicate cosine threshold: {{NEAR_DUPLICATE_THRESHOLD}}.\n\nProceed with Steps 0 - 4.\nHere is the work plan for Step 1:\n\n";
/** Default commit window a dream `git_history` facts read answers. */
export declare const GIT_HISTORY_DEFAULT_COUNT = 20;
/** Upper bound on the commit window a dream `git_history` facts read answers. */
export declare const GIT_HISTORY_MAX_COUNT = 100;
/**
 * One dreaming request; `plan` never calls a model, `run` launches one, the
 * three `log_*` operations maintain the DREAMS.md diary in place of the
 * file tools (PLAN-dream-log-ops), and the two `git_*` operations read
 * forgetting-evidence facts from a repo the request names (TASK-014).
 */
export interface DreamRequest {
    operation?: 'plan' | 'run' | 'log_edit' | 'log_read' | 'log_append' | 'git_history' | 'git_branches';
    /**
     * Per-run model override; empty counts as unset and falls through to
     * config dreaming.model, then the host default model. It never changes
     * the provider route, which only the host default supplies.
     */
    model?: string;
    /**
     * The string a `log_edit` writes as the whole dream log or a `log_append`
     * appends to it. Ignored by every other operation.
     */
    contents?: string;
    /**
     * The git repository a `git_history` or `git_branches` read answers
     * from: any path (absolute, or `~`-prefixed), not registry-scoped.
     * Ignored by every other operation.
     */
    repo?: string;
    /** `git_history`: narrow the subjects to commits touching this repo-relative path. */
    path?: string;
    /** `git_history`: how many commit subjects to read; the service clamps it. */
    count?: number;
    /** `git_branches`: answer for this one branch instead of listing them all. */
    branch?: string;
}
/** A note the plan proposes work for. */
export interface DreamCandidate {
    path: string;
    vaultPath: string;
    /** Vault-relative posix path: the vector lookup key (source_path). */
    rel: string;
    mode: VaultMode;
    reasons: string[];
    readCount: number;
    lastReadAt: string;
    sizeBytes: number;
}
/** The deterministic plan: prompt, ranked work, clusters, budget math. */
export interface DreamPlan {
    generatedAt: number;
    lastDreamAt: number | null;
    /** Current editable prompt, tunables rendered (what a run would send). */
    prompt: string;
    /** Numbered work plan text (also the run message's work section). */
    plan: string;
    candidates: DreamCandidate[];
    clusters: string[][];
    stats: {
        notes: number;
        globalNotes: number;
        oversized: number;
        staleOrUnread: number;
        totalBytes: number;
    };
    budget: GlobalBudgetReport;
    skipped: string[];
}
/** What one completed (or failed) run recorded for status and audit. */
export interface DreamRunSummary {
    id: string;
    startedAt: number;
    finishedAt: number;
    ok: boolean;
    notes: number;
    bumped: number;
    degraded: number;
    /** Flagged for the next review; the engine never archives by itself. */
    archiveCandidates: string[];
    /** One-line outcome, diary and status appropriate. */
    summary: string;
    error: string | null;
}
/** The immediate answer of a launched run; attach a swallowing catch. */
export interface DreamRunHandle {
    id: string;
    done: Promise<DreamRunSummary>;
}
/**
 * DreamGitHistoryFacts is the settled `git_history` answer (TASK-014):
 * recent commit subjects of a named repo, newest first. A failed read
 * answers the same shape with `error` naming the cause and no subjects;
 * the read never rejects and never adopts, inits, or writes anything.
 */
export interface DreamGitHistoryFacts {
    /** The expanded repo path the read ran at. */
    repo: string;
    /** The path filter, or null when the whole-repo log was read. */
    path: string | null;
    /** Commit subjects, newest first; empty on failure or no history. */
    subjects: string[];
    /** null on success; the settled failure cause otherwise. */
    error: string | null;
}
/**
 * DreamGitBranchFacts is the settled `git_branches` answer (TASK-014):
 * local branches with the merged-into-main fact. A failed read answers
 * the same shape with `error` naming the cause and no branches.
 */
export interface DreamGitBranchFacts {
    /** The expanded repo path the read ran at. */
    repo: string;
    /** The branch filter, or null when every local branch was listed. */
    branch: string | null;
    /** Branch facts, git's order; empty on failure or no branches. */
    branches: MemoryGitBranchFact[];
    /** null on success; the settled failure cause otherwise. */
    error: string | null;
}
/** The seam answer for any dream request, discriminated by operation. */
export type DreamEngineResult = {
    operation: 'plan';
    plan: DreamPlan;
} | {
    operation: 'run';
    id: string;
    done: Promise<DreamRunSummary>;
} | {
    operation: 'log_read';
    path: string;
    contents: string;
} | {
    operation: 'log_edit';
    path: string;
    message: string;
} | {
    operation: 'log_append';
    path: string;
    message: string;
} | {
    operation: 'git_history';
    facts: DreamGitHistoryFacts;
} | {
    operation: 'git_branches';
    facts: DreamGitBranchFacts;
};
/** Thrown when a second run arrives while one is in flight. */
export declare class DreamBusyError extends Error {
    constructor(message: string);
}
/** Thrown when no agents service exists to host the dream agent. */
export declare class DreamBlockedError extends Error {
    constructor(message: string);
}
/** Thrown by a log_edit that arrives with no preceding log_read (PLAN-dream-log-ops). */
export declare class DreamLogReadRequiredError extends Error {
    constructor(message: string);
}
/** Thrown by a log_edit whose recorded read no longer matches the bytes on disk. */
export declare class DreamLogStaleError extends Error {
    constructor(message: string);
}
/**
 * DreamAgentRoute is the provider/model pair that travels together from the
 * host default selection, through the launch resolver, into
 * `agents.create`. Either half may be unresolved until the pair is complete.
 */
export interface DreamAgentRoute {
    provider?: string;
    model?: string;
}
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
export declare function dreamPromptIsolationSetup(): (agentCtx: DreamAgentPromptScope) => void;
/**
 * DREAM_AGENT_PRESET_ID is the identity of the minimal delegation preset
 * this plugin declares for dream sessions (PLAN-dream-delegation Q1:
 * a dedicated preset rather than the deployment default, whose bash, fs,
 * todo, and workflow rows are against the prompt's "work only through the
 * memory tools" rule). Its appearance in the GUI preset roster is
 * accepted; the orchestrator registers and mounts it (TASK-003,
 * TASK-004).
 */
export declare const DREAM_AGENT_PRESET_ID = "obsidian-mem-dream";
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
export declare function dreamAgentPresetDefinition(): DreamAgentPresetDefinition;
/** A note the plan needs stored vectors for, keyed by absolute path. */
export interface DreamVectorTarget {
    path: string;
    vaultPath: string;
    rel: string;
}
/** Everything external is injected: no os, no cordis imports in the class. */
export interface DreamDeps {
    /** Plugin-owned file writes (prompt seed, stamp, sidecar, diary). */
    fs: ServiceFs;
    config: ResolvedObsidianMemConfig;
    /** Live note inventories from the audit enumeration (read-only seam). */
    inventories: () => VaultInventory[];
    globalIndex: () => GlobalMemoryIndex & {
        overBudget?: boolean;
    };
    /** Reflection gateway: undefined until an agents service mounts. */
    agentsGateway: () => DreamAgentsGateway | undefined;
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
    agentPresetsGateway?: () => DreamAgentPresetsGateway | undefined;
    /**
     * Host default provider/model route for spawned agents; undefined when
     * the host offers no default-model service. It is the only provider
     * source: model overrides never change the provider route.
     */
    defaultAgentOptions: () => DreamAgentRoute | undefined;
    /** Stored chunk vectors averaged per note; empty map when index cold. */
    noteVectors: (targets: readonly DreamVectorTarget[]) => Promise<Map<string, number[]>>;
    /**
     * CommitMemory records one git commit pass over every shared vault at
     * the end of the ok path (the service wires the VaultGitManager
     * commitAllShared seam; a disabled git gate answers the empty list). A
     * null hash means the vault tree was clean. The orchestrator catches
     * throws: git is the history book and can never flip a landed memory
     * run (PLAN-git-versioning TASK-006).
     */
    commitMemory: (message: string) => Promise<VaultGitCommitOutcome[]>;
    /**
     * SyncMemory runs the Pre-Sync fetch pass over every shared vault at
     * dream launch (the service wires the VaultGitManager fetchAllShared
     * seam; a disabled git gate answers the empty list). drive() awaits it
     * before composing the launch text, which names the per-vault outcomes,
     * so Step 0 Pre-Sync is a plugin fact the agent reads, never a command
     * it runs (PLAN-findings-ledger TASK-013). The seam never rejects and
     * its per-vault failures ride on: git can never block a launch.
     */
    syncMemory: () => Promise<VaultGitFetchOutcome[]>;
    /**
     * Fires on the ok path only, right after the lastDreamAt stamp: the
     * service wires it to the session registry's budget reset, so a
     * successful compaction rebaselines the global recall window
     * (PLAN-budget-rebaseline TASK-002). A failed run, a busy or blocked
     * throw, and `plan` never reach it.
     */
    onRunSucceeded?: () => void;
    log: (message: string) => void;
}
/**
 * DreamOrchestrator holds the ONE single-flight guard that converges the
 * tool, the settings-card button, and scheduled triggers (ext §2.6): the
 * state is armed synchronously before the first await of a run, so two
 * concurrent run requests cannot both slip through.
 */
export declare class DreamOrchestrator {
    private readonly deps;
    private state;
    private lastSummaryValue;
    private lastDreamLogRead;
    private delegationPreset;
    constructor(deps: DreamDeps);
    /** The summary of the most recent run, or null before the first. */
    get lastSummary(): DreamRunSummary | null;
    /** True while a run owns the guard. */
    get busy(): boolean;
    /**
     * Why no run can start at all (no agents gateway, or no provider/model
     * pair resolves from config plus the host default); null when ready.
     * The status-facing gate resolves without a per-run override (there is
     * no run at status time); drive re-checks the pair at launch with the
     * run's own override.
     */
    blockedReason(): string | null;
    /** Absolute path of the editable dream prompt (seeded on first use). */
    promptPath(): string;
    /** Editable prompt file content with tunables rendered for this config. */
    loadPrompt(): string;
    /** Last dream stamp (<dbDir>/state/state.json), null when never. */
    lastDreamAt(): number | null;
    /**
     * ReadDreamLog answers the DREAMS.md diary for auditing and arms the
     * log_edit guard with the hash of the returned contents. A missing log
     * answers '' and still arms the guard, so the edit that follows creates
     * the file (PLAN-dream-log-ops Q2).
     */
    readDreamLog(): {
        path: string;
        contents: string;
    };
    /**
     * AppendDreamLog adds contents to the diary separated by a newline,
     * creating the file and its parent dir when missing. No read guard: an
     * append is additive and never overwrites bytes it has not seen.
     */
    appendDreamLog(contents: string): {
        path: string;
        message: string;
    };
    /**
     * EditDreamLog replaces the whole diary with contents verbatim under the
     * read-before-write rule the edit and memory_write tools enforce: no
     * armed read throws DreamLogReadRequiredError; bytes that changed since
     * the armed read throw DreamLogStaleError and disarm the guard, so the
     * retry must read again. A successful write also disarms it.
     */
    editDreamLog(contents: string): {
        path: string;
        message: string;
    };
    /**
     * Plan is the deterministic analysis (no model call): ranked candidates
     * from read-staleness and bloat heuristics, near-duplicate clusters from
     * stored vectors when the index answers, and the global budget section
     * with its headroom math.
     */
    plan(): Promise<DreamPlan>;
    /**
     * StartRun arms the single-flight guard synchronously (before the first
     * await) and returns the {id, done} pair immediately; the caller attaches
     * a swallowing logging catch to done and never awaits it inline. `done`
     * rejects when the run failed; the summary is recorded either way.
     */
    startRun(options?: {
        model?: string;
    }): DreamRunHandle;
    private nearDuplicateThreshold;
    /**
     * LaunchRoute is the single home of the launch model rule: the
     * model is the first non-empty of the per-run override, config
     * dreaming.model, and the host default model (empty string counts as
     * unset); the provider comes only from the host default selection, so
     * model overrides never change the provider route. Returns the complete
     * provider/model pair, or null when either half is unresolved;
     * blockedReason and drive read the pair from here and nowhere else.
     */
    private launchRoute;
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
    private ensureDelegationPreset;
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
    private dreamLaunchSetup;
    /**
     * ApplyDreamScoring assembles the private DreamScoring state record in a
     * deterministic post-pass: relevancy is bumped to the target from
     * frontmatter read evidence newer than the PREVIOUS
     * stamp, tracked-but-unaccessed notes decay one step (floor 0), archive
     * candidates are flagged only, and only THEN is lastDreamAt stamped.
     */
    private applyDreamScoring;
    private setLastDream;
    private relevancyPath;
    private readRelevancy;
    private writeRelevancy;
    private dreamLogPath;
    private requireDreamLogPath;
    private seedDreamsDiary;
    private assertNoFailedTurn;
    private drive;
}
/** RenderPromptTunables substitutes the {{PLACEHOLDER}}s from live config. */
export declare function renderPromptTunables(template: string, config: ResolvedObsidianMemConfig): string;
//# sourceMappingURL=dream.d.ts.map

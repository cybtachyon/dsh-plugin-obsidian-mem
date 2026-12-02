/**
 * `ctx.obsidianMem`: the vault registry, embedder, Milvus-Lite lifecycle,
 * indexer manager, and hybrid search behind the memory_* tools.
 *
 * Export shape (verified against the installed @deepseek-ai/cordis 4.1.0):
 * a `Service`-class default export. cordis's Fiber runs
 * `new callback(ctx, config)` for class plugins (fiber.ts execute), reads
 * the static `Config` (a Standard-Schema) through the `internal/config`
 * waterfall, and publishes the seam from the `super(ctx, 'obsidianMem')`
 * call in the constructor. That is the engramory-ext §2.2 shape, so no
 * `apply(ctx, config)` fallback is needed; the patch rows'
 * `inject: ['obsidianMem']` resolve against this name.
 *
 * Activation discipline (Decision log "Lazy default vault"): construction
 * and `[Service.init]` touch no disk and spawn nothing. Everything below
 * `ensureMemoryAccess()` provisions once: the default vault and its
 * .INTENTS.md when no shared vault is configured, the Milvus dbDir, the
 * background uvx cache pre-warm (spawn mode), the launcher with the G13
 * generous readiness timeout, the long-lived client only after readiness
 * (G12), the collection (dim drift → rebuild → forced full reindex), and
 * the indexer background start. A failed Milvus start degrades to status
 * reports and typed IndexOfflineError from search, never a crash. The pass
 * is split (TASK-003): `ensureWriteAccess()` gates the write path on the
 * fast core half only and lets the Milvus/indexer stack boot in the
 * background, so the first memory_write of a process stays inside its tool
 * budget; every read-facing flow keeps awaiting the full pass.
 * @module dsh-plugin-obsidian-mem/service
 */
import { Service } from '@deepseek-ai/cordis';
import type { Context, Plugin } from '@deepseek-ai/cordis';
import type { MilvusClient } from '@zilliz/milvus2-sdk-node';
import type { GitRunner, NoteMeta, SessionRegistryView, VaultConfig, VaultMode } from '../../core/lib/index.js';
import type { CardEditableConfig, CardEditablePartial, ObsidianMemConfig, ResolvedObsidianMemConfig } from './config.js';
import type { AuditFs, AuditReport, AuditRequest } from './audit.js';
import type { DreamEngineResult, DreamRequest, DreamRunSummary } from './dream.js';
import type { Embedder } from './embedder.js';
import { IndexerManager } from './indexer.js';
import type { IndexerLike, IndexProgress } from './indexer.js';
import type { MilvusLauncherLike, MilvusLauncherOptions } from './milvus/launcher.js';
import type { ExactSectionRequest, MemorySearchResult, SearchRequest } from './search.js';
import { VaultGitManager } from './vault-git.js';
/** Seam name this service publishes; the patch rows inject this name. */
export declare const OBSIDIAN_MEM_SEAM = "obsidianMem";
/** File holding the card-managed vault additions under the state dir. */
export declare const VAULTS_FILE_NAME = "vaults.json";
/** File holding card settings overrides, anchored at the fixed core state dir. */
export declare const SETTINGS_FILE_NAME = "settings.json";
/** Milliseconds teardown waits for unsettled memory follow-ups before it proceeds (PLAN-async-writes Q3). */
export declare const TEARDOWN_FLUSH_TIMEOUT_MS = 60000;
/** Who registered a vault: the row config, the settings card, or lazy provisioning. */
export type VaultSource = 'settings' | 'card' | 'default';
/** A registered vault plus who registered it (the card's remove affordance). */
export interface VaultEntry extends VaultConfig {
    source: VaultSource;
}
/** One read-registry record: what the plugin last saw at this path. */
export interface ReadRegistryEntry {
    contentHash: string;
    mtimeMs: number;
    /** Epoch ms of the recorded read; TASK-033 staleness input. */
    at: number;
}
/** Result of {@link ObsidianMemService.read}. */
export interface ObsidianMemReadResult {
    path: string;
    meta: NoteMeta;
    /** Body sliced by the 1-based offset/limit window. */
    body: string;
    mode: VaultMode;
    /** False when a read-only vault made the read skip the stats write. */
    statsUpdated: boolean;
    offset: number;
    limit: number;
    totalLines: number;
    truncated: boolean;
}
/** Result of {@link ObsidianMemService.applyWrite}. */
export interface ObsidianMemWriteResult {
    path: string;
    created: boolean;
    vaultPath: string;
    /** Path relative to the vault root, e.g. `topic.md`. */
    relPath: string;
    /** The seam's advisory fold for this write ({@link writeAdvisoryWarnings}):
     * never a rejection, and shared by every applyWrite caller (TASK-012). */
    warnings: string[];
}
/**
 * GlobalMemoryIndex is one budget's view: the configured cap against what
 * the wired registry sums for that budget's channel (TASK-045; split in
 * PLAN-budget-split TASK-009). Two instances ship:
 * {@link ObsidianMemService.globalMemoryIndex} reports Budget B (the
 * turn-start channel of the current development cycle) and
 * {@link ObsidianMemService.recallSpendIndex} reports Budget A (every
 * recall injection across all four recall paths).
 */
export interface GlobalMemoryIndex {
    budgetTokens: number;
    /** Tokens the view's channel has injected for its window. */
    usedTokens: number;
    remainingTokens: number;
    /** True when usedTokens exceeds budgetTokens (strictly over). */
    overBudget: boolean;
}
/**
 * One shared vault's global memory file for TASK-014's pinned session-start
 * injection: the containing vault, the absolute resolved file path, and the
 * raw text as stored (no parsing, no offset windowing).
 */
export interface GlobalMemorySource {
    /** Absolute path of the shared vault that owns the file. */
    vaultPath: string;
    /** Absolute `<vault path>/<globalFile>` the content was read from. */
    path: string;
    /** Raw UTF-8 file text, verbatim. */
    content: string;
}
/** The seam's status answer; sync so the card can poll without provisioning. */
export interface ObsidianMemStatus {
    state: 'inactive' | 'provisioning' | 'ready' | 'degraded';
    /** The default-vault notice text while a provisioned default vault is in use. */
    notice: string | null;
    defaultVaultPath: string | null;
    vaults: VaultEntry[];
    vectorDim: number;
    model: {
        id: string;
        dtype: string;
    };
    milvus: {
        mode: 'spawn' | 'external';
        address: string | null;
        dbPath: string;
        version: string | null;
        degraded: boolean;
        error: string | null;
        readinessTimeoutMs: number;
    };
    indexer: IndexProgress | null;
    budgets: ResolvedObsidianMemConfig['budgets'];
    /**
     * Live readings of both budget meters taken at this poll (PLAN-budget-
     * split TASK-009), so the card shows the meters without an audit pass.
     */
    budgetUsage: {
        /** Budget A: all four recall paths since the last dream or restart. */
        recallSpend: GlobalMemoryIndex;
        /** Budget B: the turn-start channel of the current cycle. */
        turnStart: GlobalMemoryIndex;
    };
    dreaming: ResolvedObsidianMemConfig['dreaming'];
    /** DreamOrchestrator runtime view for the card Dreaming section. */
    dream: ObsidianMemDreamStatus;
}
/** ObsidianMemDreamStatus is the card-facing orchestrator state. */
export interface ObsidianMemDreamStatus {
    /** The single-flight guard: one run at a time, host-wide. */
    state: 'idle' | 'running';
    /** Why runs cannot start at all (no agents gateway); null when ready. */
    blocked: string | null;
    lastDreamAt: number | null;
    lastRun: DreamRunSummary | null;
}
/** Add-request for {@link ObsidianMemService.addVault}. */
export interface VaultAddRequest {
    path: string;
    mode?: string;
    /** Vault-root-relative global memory file; blank or omitted takes the layout default. */
    globalFile?: string;
}
/**
 * CardSettingsView is the Configuration pane's whole answer from
 * {@link ObsidianMemService.cardSettings}.
 */
export interface CardSettingsView {
    /** The persisted effective values the card edits and displays (paths home-expanded). */
    settings: CardEditableConfig;
    /** Exactly the whitelisted keys the card has set (the "custom" badges and per-key reset source). */
    overrides: CardEditablePartial;
    /** Whitelisted dot-paths whose persisted value differs from the in-process config (the "restart to apply" chips). */
    restartPending: string[];
}
/**
 * CardSettingsGetView is the GET /obsidian-mem/settings answer (TASK-015):
 * the persisted {@link CardSettingsView} plus the host's shipped `defaults`
 * slice, so the card renders its placeholder copy from data instead of
 * restating digits in the tracked bundle. POST/DELETE answers stay the bare
 * CardSettingsView.
 */
export interface CardSettingsGetView extends CardSettingsView {
    /** Every card-editable leaf at its shipped default, resolved for this home. */
    defaults: CardEditableConfig;
}
/** Patch accepted by {@link ObsidianMemService.updateCardSettings}. */
export interface CardSettingsPatch {
    /** Whitelisted leaves to store; values failing the config schema reject the whole patch. */
    set: CardEditablePartial;
    /** Whitelisted dot-paths to drop from the stored overrides, falling back to the profile row. */
    unset?: string[];
}
/**
 * ServiceFs is the seam the service itself touches disk through; tests
 * pass an in-memory tree, production gets the node:fs object below.
 */
export interface ServiceFs {
    exists(path: string): boolean;
    realpath(path: string): string;
    mkdirp(path: string): void;
    readFile(path: string): string | null;
    writeFile(path: string, contents: string): void;
    rename(from: string, to: string): void;
    unlink(path: string): void;
    stat(path: string): {
        mtimeMs: number;
    } | null;
}
/** nodeServiceFs as ServiceFs over node:fs. */
export declare const nodeServiceFs: ServiceFs;
/**
 * MemoryService is the ctx.obsidianMem slice the memory_* tools consume.
 * The tools package types its handlers against it; tests inject a fake of
 * the same shape. The class below carries the `implements` clause, so the
 * view lives with its only implementation (PLAN-explicit-interfaces
 * TASK-002, Q1: the interface follows the implementation's package).
 */
export interface MemoryService {
    /** Idempotent lazy provisioning; the trigger call returns the notice. */
    ensureMemoryAccess(): Promise<string | undefined>;
    /**
     * Write-path gate (TASK-003): awaits only the fast core provisioning and
     * boots the Milvus/indexer stack in the background; the trigger call
     * returns the notice.
     */
    ensureWriteAccess(): Promise<string | undefined>;
    listVaults(): VaultEntry[];
    read(absPath: string, options?: {
        offset?: number;
        limit?: number;
    }): Promise<ObsidianMemReadResult>;
    search(request: SearchRequest): Promise<MemorySearchResult[]>;
    readRecord(absPath: string): ReadRegistryEntry | undefined;
    applyWrite(path: string, meta: NoteMeta, body: string): Promise<ObsidianMemWriteResult>;
    /**
     * Narrow whole-file write of a shared vault's root `.INTENTS.md`
     * (PLAN-findings-ledger TASK-011): the verbatim body through the same
     * atomic writer and vault-git follow-up as applyWrite, skipping the note
     * parse/serialize, the read registry, and the advisory fold.
     */
    writeIntentsFile(path: string, contents: string): Promise<ObsidianMemWriteResult>;
    /** Read-only doctor pass (memory_audit); never provisions, never writes. */
    audit(request?: AuditRequest): Promise<AuditReport>;
    /**
     * Dream: `plan` answers the deterministic analysis; `run` answers
     * {id, done} once the single-flight guard is armed. Busy and blocked
     * arrive as DreamBusyError / DreamBlockedError.
     */
    dream(request?: DreamRequest): Promise<DreamEngineResult>;
    readonly config: {
        budgets: {
            searchTopK: number;
            readSectionTokens: number;
        };
    };
}
/**
 * MemoryEventsService is the ctx.obsidianMem slice the lifecycle hooks
 * consume. The events package types its installs against it; tests inject
 * a fake of the same shape. Declared with its implementation (TASK-002).
 */
export interface MemoryEventsService {
    /** Idempotent lazy provisioning; the trigger call returns the notice. */
    ensureMemoryAccess(): Promise<string | undefined>;
    listVaults(): VaultEntry[];
    /** Shared vaults' global memory files for TASK-014's pinned session-start injection. */
    globalMemorySources(): GlobalMemorySource[];
    search(request: SearchRequest): Promise<MemorySearchResult[]>;
    /** Exact-section recall for the Read intercept (TASK-042). */
    searchExactSections(request: ExactSectionRequest): Promise<MemorySearchResult[]>;
    /** Wires the events-owned SessionRegistry (TASK-040 seam). */
    setSessionRegistry(view: SessionRegistryView | null): void;
    /**
     * The dream orchestrator's live single-flight guard (PLAN-dream-isolation
     * TASK-006): true only while a dream run is in flight; false before the
     * engine exists. The launch-window half of the recall gate pairs it with
     * SessionRegistry.isDreamLaunch.
     */
    dreamRunBusy(): boolean;
    readonly config: {
        milvus: {
            dbPath: string;
        };
        budgets: {
            turnStartRecallTokens: number;
            globalMemoryTokens: number;
            recallSpendTokens: number;
            readSections: number;
            readSectionTokens: number;
            searchTopK: number;
            thinkShotsPerTurn: number;
        };
    };
}
/**
 * RouteService is the seam slice the `/obsidian-mem/*` routes call. The ui
 * package types its handlers against it; tests inject a fake of the same
 * shape. Declared with its implementation (TASK-002).
 */
export interface RouteService {
    status(): ObsidianMemStatus;
    listVaults(): VaultEntry[];
    addVault(request: VaultAddRequest): VaultEntry;
    removeVault(path: string): Promise<void>;
    cardSettings(): CardSettingsView;
    cardSettingsDefaults(): CardEditableConfig;
    updateCardSettings(patch: CardSettingsPatch): Promise<CardSettingsView>;
    resetCardSettings(): Promise<CardSettingsView>;
    audit(request?: AuditRequest): Promise<AuditReport>;
    dream(request?: DreamRequest): Promise<DreamEngineResult>;
    search(request: SearchRequest): Promise<MemorySearchResult[]>;
}
/** The test seams; production mounts without any of them. */
export interface ObsidianMemHooks {
    /** Home base for vault/db/state defaults and HostFacts.home; default os.homedir. */
    homedir?: () => string;
    /** Disk seam for everything the service itself reads/writes. */
    fs?: ServiceFs;
    /** Builds the launcher; default (options) => new MilvusLauncher(options). */
    launcherFactory?: (options: MilvusLauncherOptions) => MilvusLauncherLike;
    /** Long-lived client factory (G12: called only after readiness). */
    clientFactory?: (address: string) => Promise<MilvusClient>;
    /** Embedder seam; default createEmbedder from the resolved config. */
    embedder?: Embedder;
    /** Builds the per-vault indexer manager; default IndexerManager. */
    indexerFactory?: (options: ConstructorParameters<typeof IndexerManager>[0]) => IndexerLike;
    /**
     * uvx cache warm for spawn mode; called with the absolute path the
     * pre-warm resolution answered (TASK-008), never a bare name. Default a
     * detached `uvx ... --help`.
     */
    prewarm?: (command: string, args: readonly string[]) => void;
    /**
     * Node platform string ('linux' | 'win32' | 'darwin') for the whole
     * plugin; default process.platform. Classified once through core
     * hostPlatform() into the service's HostFacts record, which the uvx
     * pre-warm and the launcher both run on (TASK-009).
     */
    platform?: string;
    /**
     * Env behind the HostFacts record: the uvx pre-warm resolution probes it
     * (PATH, LOCALAPPDATA) and the launcher's children inherit it; default
     * process.env.
     */
    env?: NodeJS.ProcessEnv;
    /** Read-only fs the audit engine walks; default nodeAuditFs. */
    auditFs?: AuditFs;
    /**
     * git process boundary factory, one runner per vault root (the
     * VaultGitManager seam); default forks the real `git` binary at the root.
     */
    gitRunner?: (root: string) => GitRunner;
}
/**
 * ObsidianMemService is `ctx.obsidianMem`. Construction resolves config
 * (schema defaults applied, persisted card overrides merged over the row,
 * `~` expanded) and writes or spawns nothing; `ensureMemoryAccess()` runs
 * the one-time provisioning pass, and `ensureWriteAccess()` gates the write
 * path on its fast core half; every memory-facing method (read, write,
 * search, addVault persistence) routes through one of them or owns its
 * explicit disk effect.
 *
 * The three view interfaces above are the declared contract each consumer
 * package types against; the `implements` clause pins them to this class so
 * drift is a build error, not a runtime surprise (TASK-002).
 */
export declare class ObsidianMemService extends Service implements MemoryService, MemoryEventsService, RouteService {
    /** The plugin config schema every mounted row validates against. */
    static Config: NonNullable<Plugin.Base<ResolvedObsidianMemConfig>['Config']>;
    /** The resolved config: schema defaults plus home-expanded paths. */
    readonly config: ResolvedObsidianMemConfig;
    /**
     * The git seam over the SHARED vaults: adoption at provisioning and
     * addVault, per-vault serialized commits, and the read accessors the
     * audit reads. Constructing it starts nothing; every git move gates on
     * the LIVE config.git.enabled at call time, so a card flip applies to
     * the next call without any re-form step.
     */
    readonly vaultGit: VaultGitManager;
    private readonly rowConfig;
    private readonly fs;
    private readonly hostFacts;
    private readonly launcherFactory;
    private readonly clientFactory;
    private readonly indexerFactory;
    private readonly prewarm;
    private readonly auditFs;
    private readonly gitRunner;
    private dreamEngineValue;
    private readonly log;
    private registry;
    private sessionRegistryValue;
    private readonly readRegistry;
    private readonly pendingFollowUps;
    private access;
    private phase;
    private noticeText;
    private defaultVault;
    private launcher;
    private client;
    private milvusVersion;
    private milvusError;
    private embedderStore;
    private readonly embedderSeamProvided;
    private indexer;
    private teardownRegistered;
    private teardownPromise;
    private cardSettingsApplying;
    /**
     * @param ctx - the cordis context the seam mounts into.
     * @param config - the mounted row config; every field defaults, `{}` is complete.
     * @param hooks - the test seams; production passes none.
     */
    constructor(ctx: Context, config?: ObsidianMemConfig, hooks?: ObsidianMemHooks);
    /**
     * Cordis runs this after construction; the seam intentionally activates
     * inertly (Decision log: activation must stay side-effect free), so
     * provisioning lives behind ensureMemoryAccess, not here.
     */
    [Service.init](): void;
    /**
     * EnsureMemoryAccess is the idempotent lazy-provisioning seam every
     * read-facing flow rides (read, search, audit, dream, the event hooks).
     * The first caller runs the provisioning pass and receives the one-time
     * default-vault notice (when a default was provisioned); later and
     * concurrent callers await the same pass and get `undefined`. Both pass
     * halves are awaited: the answering call always has the index stack
     * settled (ready or degraded). A failed core pass clears the flight so
     * the next call may retry.
     */
    ensureMemoryAccess(): Promise<string | undefined>;
    /**
     * EnsureWriteAccess is the write-path provisioning gate (TASK-003): it
     * awaits only the core pass (default-vault provisioning, dirs, git
     * adoption, uvx pre-warm — all fast local fs/git work) and lets the
     * Milvus/indexer stack boot in the background, so the FIRST memory_write
     * in a process stays inside the 10 000 ms tool budget even while a cold
     * milvus-lite start runs into minutes. The one-time notice goes to the
     * triggering call. While the stack is still coming up after the core
     * landed, status reports `'provisioning'` (the honest in-between). A
     * failed core pass clears the flight for a retry, exactly as in
     * {@link ensureMemoryAccess}.
     */
    ensureWriteAccess(): Promise<string | undefined>;
    private settlePass;
    private beginProvisioning;
    /** ListVaults returns the live registry; it never provisions. */
    listVaults(): VaultEntry[];
    /**
     * GlobalMemorySources answers every shared vault's global memory file
     * (TASK-014): `<vault path>/<globalFile>` read as raw text, in registry
     * order. Read-only vaults are excluded. A missing or unreadable file is
     * skipped with a debug log, never a throw, and nothing is provisioned.
     * The read bypasses the read registry and never bumps note read stats;
     * the joined path is refused when it lands outside the vault, a belt over
     * the config/addVault shape validation that already refuses absolute and
     * `..` forms (core globalFilePath, shared with the TASK-015 dream
     * protection).
     */
    globalMemorySources(): GlobalMemorySource[];
    /**
     * AddVault registers a card-side vault: duplicates are refused with the
     * current registration named before any disk touch, then `shared` paths
     * are created (root + `.obsidian-mem/metadata/`) and `read-only` paths
     * must already exist, and settings-managed paths cannot be shadowed.
     * `globalFile` is resolved through core resolveGlobalFile (blank or
     * omitted → the layout default) and refused when it is absolute or climbs
     * with `..`. New card vaults persist to <stateDir>/vaults.json atomically.
     */
    addVault(request: VaultAddRequest): VaultEntry;
    /**
     * CommitRegistryMutation is the ONE card-registry mutation seam: apply
     * the change to the live registry, rewrite vaults.json, and re-form the
     * indexer, so add and remove cannot fork the persist/restart pair. The
     * provision-time default-vault push is the deliberate exception: it is
     * never persisted, and provisioning owns its own indexer start.
     */
    private commitRegistryMutation;
    /**
     * RemoveVault drops a card-added vault: its chunks are deleted from the
     * collection by the vault filter (when the index is live), its
     * read-registry entries and vaults.json record go, and the indexer
     * re-forms without it. Settings-configured and auto-provisioned default
     * vaults refuse with the actionable place to remove them.
     */
    removeVault(path: string): Promise<void>;
    /**
     * Read returns a note's meta plus a 1-based line slice of its body, and
     * updates the frontmatter read stats (read_count +1, last_read_at=today)
     * for shared vaults via the raw-preserving serializer; read-only vaults
     * skip the stats write and answer statsUpdated: false. Every read
     * records {contentHash, mtimeMs, at} in the read registry for the
     * memory_write staleness guard (TASK-033). A shared-vault stats bump
     * rides a tracked follow-up that commits it on the vault's git lane
     * under a `read_stats <relPath>` subject (TASK-020), so the working
     * tree settles clean; the commit earns no churn credit and never
     * unwinds the read.
     */
    read(absPath: string, options?: {
        offset?: number;
        limit?: number;
    }): Promise<ObsidianMemReadResult>;
    /**
     * ApplyWrite is the single note-write primitive: it rejects invalid meta
     * first (core validateMeta errors throw before any provisioning or disk
     * touch, PLAN-findings-ledger TASK-005), merges the parsed frontmatter of
     * an existing file back in before serializing (TASK-025 carry-over #1:
     * serializeNote renders the modelled keys only, so
     * keywords/trigger_extensions and every other un-modelled author key would
     * otherwise be silently dropped on rewrite), writes atomically, and
     * updates the read registry. The returned value confirms the note file
     * landed on disk; it carries no promise about the slow bookkeeping. The
     * reindex and the one git commit per successful write (Q3: no debounce)
     * settle asynchronously on two INDEPENDENT tracked follow-up chains, so a
     * slow embed never delays a commit; vault-internal order stays owned by
     * VaultIndexer.enqueueOp and the VaultGitManager per-vault lane, and
     * commitAllShared (the dream end seam) enqueues onto the git lane behind
     * pending per-write commits. Read-only vaults refuse. A follow-up failure
     * is warn-logged and never unwinds the write; flushWriteFollowUps awaits
     * the chains for tests and teardown. The provisioning gate is
     * {@link ensureWriteAccess}: only the core pass is awaited, so a cold
     * index-stack boot never lands inside the write's latency envelope. The
     * success value carries the seam's advisory fold ({@link
     * writeAdvisoryWarnings}) on `warnings`, so every caller shares the
     * discipline guards without owning any predicate (TASK-012). The
     * path-scoping, staleness, and read-only guard conversation lives in the
     * memory_write tool (TASK-033).
     */
    applyWrite(path: string, meta: NoteMeta, body: string): Promise<ObsidianMemWriteResult>;
    /**
     * ResolveSharedWriteTarget is the gate both write seams open with: it
     * awaits the {@link ensureWriteAccess} pass, expands `~`, and refuses a
     * target outside a registered SHARED vault. `label` names the seam in
     * the refusals ("write", "intents write"); the throws are the seam's
     * documented hard failures, the guard conversation living in the tool.
     */
    private resolveSharedWriteTarget;
    /**
     * CommitWriteFollowUp fires the one vault-git commit a confirmed write
     * owes: subject `memory_write <relPath>` on the vault's serial lane,
     * tracked until it settles. applyWrite and writeIntentsFile share it.
     */
    private commitWriteFollowUp;
    /**
     * WriteIntentsFile is the narrow whole-file seam for a shared vault's
     * root `.INTENTS.md` (PLAN-findings-ledger TASK-011, F15): the completion
     * checkpoint edits the intent markers, memory_read refuses to read
     * reserved protocol files, and the file carries plain text, not the
     * modelled keys, so the note serializer must never touch it. `contents`
     * is the whole file and lands byte-verbatim through the same private
     * writeAtomic applyWrite rides; the read registry, the indexer, and the
     * advisory fold stay untouched (`warnings` is always empty). Containment,
     * shared-mode, and the root-name check refuse every other target; one
     * `memory_write <relPath>` vault-git commit rides the same tracked
     * follow-up chain.
     */
    writeIntentsFile(path: string, contents: string): Promise<ObsidianMemWriteResult>;
    /**
     * TrackFollowUp retains one fired write or read follow-up until it
     * settles: the handle removes itself from the pending set and a
     * rejection is warn-logged here, so a chain never rejects unobserved and
     * never wedges flushWriteFollowUps.
     * @param followUp - the chain's promise; its value is not used.
     */
    private trackFollowUp;
    /**
     * FlushWriteFollowUps awaits every tracked write and read follow-up
     * chain, re-checking until the pending set drains; it answers resolved
     * when nothing is pending. Callers that must observe a write's indexing
     * or commit (tests, the bounded TASK-002 teardown) ride this.
     */
    flushWriteFollowUps(): Promise<void>;
    /**
     * Search routes through ensureMemoryAccess and the shared hybridSearch
     * pipeline; an offline or crashed index answers with the typed
     * IndexOfflineError callers degrade quietly on, never a hang or crash.
     */
    search(request: SearchRequest): Promise<MemorySearchResult[]>;
    /**
     * SearchExactSections routes the Read intercept (TASK-042) through
     * ensureMemoryAccess and the shared exact-section pipeline, with the same
     * offline discipline as `search` (typed IndexOfflineError, never a hang).
     */
    searchExactSections(request: ExactSectionRequest): Promise<MemorySearchResult[]>;
    private searchClient;
    /** Status answers the card and audit, reading the persisted registry
     * through the read-only loadRegistry seam; it never provisions. */
    status(): ObsidianMemStatus;
    private dreamStatus;
    /**
     * CardSettings answers the Configuration pane without ever provisioning:
     * `settings` are the persisted effective values (the profile row merged
     * with settings.json and home-expanded, so a pending milvus.dbPath
     * displays the path the next host start will use), `overrides` are
     * exactly the whitelisted keys the card has set, and `restartPending`
     * names the whitelisted dot-paths whose persisted value the running
     * config has not caught up with. A hand-edited stored value that fails
     * schema validation is kept out of the view (the running values stand
     * in), mirroring the boot fallback.
     */
    cardSettings(): CardSettingsView;
    /**
     * CardSettingsDefaults answers every card-editable leaf at its shipped
     * default for this host's home: the `defaults` slice the GET settings
     * route carries (TASK-015). It reads the config module's default tables,
     * never settings.json: card overrides move the effective `settings`,
     * never the shipped defaults the placeholders describe.
     */
    cardSettingsDefaults(): CardEditableConfig;
    /**
     * UpdateCardSettings applies a whitelisted settings patch. `set` paths
     * outside CARD_SETTINGS_KEYS, `unset` paths that are not whitelisted
     * leaves, values failing the full config schema (deep-merged into a draft
     * of the effective config), and a call racing an apply still in flight
     * (one apply runs at a time) all REJECT with the joined messages for the
     * route to map to 400; nothing persists on a rejected patch. The merged
     * overrides record is written atomically, a persisted milvus.dbPath move
     * carries the current vaults.json into the new state dir best-effort, and
     * the live-apply escalation (TASK-004) swaps the running config and
     * re-forms the subsystems with the smallest safe escalation. The promise
     * answers the fresh view; an escalation failure rejects with the previous
     * config values left applied, so the persisted delta reports itself as
     * restartPending. It never provisions.
     */
    updateCardSettings(patch: CardSettingsPatch): Promise<CardSettingsView>;
    /**
     * ResetCardSettings ("Reset all to profile settings") clears every
     * stored override: the file keeps its version stamp with an empty
     * overrides object, a dbPath the overrides had moved goes back to the
     * row's state dir via the vaults.json carry, the escalation re-applies
     * toward the row values, and the fresh view answers. Same rejection
     * behavior as {@link ObsidianMemService.updateCardSettings}.
     */
    resetCardSettings(): Promise<CardSettingsView>;
    /**
     * GlobalMemoryIndex is Budget B's view (PLAN-budget-split TASK-009): the
     * `budgets.globalMemoryTokens` cap against the turn-start-channel tokens
     * the wired {@link ObsidianMemService.sessionRegistry} sums for the
     * current development cycle. Report-only: nothing suppresses memory on
     * this budget. Before the events row wires a registry the view reports
     * zero use.
     */
    globalMemoryIndex(): GlobalMemoryIndex;
    /**
     * RecallSpendIndex is Budget A's view (PLAN-budget-split TASK-009): the
     * `budgets.recallSpendTokens` cap against every recall token the wired
     * registry sums across all four recall paths, measured on the window of
     * the live counters since the last successful dream or host restart.
     * Before the events row wires a registry the view reports zero use.
     */
    recallSpendIndex(): GlobalMemoryIndex;
    /**
     * SetSessionRegistry wires the events-owned SessionRegistry (TASK-040
     * seam change): the events package constructs and owns the registry, the
     * service just holds the reference so TASK-045's global budget accounting
     * can read session usage without importing events. Passing null unwires
     * (the events row unloading).
     */
    setSessionRegistry(registry: SessionRegistryView | null): void;
    /** SessionRegistry is the events-wired registry, or null before it mounts. */
    get sessionRegistry(): SessionRegistryView | null;
    /**
     * Audit drives the read-only doctor pass (TASK-034). It never provisions
     * and never writes: the registry comes from the sync read path, the
     * filesystem walk goes through the read-only AuditFs seam, a live
     * collection is contacted only through one probe (describe + statistics)
     * when the index already reports ready, and the git facts come from
     * {@link ObsidianMemService.gitAuditFacts} (log/status reads only,
     * never adoption).
     */
    audit(request?: AuditRequest): Promise<AuditReport>;
    private gitAuditFacts;
    private probeCollection;
    /**
     * Dream drives the compaction orchestrator (TASK-035). `plan` answers the
     * deterministic analysis; `run` arms the single-flight guard, launches a
     * dedicated dream agent through the reflection gateway `ctx.get('agents')`
     * (never a typed agents import), and answers {id, done} immediately: the
     * CALLER attaches a swallowing logging catch to done and never awaits it
     * inline. The three log operations maintain the DREAMS.md diary in place
     * of the file tools (PLAN-dream-log-ops): `log_read` answers
     * {path, contents} and arms the edit guard, while `log_edit` and
     * `log_append` write `request.contents` and answer {path, message}. Busy
     * and blocked arrive as DreamBusyError / DreamBlockedError, and an
     * unguarded or stale `log_edit` as DreamLogReadRequiredError /
     * DreamLogStaleError; the tool maps them to their kind values. The two
     * git facts operations (PLAN-findings-ledger TASK-014) never touch the
     * orchestrator: they answer settled {@link DreamGitHistoryFacts} /
     * {@link DreamGitBranchFacts} reads of a repo the request names.
     */
    dream(request?: DreamRequest): Promise<DreamEngineResult>;
    /**
     * GitHistoryFacts answers operation `git_history`: the newest commit
     * subjects of a named repo, narrowed to commits touching
     * `request.path` when the request names one.
     */
    private gitHistoryFacts;
    /**
     * GitBranchFacts answers operation `git_branches`: the named repo's
     * local branches with the merged-into-main fact, narrowed to
     * `request.branch` when the request names one (an awaited branch that
     * answers nothing never landed locally).
     */
    private gitBranchFacts;
    /**
     * DreamGitRepo validates and expands the `repo` param the two facts
     * reads share: non-empty and absolute, or `~`-prefixed (expanded
     * against home). A bare relative path is refused, never resolved
     * against a home or cwd: the note must carry the repo path itself.
     * Null when nothing readable was named.
     */
    private dreamGitRepo;
    /**
     * DreamRunBusy answers the orchestrator's live single-flight guard for
     * the events launch-window recall gate (PLAN-dream-isolation TASK-006).
     * It reads the private field directly (never {@link
     * ObsidianMemService.dreamEngine}), so answering the hot recall path
     * never constructs the orchestrator; false before any dream call.
     */
    dreamRunBusy(): boolean;
    private dreamEngine;
    private fetchNoteVectors;
    /**
     * ReadRecord answers the write-staleness guard (TASK-033): what the
     * plugin last saw at this path through read/applyWrite, or undefined
     * when the plugin never touched it.
     */
    readRecord(absPath: string): ReadRegistryEntry | undefined;
    /**
     * Stop tears effects down once: pending write and read follow-ups get up
     * to TEARDOWN_FLUSH_TIMEOUT_MS to drain (on timeout it warns and
     * proceeds), then indexers stop, the child dies, the client closes.
     */
    stop(): Promise<void>;
    private provisionCore;
    private startIndexStack;
    private loadRegistry;
    private provisionedDefaultPath;
    private defaultVaultEntry;
    private readVaultsFile;
    private persistVaultsFile;
    /**
     * ApplySettingsOverrides merges the whitelisted card overrides from
     * settings.json over the validated row config, card winning per leaf key
     * (the card edit is the newer user intent). A merged value that fails
     * schema re-validation (hand-edited junk) falls back to the row-only
     * config with a warn: a bad settings file costs its own edits, never the
     * boot. Runs before resolveServiceConfig.
     */
    private applySettingsOverrides;
    private readSettingsOverrides;
    private commitCardSettings;
    private applyCardSettings;
    private effectiveCardSettings;
    private persistSettingsOverrides;
    private copyVaultsFileToStateDir;
    private escalateCardSettings;
    private writeAtomic;
    private stateDirPath;
    private vaultsFilePath;
    private settingsDirPath;
    private settingsFilePath;
    private vaultFs;
    private canonicalize;
    private duplicateVaultMessage;
    private getEmbedder;
    private buildIndexer;
    private restartIndexer;
    private dropVaultStateFiles;
    private dropVaultChunks;
    private modeForVaultValue;
    private registerTeardown;
    private teardown;
    /**
     * BoundedFollowUpFlush drains the tracked memory follow-ups (write and
     * read chains) before the indexer stops and the Milvus client dies, so a
     * settled insert is not unwound mid-flight on shutdown. The drain itself
     * can hang forever (a never-settling chain keeps flushWriteFollowUps
     * looping), so the TEARDOWN_FLUSH_TIMEOUT_MS cap is external: a
     * Promise.race against an unref'd timer. On cap or a flush rejection it
     * warns and returns; the lane keeps running, and the next start's
     * state-file diff re-dirties whatever did not land, so dropping is safe
     * (PLAN-async-writes Q3).
     */
    private boundedFollowUpFlush;
}
/**
 * WithObsidianMemHooks returns a mountable row class whose constructor
 * pre-binds {@link ObsidianMemHooks} to the seam parameter. cordis only ever
 * calls `new callback(ctx, config)` (Fiber._runner.execute), so a hooks-aware
 * mount needs the seam bound at the constructor; this is that binding, not a
 * second construction path. The returned class inherits the static Config and
 * inject entries and publishes the same `obsidianMem` seam, so `ctx.plugin()`
 * activation behaves exactly as with the bare class. Tests and non-default
 * hosts (an embedder redirecting home/state/db defaults into a scratch dir)
 * are the intended users; production bundle rows mount the class itself.
 *
 * @param hooks - the seams to bind; each keeps its own default when omitted.
 */
export declare function withObsidianMemHooks(hooks: ObsidianMemHooks): typeof ObsidianMemService;
//# sourceMappingURL=service.d.ts.map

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

import { spawn } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { homedir as osHomedir } from 'node:os'
import { dirname, isAbsolute, join, relative } from 'node:path'
import { Service } from '@deepseek-ai/cordis'
import type { Context, Plugin } from '@deepseek-ai/cordis'
import type { MilvusClient } from '@zilliz/milvus2-sdk-node'

import {
  classifyPath,
  contentHash,
  createGitRunner,
  datedCommitMessage,
  dbStateDir,
  defaultVaultPath,
  firstSharedVault,
  formatLocalDate,
  globalFilePath,
  GLOBAL_MEMORY_FILE_DEFAULT,
  hostPlatform,
  INTENTS_FILE,
  isOverGlobalBudget,
  isReservedVaultFile,
  isRootIntentsFile,
  isVaultMode,
  metadataDir,
  MemoryGit,
  MILVUS_COLLECTION,
  MILVUS_FIELDS,
  modelCacheDir,
  parseNote,
  provisionDefaultVault,
  READ_STATS_SUBJECT_CLASS,
  resolveGlobalFile,
  resolveVaults,
  seedIntentsFile,
  serializeNoteWithRaw,
  stateDir,
  validateMeta,
  VAULT_MODE_SHARED,
  VAULT_MODES,
  WRITE_SUBJECT_CLASS,
} from '../../core/lib/index.js'
import type {
  ClassifiedPath,
  FsProbe,
  GitRunner,
  NoteMeta,
  SessionRegistryView,
  VaultConfig,
  VaultFs,
  VaultMode,
} from '../../core/lib/index.js'
import {
  CARD_SETTINGS_KEYS,
  expandHomePath,
  globalFileShapeIssue,
  isRecord,
  ObsidianMemConfigSchema,
  resolveServiceConfig,
  UNKNOWN_CONFIG_KEYS,
  validateObsidianMemConfig,
  vaultKey,
} from './config.js'
import type {
  CardEditableConfig,
  CardEditablePartial,
  ObsidianMemConfig,
  ResolvedObsidianMemConfig,
} from './config.js'
import {
  cardDefaultsSlice,
  cardEditableSlice,
  differingCardSettingsPaths,
  filterCardSettingsTree,
  mergeCardSettingsPatch,
  removeCardSettingsPath,
  validateMergedCardSettings,
} from './card-settings.js'
import { inventoryVault, nodeAuditFs, runStoreAudit } from './audit.js'
import type { AuditFs, AuditGitFacts, AuditReport, AuditRequest, CollectionProbeResult, VaultInventory } from './audit.js'
import { DreamOrchestrator, GIT_HISTORY_DEFAULT_COUNT, GIT_HISTORY_MAX_COUNT } from './dream.js'
import type { DreamEngineResult, DreamGitBranchFacts, DreamGitHistoryFacts, DreamRequest, DreamRunSummary, DreamVectorTarget } from './dream.js'
import type { DreamAgentPresetsGateway, DreamAgentsGateway, DreamDefaultModelGateway } from './dream-gateways.js'
import { createEmbedder } from './embedder.js'
import type { Embedder } from './embedder.js'
import { describeError } from './errors.js'
import type { HostFacts } from './host-facts.js'
import { indexStatePath, IndexerManager, STATE_FILE_TMP_SUFFIX } from './indexer.js'
import type { IndexerLike, IndexProgress } from './indexer.js'
import { readyMilvusClient } from './milvus/client.js'
import type { IndexWriter } from './milvus/client.js'
import { MILVUS_LITE_VERSION, MilvusLauncher } from './milvus/launcher.js'
import type { MilvusLauncherLike, MilvusLauncherOptions } from './milvus/launcher.js'
import { assertOk } from './milvus/ok.js'
import { ensureCollection, rebuildCollection, storedDenseDim } from './milvus/schema.js'
import { resolveUvx } from './milvus/uv.js'
import { hybridSearch, IndexOfflineError, searchExactSections } from './search.js'
import type {
  ExactSectionRequest,
  MemorySearchResult,
  SearchDependencies,
  SearchRequest,
} from './search.js'
import { VaultGitManager } from './vault-git.js'
import { writeAdvisoryWarnings } from './write-advisories.js'

/** Seam name this service publishes; the patch rows inject this name. */
export const OBSIDIAN_MEM_SEAM = 'obsidianMem'

/** File holding the card-managed vault additions under the state dir. */
export const VAULTS_FILE_NAME = 'vaults.json'

/** Schema version stamped on vaults.json; loading tolerates older files by key defaults. */
const VAULTS_FILE_VERSION = 1

/** File holding card settings overrides, anchored at the fixed core state dir. */
export const SETTINGS_FILE_NAME = 'settings.json'

/** Schema version stamped on settings.json; a newer file is ignored, never misread. */
const SETTINGS_FILE_VERSION = 1

/** Card settings whose apply re-forms the embedder and the indexer (TASK-004 escalation class). */
const EMBEDDER_CARD_SETTINGS_KEYS: readonly string[] = ['vectorDim', 'model.id', 'model.cacheDir']

/** Milliseconds teardown waits for unsettled memory follow-ups before it proceeds (PLAN-async-writes Q3). */
export const TEARDOWN_FLUSH_TIMEOUT_MS = 60_000

/** Who registered a vault: the row config, the settings card, or lazy provisioning. */
export type VaultSource = 'settings' | 'card' | 'default'

/** A registered vault plus who registered it (the card's remove affordance). */
export interface VaultEntry extends VaultConfig {
  source: VaultSource
}

// FindDefaultVault returns the auto-provisioned default vault's
// source-'default' row, or null. The one default-entry lookup:
// status()'s defaultVaultPath and provisionCore's intents self-heal both
// ride it (PLAN-restart-vaults TASK-005). loadRegistry admits a default row
// only with zero other shared vaults, so a found entry IS the first shared
// vault whenever it exists.
function findDefaultVault(vaults: readonly VaultEntry[]): VaultEntry | null {
  return vaults.find((entry) => entry.source === 'default') ?? null
}

/** One read-registry record: what the plugin last saw at this path. */
export interface ReadRegistryEntry {
  contentHash: string
  mtimeMs: number
  /** Epoch ms of the recorded read; TASK-033 staleness input. */
  at: number
}

/** Result of {@link ObsidianMemService.read}. */
export interface ObsidianMemReadResult {
  path: string
  meta: NoteMeta
  /** Body sliced by the 1-based offset/limit window. */
  body: string
  mode: VaultMode
  /** False when a read-only vault made the read skip the stats write. */
  statsUpdated: boolean
  offset: number
  limit: number
  totalLines: number
  truncated: boolean
}

/** Result of {@link ObsidianMemService.applyWrite}. */
export interface ObsidianMemWriteResult {
  path: string
  created: boolean
  vaultPath: string
  /** Path relative to the vault root, e.g. `topic.md`. */
  relPath: string
  /** The seam's advisory fold for this write ({@link writeAdvisoryWarnings}):
   * never a rejection, and shared by every applyWrite caller (TASK-012). */
  warnings: string[]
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
  budgetTokens: number
  /** Tokens the view's channel has injected for its window. */
  usedTokens: number
  remainingTokens: number
  /** True when usedTokens exceeds budgetTokens (strictly over). */
  overBudget: boolean
}

/** BudgetIndex pairs a cap with its meter reading into a GlobalMemoryIndex. */
function budgetIndex(budgetTokens: number, usedTokens: number): GlobalMemoryIndex {
  return {
    budgetTokens,
    usedTokens,
    remainingTokens: Math.max(0, budgetTokens - usedTokens),
    overBudget: isOverGlobalBudget(usedTokens, budgetTokens),
  }
}

/**
 * One shared vault's global memory file for TASK-014's pinned session-start
 * injection: the containing vault, the absolute resolved file path, and the
 * raw text as stored (no parsing, no offset windowing).
 */
export interface GlobalMemorySource {
  /** Absolute path of the shared vault that owns the file. */
  vaultPath: string
  /** Absolute `<vault path>/<globalFile>` the content was read from. */
  path: string
  /** Raw UTF-8 file text, verbatim. */
  content: string
}

/** The seam's status answer; sync so the card can poll without provisioning. */
export interface ObsidianMemStatus {
  state: 'inactive' | 'provisioning' | 'ready' | 'degraded'
  /** The default-vault notice text while a provisioned default vault is in use. */
  notice: string | null
  defaultVaultPath: string | null
  vaults: VaultEntry[]
  vectorDim: number
  model: { id: string; dtype: string }
  milvus: {
    mode: 'spawn' | 'external'
    address: string | null
    dbPath: string
    version: string | null
    degraded: boolean
    error: string | null
    readinessTimeoutMs: number
  }
  indexer: IndexProgress | null
  budgets: ResolvedObsidianMemConfig['budgets']
  /**
   * Live readings of both budget meters taken at this poll (PLAN-budget-
   * split TASK-009), so the card shows the meters without an audit pass.
   */
  budgetUsage: {
    /** Budget A: all four recall paths since the last dream or restart. */
    recallSpend: GlobalMemoryIndex
    /** Budget B: the turn-start channel of the current cycle. */
    turnStart: GlobalMemoryIndex
  }
  dreaming: ResolvedObsidianMemConfig['dreaming']
  /** DreamOrchestrator runtime view for the card Dreaming section. */
  dream: ObsidianMemDreamStatus
}

/** Upper bound on stored chunk vectors pulled per candidate note. */
const DREAM_VECTOR_QUERY_LIMIT = 16

/** ObsidianMemDreamStatus is the card-facing orchestrator state. */
export interface ObsidianMemDreamStatus {
  /** The single-flight guard: one run at a time, host-wide. */
  state: 'idle' | 'running'
  /** Why runs cannot start at all (no agents gateway); null when ready. */
  blocked: string | null
  lastDreamAt: number | null
  lastRun: DreamRunSummary | null
}

/** Add-request for {@link ObsidianMemService.addVault}. */
export interface VaultAddRequest {
  path: string
  mode?: string
  /** Vault-root-relative global memory file; blank or omitted takes the layout default. */
  globalFile?: string
}

/**
 * CardSettingsView is the Configuration pane's whole answer from
 * {@link ObsidianMemService.cardSettings}.
 */
export interface CardSettingsView {
  /** The persisted effective values the card edits and displays (paths home-expanded). */
  settings: CardEditableConfig
  /** Exactly the whitelisted keys the card has set (the "custom" badges and per-key reset source). */
  overrides: CardEditablePartial
  /** Whitelisted dot-paths whose persisted value differs from the in-process config (the "restart to apply" chips). */
  restartPending: string[]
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
  defaults: CardEditableConfig
}

/** Patch accepted by {@link ObsidianMemService.updateCardSettings}. */
export interface CardSettingsPatch {
  /** Whitelisted leaves to store; values failing the config schema reject the whole patch. */
  set: CardEditablePartial
  /** Whitelisted dot-paths to drop from the stored overrides, falling back to the profile row. */
  unset?: string[]
}

/**
 * ServiceFs is the seam the service itself touches disk through; tests
 * pass an in-memory tree, production gets the node:fs object below.
 */
export interface ServiceFs {
  exists(path: string): boolean
  realpath(path: string): string
  mkdirp(path: string): void
  readFile(path: string): string | null
  writeFile(path: string, contents: string): void
  rename(from: string, to: string): void
  unlink(path: string): void
  stat(path: string): { mtimeMs: number } | null
}

/** nodeServiceFs as ServiceFs over node:fs. */
export const nodeServiceFs: ServiceFs = {
  exists: (path) => existsSync(path),
  realpath: (path) => realpathSync(path),
  mkdirp: (path) => { mkdirSync(path, { recursive: true }) },
  readFile: (path) => {
    try {
      return readFileSync(path, 'utf8')
    } catch {
      return null
    }
  },
  writeFile: (path, contents) => { writeFileSync(path, contents, 'utf8') },
  rename: (from, to) => { renameSync(from, to) },
  unlink: (path) => { unlinkSync(path) },
  stat: (path) => {
    try {
      return { mtimeMs: statSync(path).mtimeMs }
    } catch {
      return null
    }
  },
}

/**
 * MemoryService is the ctx.obsidianMem slice the memory_* tools consume.
 * The tools package types its handlers against it; tests inject a fake of
 * the same shape. The class below carries the `implements` clause, so the
 * view lives with its only implementation (PLAN-explicit-interfaces
 * TASK-002, Q1: the interface follows the implementation's package).
 */
export interface MemoryService {
  /** Idempotent lazy provisioning; the trigger call returns the notice. */
  ensureMemoryAccess(): Promise<string | undefined>
  /**
   * Write-path gate (TASK-003): awaits only the fast core provisioning and
   * boots the Milvus/indexer stack in the background; the trigger call
   * returns the notice.
   */
  ensureWriteAccess(): Promise<string | undefined>
  listVaults(): VaultEntry[]
  read(absPath: string, options?: { offset?: number; limit?: number }): Promise<ObsidianMemReadResult>
  search(request: SearchRequest): Promise<MemorySearchResult[]>
  readRecord(absPath: string): ReadRegistryEntry | undefined
  applyWrite(path: string, meta: NoteMeta, body: string): Promise<ObsidianMemWriteResult>
  /**
   * Narrow whole-file write of a shared vault's root `.INTENTS.md`
   * (PLAN-findings-ledger TASK-011): the verbatim body through the same
   * atomic writer and vault-git follow-up as applyWrite, skipping the note
   * parse/serialize, the read registry, and the advisory fold.
   */
  writeIntentsFile(path: string, contents: string): Promise<ObsidianMemWriteResult>
  /** Read-only doctor pass (memory_audit); never provisions, never writes. */
  audit(request?: AuditRequest): Promise<AuditReport>
  /**
   * Dream: `plan` answers the deterministic analysis; `run` answers
   * {id, done} once the single-flight guard is armed. Busy and blocked
   * arrive as DreamBusyError / DreamBlockedError.
   */
  dream(request?: DreamRequest): Promise<DreamEngineResult>
  readonly config: {
    budgets: {
      searchTopK: number
      readSectionTokens: number
    }
  }
}

/**
 * MemoryEventsService is the ctx.obsidianMem slice the lifecycle hooks
 * consume. The events package types its installs against it; tests inject
 * a fake of the same shape. Declared with its implementation (TASK-002).
 */
export interface MemoryEventsService {
  /** Idempotent lazy provisioning; the trigger call returns the notice. */
  ensureMemoryAccess(): Promise<string | undefined>
  listVaults(): VaultEntry[]
  /** Shared vaults' global memory files for TASK-014's pinned session-start injection. */
  globalMemorySources(): GlobalMemorySource[]
  search(request: SearchRequest): Promise<MemorySearchResult[]>
  /** Exact-section recall for the Read intercept (TASK-042). */
  searchExactSections(request: ExactSectionRequest): Promise<MemorySearchResult[]>
  /** Wires the events-owned SessionRegistry (TASK-040 seam). */
  setSessionRegistry(view: SessionRegistryView | null): void
  /**
   * The dream orchestrator's live single-flight guard (PLAN-dream-isolation
   * TASK-006): true only while a dream run is in flight; false before the
   * engine exists. The launch-window half of the recall gate pairs it with
   * SessionRegistry.isDreamLaunch.
   */
  dreamRunBusy(): boolean
  readonly config: {
    milvus: { dbPath: string }
    budgets: {
      turnStartRecallTokens: number
      globalMemoryTokens: number
      recallSpendTokens: number
      readSections: number
      readSectionTokens: number
      searchTopK: number
      thinkShotsPerTurn: number
    }
  }
}

/**
 * RouteService is the seam slice the `/obsidian-mem/*` routes call. The ui
 * package types its handlers against it; tests inject a fake of the same
 * shape. Declared with its implementation (TASK-002).
 */
export interface RouteService {
  status(): ObsidianMemStatus
  listVaults(): VaultEntry[]
  addVault(request: VaultAddRequest): VaultEntry
  removeVault(path: string): Promise<void>
  cardSettings(): CardSettingsView
  cardSettingsDefaults(): CardEditableConfig
  updateCardSettings(patch: CardSettingsPatch): Promise<CardSettingsView>
  resetCardSettings(): Promise<CardSettingsView>
  audit(request?: AuditRequest): Promise<AuditReport>
  dream(request?: DreamRequest): Promise<DreamEngineResult>
  search(request: SearchRequest): Promise<MemorySearchResult[]>
}

/** The test seams; production mounts without any of them. */
export interface ObsidianMemHooks {
  /** Home base for vault/db/state defaults and HostFacts.home; default os.homedir. */
  homedir?: () => string
  /** Disk seam for everything the service itself reads/writes. */
  fs?: ServiceFs
  /** Builds the launcher; default (options) => new MilvusLauncher(options). */
  launcherFactory?: (options: MilvusLauncherOptions) => MilvusLauncherLike
  /** Long-lived client factory (G12: called only after readiness). */
  clientFactory?: (address: string) => Promise<MilvusClient>
  /** Embedder seam; default createEmbedder from the resolved config. */
  embedder?: Embedder
  /** Builds the per-vault indexer manager; default IndexerManager. */
  indexerFactory?: (options: ConstructorParameters<typeof IndexerManager>[0]) => IndexerLike
  /**
   * uvx cache warm for spawn mode; called with the absolute path the
   * pre-warm resolution answered (TASK-008), never a bare name. Default a
   * detached `uvx ... --help`.
   */
  prewarm?: (command: string, args: readonly string[]) => void
  /**
   * Node platform string ('linux' | 'win32' | 'darwin') for the whole
   * plugin; default process.platform. Classified once through core
   * hostPlatform() into the service's HostFacts record, which the uvx
   * pre-warm and the launcher both run on (TASK-009).
   */
  platform?: string
  /**
   * Env behind the HostFacts record: the uvx pre-warm resolution probes it
   * (PATH, LOCALAPPDATA) and the launcher's children inherit it; default
   * process.env.
   */
  env?: NodeJS.ProcessEnv
  /** Read-only fs the audit engine walks; default nodeAuditFs. */
  auditFs?: AuditFs
  /**
   * git process boundary factory, one runner per vault root (the
   * VaultGitManager seam); default forks the real `git` binary at the root.
   */
  gitRunner?: (root: string) => GitRunner
}

/** The persisted card-vaults file shape. */
interface VaultFileRecord {
  version: number
  vaults: VaultFileEntry[]
}

/**
 * One persisted card vault. globalFile is optional in the record: files
 * written before TASK-004 lack the key, and load defaults it through core
 * resolveGlobalFile (inside resolveVaults), so old files keep working.
 */
interface VaultFileEntry {
  path: string
  mode: string
  globalFile?: string
}

/**
 * The persisted settings file shape: a partial config carrying only
 * CARD_SETTINGS_KEYS leaves (nested under their group keys, e.g.
 * `{ budgets: { searchTopK: 9 } }`). A key removed from the map means
 * "fall back to the profile row", never "set the default sentinel".
 */
interface SettingsFileRecord {
  version: number
  overrides: Record<string, unknown>
}

// One registry generation: resolved vaults plus who registered each path.
interface VaultRegistryView {
  vaults: VaultEntry[]
}

// One in-flight provisioning pass (TASK-003): the fast core pass and the
// index stack chained behind it. Read-facing flows await both halves; the
// write path awaits `core` alone. `stack` never rejects.
interface ProvisioningPass {
  core: Promise<string | undefined>
  stack: Promise<void>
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
export class ObsidianMemService
  extends Service
  implements MemoryService, MemoryEventsService, RouteService {
  /** The plugin config schema every mounted row validates against. */
  static Config: NonNullable<Plugin.Base<ResolvedObsidianMemConfig>['Config']> = ObsidianMemConfigSchema

  /** The resolved config: schema defaults plus home-expanded paths. */
  readonly config: ResolvedObsidianMemConfig

  /**
   * The git seam over the SHARED vaults: adoption at provisioning and
   * addVault, per-vault serialized commits, and the read accessors the
   * audit reads. Constructing it starts nothing; every git move gates on
   * the LIVE config.git.enabled at call time, so a card flip applies to
   * the next call without any re-form step.
   */
  readonly vaultGit: VaultGitManager

  // The profile-row config resolved WITHOUT card overrides. The persisted
  // card view is row + settings.json computed from this base (an `unset`
  // then genuinely returns a row value, which this.config may have
  // overwritten at boot); the live-apply escalation never mutates it.
  private readonly rowConfig: ResolvedObsidianMemConfig

  private readonly fs: ServiceFs
  // The one host fact set (platform, env, home) composed once from the
  // hooks seams below (TASK-009): every path default, the uvx pre-warm
  // resolution, and the launcher's resolution, install, and kill path run
  // on this record. Nothing else reads process.platform/process.env.
  private readonly hostFacts: HostFacts
  private readonly launcherFactory: (options: MilvusLauncherOptions) => MilvusLauncherLike
  private readonly clientFactory: (address: string) => Promise<MilvusClient>
  private readonly indexerFactory: ((options: ConstructorParameters<typeof IndexerManager>[0]) => IndexerLike) | null
  private readonly prewarm: (command: string, args: readonly string[]) => void
  private readonly auditFs: AuditFs
  // The git process boundary behind the dream git facts reads (TASK-014):
  // the hooks.gitRunner seam when injected, else the real binary. The
  // VaultGitManager holds its own handle to the same seam; this is the
  // registry-free reader's copy of it.
  private readonly gitRunner: (root: string) => GitRunner
  private dreamEngineValue: DreamOrchestrator | null = null
  private readonly log: {
    info(message: string): void
    warn(message: string): void
    error(message: string): void
    debug(message: string): void
  }

  private registry: VaultRegistryView | null = null
  private sessionRegistryValue: SessionRegistryView | null = null
  private readonly readRegistry = new Map<string, ReadRegistryEntry>()
  // Fired-but-unsettled write and read follow-up chains (index, write
  // commit, read_stats commit); each handle removes itself on settle and
  // flushWriteFollowUps drains the set.
  private readonly pendingFollowUps = new Set<Promise<void>>()
  private access: ProvisioningPass | null = null
  private phase: ObsidianMemStatus['state'] = 'inactive'
  private noticeText: string | null = null
  private defaultVault: VaultConfig | null = null
  private launcher: MilvusLauncherLike | null = null
  private client: MilvusClient | null = null
  private milvusVersion: string | null = null
  private milvusError: string | null = null
  private embedderStore: Embedder | null = null
  // True when hooks.embedder supplied the embedder: that seam stays
  // authoritative across card settings applies (TASK-004 never drops it).
  private readonly embedderSeamProvided: boolean
  private indexer: IndexerLike | null = null
  private teardownRegistered = false
  private teardownPromise: Promise<void> | null = null
  // The single in-flight card-settings apply (TASK-004 ordering guard);
  // a second concurrent updateCardSettings/resetCardSettings rejects.
  private cardSettingsApplying: Promise<CardSettingsView> | null = null

  /**
   * @param ctx - the cordis context the seam mounts into.
   * @param config - the mounted row config; every field defaults, `{}` is complete.
   * @param hooks - the test seams; production passes none.
   */
  constructor(ctx: Context, config: ObsidianMemConfig = {}, hooks: ObsidianMemHooks = {}) {
    super(ctx, OBSIDIAN_MEM_SEAM)
    // The one host fact set, composed once from the hooks (TASK-009): the
    // Node platform string is classified here and never re-read.
    this.hostFacts = {
      platform: hostPlatform(hooks.platform ?? process.platform),
      env: hooks.env ?? process.env,
      home: (hooks.homedir ?? osHomedir)(),
    }
    this.fs = hooks.fs ?? nodeServiceFs
    this.log = ctx.logger('obsidian-mem')

    // One validation pass here (cordis validated the raw row config before
    // calling; this re-validation of the already-resolved value is
    // idempotent) so hand-constructed instances run on a complete config
    // and the unknown-key list rides in on the resolved value's symbol.
    const validated = validateObsidianMemConfig(config)
    if (validated.issues !== undefined) {
      throw new Error(`obsidian-mem config rejected: ${validated.issues.map((i) => i.message).join('; ')}`)
    }
    const resolved = validated.value
    const unknownKeys = (resolved as { [UNKNOWN_CONFIG_KEYS]?: string[] })[UNKNOWN_CONFIG_KEYS]
    // Card overrides merge over the row BEFORE path resolution, so `~` and
    // the '' sentinel defaults in an override resolve exactly like row
    // values (the README promise for card-edited paths).
    this.rowConfig = resolveServiceConfig(resolved, this.hostFacts.home)
    this.config = resolveServiceConfig(this.applySettingsOverrides(resolved), this.hostFacts.home)
    // Warn-don't-die: unknown keys never reach this.config (defaults only)
    // and never stop the plugin; the author just hears what was ignored.
    if (unknownKeys !== undefined && unknownKeys.length > 0) {
      this.log.warn(`ignoring unknown obsidian-mem config keys: ${unknownKeys.join(', ')}`)
    }

    this.launcherFactory = hooks.launcherFactory
      ?? ((options) => new MilvusLauncher(options))
    this.clientFactory = hooks.clientFactory
      ?? ((address) => readyMilvusClient(address))
    this.indexerFactory = hooks.indexerFactory ?? null
    this.prewarm = hooks.prewarm ?? defaultUvxPrewarm
    this.auditFs = hooks.auditFs ?? nodeAuditFs
    this.gitRunner = hooks.gitRunner ?? createGitRunner
    this.vaultGit = new VaultGitManager({
      // Live gate: escalateCardSettings swaps this.config.git in place, so
      // the manager re-reads the group on every call.
      gitEnabled: () => this.config.git.enabled,
      // The manager's single SHARED-only guard: it is handed the shared
      // registry enumeration, so a read-only vault can never pass its gate.
      sharedVaults: () => this.listVaults()
        .filter((entry) => entry.mode === VAULT_MODE_SHARED)
        .map((entry) => entry.path),
      exists: (path) => this.fs.exists(path),
      // log: this.log as VaultGitLog over the service logger: the
      // warn/error slice the manager speaks.
      log: this.log,
      ...(hooks.gitRunner === undefined ? {} : { gitRunner: hooks.gitRunner }),
    })
    this.embedderStore = hooks.embedder ?? null
    this.embedderSeamProvided = hooks.embedder !== undefined
  }

  /**
   * Cordis runs this after construction; the seam intentionally activates
   * inertly (Decision log: activation must stay side-effect free), so
   * provisioning lives behind ensureMemoryAccess, not here.
   */
  [Service.init](): void {
    // Intentionally empty: nothing may happen at activation.
  }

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
  async ensureMemoryAccess(): Promise<string | undefined> {
    return await this.settlePass('full')
  }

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
  async ensureWriteAccess(): Promise<string | undefined> {
    return await this.settlePass('core')
  }

  // SettlePass is the one gate both provisioning entries ride: the settled
  // flight short-circuit, the start-once pass, and the rule that the one-time
  // notice belongs to the triggering caller. `half` is how far the caller
  // waits: `core` alone (the write path; the stack still starts, chained) or
  // the whole pass (`full`, the read-facing flows).
  private async settlePass(half: 'core' | 'full'): Promise<string | undefined> {
    if (this.phase === 'ready' || this.phase === 'degraded') {
      return undefined
    }
    const isTrigger = this.access === null
    const pass = this.beginProvisioning()
    const notice = await pass.core
    if (half === 'full') {
      await pass.stack
    }
    return isTrigger ? notice : undefined
  }

  // BeginProvisioning answers the in-flight pass, starting it once: the
  // core pass and the index stack chained behind it (the stack never runs
  // against a half-provisioned core). Both promises are shared
  // single-flights, and `stack` never rejects (startIndexStack owns its
  // failures as `'degraded'`; a core failure answers it resolved), so a
  // write-path caller that never awaits the stack cannot leave an
  // unobserved rejection.
  private beginProvisioning(): ProvisioningPass {
    if (this.access !== null) {
      return this.access
    }
    const core = this.provisionCore().catch((error: unknown) => {
      // A failed core pass keeps today's retry semantics: the next call
      // may run the pass again.
      this.access = null
      this.phase = 'inactive'
      throw error
    })
    const stack = core
      .then(() => this.startIndexStack())
      // A core rejection is already observed through `core`; the chained
      // promise settles quietly so stack-only waiters see the core error
      // from the await above, not a second unhandled one.
      .catch(() => undefined)
    this.access = { core, stack }
    return this.access
  }

  /** ListVaults returns the live registry; it never provisions. */
  listVaults(): VaultEntry[] {
    return this.loadRegistry().vaults.map((entry) => ({ ...entry }))
  }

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
  globalMemorySources(): GlobalMemorySource[] {
    const sources: GlobalMemorySource[] = []
    for (const vault of this.listVaults()) {
      if (vault.mode !== VAULT_MODE_SHARED) {
        continue
      }
      const path = globalFilePath(vault)
      if (path === null) {
        this.log.debug(`global memory file escapes vault ${vault.path} (skipped): ${vault.globalFile}`)
        continue
      }
      const content = this.fs.readFile(path)
      if (content === null) {
        this.log.debug(`global memory file missing or unreadable (skipped): ${path}`)
        continue
      }
      sources.push({ vaultPath: vault.path, path, content })
    }
    return sources
  }

  /**
   * AddVault registers a card-side vault: duplicates are refused with the
   * current registration named before any disk touch, then `shared` paths
   * are created (root + `.obsidian-mem/metadata/`) and `read-only` paths
   * must already exist, and settings-managed paths cannot be shadowed.
   * `globalFile` is resolved through core resolveGlobalFile (blank or
   * omitted → the layout default) and refused when it is absolute or climbs
   * with `..`. New card vaults persist to <stateDir>/vaults.json atomically.
   */
  addVault(request: VaultAddRequest): VaultEntry {
    const mode = request.mode ?? VAULT_MODE_SHARED
    if (!isVaultMode(mode)) {
      throw new Error(`obsidian-mem addVault: mode must be one of ${VAULT_MODES.join(' | ')}, got "${mode}"`)
    }
    const globalFile = resolveGlobalFile(request.globalFile)
    const globalFileIssue = globalFileShapeIssue(globalFile)
    if (globalFileIssue !== null) {
      throw new Error(
        `obsidian-mem addVault: globalFile ${globalFileIssue}, got "${request.globalFile ?? ''}"`,
      )
    }
    const rawPath = expandHomePath(request.path, this.hostFacts.home)
    const registry = this.loadRegistry()

    // The duplicate decision runs before any disk touch (PLAN-restart-vaults
    // TASK-005, TASK-003 carry-over): a refused add must not mkdirp the tree
    // it was refused for, the contract the shape refusals above already
    // meet. canonicalize realpaths an existing path, so a duplicate add of
    // a present vault dedups against the same canonical path as always.
    const candidate = this.canonicalize(rawPath)
    const existing = registry.vaults.find((entry) => this.canonicalize(entry.path) === candidate)
    if (existing !== undefined) {
      throw new Error(this.duplicateVaultMessage(existing, mode))
    }

    if (mode === VAULT_MODE_SHARED) {
      // The vault root IS the note root: provisioning creates root +
      // .obsidian-mem/metadata only, never a markdown/ dir.
      this.fs.mkdirp(rawPath)
      this.fs.mkdirp(metadataDir(rawPath))
    } else if (!this.fs.exists(rawPath)) {
      throw new Error(
        `obsidian-mem addVault: read-only vault ${rawPath} does not exist; `
        + 'read-only mode indexes an existing vault, it does not create one',
      )
    }

    // The entry path stays canonical: the fresh shared tree now exists, so
    // realpath resolves it where `candidate` held only the raw spelling
    // before provisioning.
    const entry: VaultEntry = {
      path: this.canonicalize(rawPath),
      mode,
      globalFile,
      source: 'card',
    }
    this.commitRegistryMutation((vaults) => {
      vaults.push(entry)
    })
    // Adoption rides the same registry the mutation just committed. The
    // manager's own gate makes a read-only add or a disabled git config a
    // no-op, and it owns every failure; addVault stays sync and the
    // adoption promise never rejects, so nothing here awaits or throws.
    void this.vaultGit.ensureVault(entry.path)
    return { ...entry }
  }

  /**
   * CommitRegistryMutation is the ONE card-registry mutation seam: apply
   * the change to the live registry, rewrite vaults.json, and re-form the
   * indexer, so add and remove cannot fork the persist/restart pair. The
   * provision-time default-vault push is the deliberate exception: it is
   * never persisted, and provisioning owns its own indexer start.
   */
  private commitRegistryMutation(mutate: (vaults: VaultEntry[]) => void): void {
    mutate(this.loadRegistry().vaults)
    this.persistVaultsFile()
    this.restartIndexer()
  }

  /**
   * RemoveVault drops a card-added vault: its chunks are deleted from the
   * collection by the vault filter (when the index is live), its
   * read-registry entries and vaults.json record go, and the indexer
   * re-forms without it. Settings-configured and auto-provisioned default
   * vaults refuse with the actionable place to remove them.
   */
  async removeVault(path: string): Promise<void> {
    const target = this.canonicalize(expandHomePath(path, this.hostFacts.home))
    const registry = this.loadRegistry()
    const index = registry.vaults.findIndex((entry) => this.canonicalize(entry.path) === target)
    if (index === -1) {
      throw new Error(`obsidian-mem removeVault: ${target} is not a registered vault`)
    }
    const entry = registry.vaults[index]!
    if (entry.source === 'settings') {
      throw new Error(
        `obsidian-mem removeVault: ${target} is managed by the obsidian-mem-service row config.vaults; `
        + 'remove it there (settings), not from the card',
      )
    }
    if (entry.source === 'default') {
      throw new Error(
        `obsidian-mem removeVault: ${target} is the auto-provisioned default vault; `
        + 'register a shared vault (card or config.vaults) to take over, then restart',
      )
    }

    this.commitRegistryMutation((vaults) => {
      vaults.splice(index, 1)
    })
    // Drop the git handle and lane too: the registry no longer owns this
    // path, so the manager must not adopt or commit it any more.
    this.vaultGit.forget(target)
    for (const readPath of [...this.readRegistry.keys()]) {
      if (readPath.startsWith(`${target}/`) || readPath.startsWith(`${target}\\`)) {
        this.readRegistry.delete(readPath)
      }
    }
    // The seam already re-formed the indexer without this vault; purging
    // its rows in the collection is independent Milvus work.
    await this.dropVaultChunks(entry.path)
  }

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
  async read(
    absPath: string,
    options: { offset?: number; limit?: number } = {},
  ): Promise<ObsidianMemReadResult> {
    await this.ensureMemoryAccess()
    const target = expandHomePath(absPath, this.hostFacts.home)
    const classified = classifyPath(this.listVaults(), target)
    if (classified === null) {
      throw new Error(`obsidian-mem read: ${target} is not inside any registered vault`)
    }
    const text = this.fs.readFile(target)
    if (text === null) {
      throw new Error(`obsidian-mem read: ${target} does not exist or is not readable`)
    }
    const note = parseNote(text)
    const stat = this.fs.stat(target)

    let statsUpdated = false
    let finalText = text
    if (classified.mode === VAULT_MODE_SHARED) {
      const nextMeta: NoteMeta = {
        ...note.meta,
        read_count: note.meta.read_count + 1,
        last_read_at: formatLocalDate(new Date()),
      }
      finalText = serializeNoteWithRaw({ meta: nextMeta, body: note.body }, note.raw)
      this.writeAtomic(target, finalText)
      statsUpdated = true
      note.meta = nextMeta
      // TASK-020: the bumped bytes are working-tree dirt until committed;
      // they get their own commit on the vault's serial lane so a quiet
      // vault settles clean and commitAll's clean early-return can fire.
      // The `read_stats` subject names no write path, so churn credits it
      // to nothing; repeat reads coalesce into the first scheduled commit
      // and the later ones answer through that early-return.
      this.trackFollowUp(this.vaultGit.commitVault(
        classified.vault.path,
        datedCommitMessage(`${READ_STATS_SUBJECT_CLASS} ${relative(classified.vault.path, target)}`),
      ))
    }

    // The registry records the bytes the plugin last produced, so the
    // write-staleness guard compares against post-bump content, not the
    // pre-read state a stats write just replaced.
    this.readRegistry.set(target, {
      contentHash: contentHash(finalText),
      mtimeMs: stat?.mtimeMs ?? 0,
      at: Date.now(),
    })

    // One trailing newline is a terminator, not a line: without the trim
    // every whole-body read would report a phantom empty last line.
    const lines = note.body.replace(/\n$/, '').split('\n')
    const totalLines = lines.length
    const offset = Math.max(1, Math.trunc(options.offset ?? 1))
    const limit = options.limit === undefined ? totalLines : Math.max(0, Math.trunc(options.limit))
    const slice = lines.slice(offset - 1, offset - 1 + limit)
    return {
      path: target,
      meta: note.meta,
      body: slice.join('\n'),
      mode: classified.mode,
      statsUpdated,
      offset,
      limit,
      totalLines,
      truncated: offset - 1 + slice.length < totalLines,
    }
  }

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
  async applyWrite(
    path: string,
    meta: NoteMeta,
    body: string,
  ): Promise<ObsidianMemWriteResult> {
    const { errors } = validateMeta(meta)
    if (errors.length > 0) {
      throw new Error(`obsidian-mem write rejected: ${errors.join('; ')}`)
    }
    const { target, classified } = await this.resolveSharedWriteTarget(path, 'write')
    // Reserved protocol files (.INTENTS.md, DREAMS.md, <slug>_history.md)
    // are never authored-note targets; the note dir itself is checked next.
    if (isReservedVaultFile(classified.vault.path, target)) {
      throw new Error(`obsidian-mem write: ${target} is a reserved non-indexed vault file`)
    }
    if (!classified.insideNotes) {
      throw new Error(
        `obsidian-mem write: ${target} is outside the indexed note tree of vault ${classified.vault.path}`,
      )
    }

    // The advisory fold (TASK-012) rides every caller's success value, and
    // it reads the PRE-WRITE vault state: the note's own type must not join
    // the known set that judges its first write. Warnings never reject.
    const warnings = writeAdvisoryWarnings(meta, body, classified.vault.path, this.auditFs)

    const existing = this.fs.readFile(target)
    const created = existing === null
    const raw = existing === null ? undefined : parseNote(existing).raw
    const rendered = serializeNoteWithRaw({ meta, body }, raw)
    this.fs.mkdirp(dirname(target))
    this.writeAtomic(target, rendered)

    const written = this.fs.stat(target)
    this.readRegistry.set(target, {
      contentHash: contentHash(rendered),
      mtimeMs: written?.mtimeMs ?? 0,
      at: Date.now(),
    })

    // The indexer normalizes both vault-relative and vault-absolute forms;
    // the root-relative form is what "relPath" means to its callers.
    const relPath = relative(classified.vault.path, target)
    const indexer = this.indexer
    if (indexer !== null) {
      // Follow-up chain 1: the written note's reindex. A null indexer skips it:
      // the watcher's dirt, the stat sweep, and the next indexer.start()
      // full-scan converge the path. Under the TASK-003 cold split this is
      // the normal first-write-in-a-process case: ensureWriteAccess
      // answers before the index stack lands.
      this.trackFollowUp(indexer.indexFile(classified.vault.path, relPath))
    }

    // Follow-up chain 2: one commit per successful write (Q3). commitVault
    // answers a settled null when git is off, the vault was never adopted,
    // or the tree is clean (an identical rewrite), and logs-and-nulls a
    // failed commit; trackFollowUp's catch is the belt.
    this.commitWriteFollowUp(classified.vault.path, relPath)

    return { path: target, created, vaultPath: classified.vault.path, relPath, warnings }
  }

  /**
   * ResolveSharedWriteTarget is the gate both write seams open with: it
   * awaits the {@link ensureWriteAccess} pass, expands `~`, and refuses a
   * target outside a registered SHARED vault. `label` names the seam in
   * the refusals ("write", "intents write"); the throws are the seam's
   * documented hard failures, the guard conversation living in the tool.
   */
  private async resolveSharedWriteTarget(
    path: string,
    label: string,
  ): Promise<{ target: string, classified: ClassifiedPath }> {
    await this.ensureWriteAccess()
    const target = expandHomePath(path, this.hostFacts.home)
    const classified = classifyPath(this.listVaults(), target)
    if (classified === null) {
      throw new Error(`obsidian-mem ${label}: ${target} is not inside any registered vault`)
    }
    if (classified.mode !== VAULT_MODE_SHARED) {
      throw new Error(`obsidian-mem ${label}: ${target} lies in read-only vault ${classified.vault.path}`)
    }
    return { target, classified }
  }

  /**
   * CommitWriteFollowUp fires the one vault-git commit a confirmed write
   * owes: subject `memory_write <relPath>` on the vault's serial lane,
   * tracked until it settles. applyWrite and writeIntentsFile share it.
   */
  private commitWriteFollowUp(vaultPath: string, relPath: string): void {
    this.trackFollowUp(this.vaultGit.commitVault(
      vaultPath,
      datedCommitMessage(`${WRITE_SUBJECT_CLASS} ${relPath}`),
    ))
  }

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
  async writeIntentsFile(path: string, contents: string): Promise<ObsidianMemWriteResult> {
    const { target, classified } = await this.resolveSharedWriteTarget(path, 'intents write')
    // The one accepted name, core's isRootIntentsFile rule (the same
    // spelling the tool's guard 2 exception rides): only the vault-root
    // intents file passes; a nested copy stays the note tree's reserved
    // stranger.
    if (!isRootIntentsFile(classified.vault.path, target)) {
      throw new Error(`obsidian-mem intents write: ${target} is not the root ${INTENTS_FILE} of vault ${classified.vault.path}`)
    }

    const existing = this.fs.readFile(target)
    const created = existing === null
    this.fs.mkdirp(dirname(target))
    this.writeAtomic(target, contents)

    const relPath = relative(classified.vault.path, target)
    this.commitWriteFollowUp(classified.vault.path, relPath)

    return { path: target, created, vaultPath: classified.vault.path, relPath, warnings: [] }
  }

  /**
   * TrackFollowUp retains one fired write or read follow-up until it
   * settles: the handle removes itself from the pending set and a
   * rejection is warn-logged here, so a chain never rejects unobserved and
   * never wedges flushWriteFollowUps.
   * @param followUp - the chain's promise; its value is not used.
   */
  private trackFollowUp(followUp: Promise<unknown>): void {
    const settled = followUp
      .then(() => undefined)
      .catch((error: unknown) => {
        this.log.warn(`memory follow-up failed: ${describeError(error)}`)
      })
      .finally(() => {
        this.pendingFollowUps.delete(settled)
      })
    this.pendingFollowUps.add(settled)
  }

  /**
   * FlushWriteFollowUps awaits every tracked write and read follow-up
   * chain, re-checking until the pending set drains; it answers resolved
   * when nothing is pending. Callers that must observe a write's indexing
   * or commit (tests, the bounded TASK-002 teardown) ride this.
   */
  async flushWriteFollowUps(): Promise<void> {
    while (this.pendingFollowUps.size > 0) {
      await Promise.allSettled([...this.pendingFollowUps])
    }
  }

  /**
   * Search routes through ensureMemoryAccess and the shared hybridSearch
   * pipeline; an offline or crashed index answers with the typed
   * IndexOfflineError callers degrade quietly on, never a hang or crash.
   */
  async search(request: SearchRequest): Promise<MemorySearchResult[]> {
    await this.ensureMemoryAccess()
    return await hybridSearch({
      // Structural casts of the whole client to the narrow slices search
      // and the indexer declare: the wrapped external type is the SDK
      // `MilvusClient` (@zilliz/milvus2-sdk-node); its overloaded method
      // unions do not line up with the plain shapes under
      // exactOptionalPropertyTypes, while the dispatched request shapes
      // are the verified ones (milvus-live.spec, search.spec,
      // indexer.spec).
      client: this.searchClient() as unknown as SearchDependencies['client'],
      embedder: this.getEmbedder(),
      vaultModeFor: (vault) => this.modeForVaultValue(vault),
      defaultTokenCap: this.config.budgets.readSectionTokens,
    }, request)
  }

  /**
   * SearchExactSections routes the Read intercept (TASK-042) through
   * ensureMemoryAccess and the shared exact-section pipeline, with the same
   * offline discipline as `search` (typed IndexOfflineError, never a hang).
   */
  async searchExactSections(request: ExactSectionRequest): Promise<MemorySearchResult[]> {
    await this.ensureMemoryAccess()
    return await searchExactSections({
      // SDK `MilvusClient` cast to the SearchMilvus slice; see search().
      client: this.searchClient() as unknown as SearchDependencies['client'],
      embedder: this.getEmbedder(),
      vaultModeFor: (vault) => this.modeForVaultValue(vault),
      defaultTokenCap: this.config.budgets.readSectionTokens,
    }, request)
  }

  // The offline discipline both search entries share: a never-started or
  // degraded index answers the typed IndexOfflineError, never a crash.
  private searchClient(): MilvusClient {
    const client = this.client
    if (client === null) {
      throw new IndexOfflineError(
        `memory index is offline${this.milvusError === null ? '' : `: ${this.milvusError}`}`,
      )
    }
    if (this.launcher?.degraded === true) {
      throw new IndexOfflineError('milvus child died; a respawn is pending, retry shortly')
    }
    return client
  }

  /** Status answers the card and audit, reading the persisted registry
   * through the read-only loadRegistry seam; it never provisions. */
  status(): ObsidianMemStatus {
    const registry = this.loadRegistry()
    return {
      state: this.phase,
      notice: this.defaultVault === null ? null : this.noticeText,
      // An on-disk default discovered by loadRegistry answers the card even
      // before this process provisioned anything; this.defaultVault only
      // names a tree this process created fresh.
      defaultVaultPath: this.defaultVault?.path
        ?? findDefaultVault(registry.vaults)?.path
        ?? null,
      vaults: registry.vaults.map((entry) => ({ ...entry })),
      vectorDim: this.config.vectorDim,
      model: { ...this.config.model },
      milvus: {
        mode: this.config.milvus.mode,
        address: this.launcher?.address ?? null,
        dbPath: this.config.milvus.dbPath,
        version: this.milvusVersion,
        degraded: this.launcher?.degraded ?? false,
        error: this.milvusError,
        readinessTimeoutMs: this.config.milvus.readinessTimeoutMs,
      },
      indexer: this.indexer?.progress() ?? null,
      budgets: { ...this.config.budgets },
      budgetUsage: {
        recallSpend: this.recallSpendIndex(),
        turnStart: this.globalMemoryIndex(),
      },
      dreaming: {
        ...this.config.dreaming,
        schedules: this.config.dreaming.schedules.map((s) => ({ ...s })),
      },
      dream: this.dreamStatus(),
    }
  }

  // DreamStatus snapshots the orchestrator lazily; constructing it never
  // touches disk, and the only read per status() poll is the state stamp.
  private dreamStatus(): ObsidianMemDreamStatus {
    const engine = this.dreamEngine()
    const last = engine.lastSummary
    return {
      state: engine.busy ? 'running' : 'idle',
      blocked: engine.blockedReason(),
      lastDreamAt: engine.lastDreamAt(),
      lastRun: last === null ? null : { ...last, archiveCandidates: [...last.archiveCandidates] },
    }
  }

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
  cardSettings(): CardSettingsView {
    const { settings, overrides } = this.effectiveCardSettings()
    return {
      settings,
      overrides,
      restartPending: differingCardSettingsPaths(settings, this.config),
    }
  }

  /**
   * CardSettingsDefaults answers every card-editable leaf at its shipped
   * default for this host's home: the `defaults` slice the GET settings
   * route carries (TASK-015). It reads the config module's default tables,
   * never settings.json: card overrides move the effective `settings`,
   * never the shipped defaults the placeholders describe.
   */
  cardSettingsDefaults(): CardEditableConfig {
    return cardDefaultsSlice(this.hostFacts.home)
  }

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
  async updateCardSettings(patch: CardSettingsPatch): Promise<CardSettingsView> {
    const unset = patch.unset ?? []
    const rejected: string[] = []
    // Validation use of the whitelist walker: the kept tree is discarded,
    // every non-whitelisted path reports into `rejected`.
    filterCardSettingsTree(patch.set ?? {}, rejected)
    for (const path of unset) {
      if (!CARD_SETTINGS_KEYS.includes(path)) rejected.push(path)
    }
    if (rejected.length > 0) {
      throw new Error(
        `obsidian-mem card settings rejected: not card-editable: ${rejected.join(', ')}`,
      )
    }

    const overrides = this.readSettingsOverrides()
    for (const path of unset) {
      removeCardSettingsPath(overrides, path)
    }
    mergeCardSettingsPatch(overrides, patch.set ?? {})
    // The draft IS the record about to be written: the row merged with the
    // full new override tree, so a hand-corrupted stored key rejects the
    // apply instead of being persisted and silently dropped at boot.
    const draft = validateMergedCardSettings(this.rowConfig, overrides)
    if (draft.issues !== undefined) {
      throw new Error(
        `obsidian-mem card settings rejected: ${draft.issues.map((issue) => issue.message).join('; ')}`,
      )
    }
    return this.commitCardSettings(overrides)
  }

  /**
   * ResetCardSettings ("Reset all to profile settings") clears every
   * stored override: the file keeps its version stamp with an empty
   * overrides object, a dbPath the overrides had moved goes back to the
   * row's state dir via the vaults.json carry, the escalation re-applies
   * toward the row values, and the fresh view answers. Same rejection
   * behavior as {@link ObsidianMemService.updateCardSettings}.
   */
  async resetCardSettings(): Promise<CardSettingsView> {
    return this.commitCardSettings({})
  }

  /**
   * GlobalMemoryIndex is Budget B's view (PLAN-budget-split TASK-009): the
   * `budgets.globalMemoryTokens` cap against the turn-start-channel tokens
   * the wired {@link ObsidianMemService.sessionRegistry} sums for the
   * current development cycle. Report-only: nothing suppresses memory on
   * this budget. Before the events row wires a registry the view reports
   * zero use.
   */
  globalMemoryIndex(): GlobalMemoryIndex {
    return budgetIndex(
      this.config.budgets.globalMemoryTokens,
      this.sessionRegistryValue?.turnStartTokensUsedTotal() ?? 0,
    )
  }

  /**
   * RecallSpendIndex is Budget A's view (PLAN-budget-split TASK-009): the
   * `budgets.recallSpendTokens` cap against every recall token the wired
   * registry sums across all four recall paths, measured on the window of
   * the live counters since the last successful dream or host restart.
   * Before the events row wires a registry the view reports zero use.
   */
  recallSpendIndex(): GlobalMemoryIndex {
    return budgetIndex(
      this.config.budgets.recallSpendTokens,
      this.sessionRegistryValue?.totalRecallTokensUsed() ?? 0,
    )
  }

  /**
   * SetSessionRegistry wires the events-owned SessionRegistry (TASK-040
   * seam change): the events package constructs and owns the registry, the
   * service just holds the reference so TASK-045's global budget accounting
   * can read session usage without importing events. Passing null unwires
   * (the events row unloading).
   */
  setSessionRegistry(registry: SessionRegistryView | null): void {
    this.sessionRegistryValue = registry
  }

  /** SessionRegistry is the events-wired registry, or null before it mounts. */
  get sessionRegistry(): SessionRegistryView | null {
    return this.sessionRegistryValue
  }

  /**
   * Audit drives the read-only doctor pass (TASK-034). It never provisions
   * and never writes: the registry comes from the sync read path, the
   * filesystem walk goes through the read-only AuditFs seam, a live
   * collection is contacted only through one probe (describe + statistics)
   * when the index already reports ready, and the git facts come from
   * {@link ObsidianMemService.gitAuditFacts} (log/status reads only,
   * never adoption).
   */
  async audit(request: AuditRequest = {}): Promise<AuditReport> {
    const collection = this.client === null
      ? null
      : async (): Promise<CollectionProbeResult> => await this.probeCollection()
    const vaults = this.listVaults()
    return await runStoreAudit({
      vaults,
      status: this.status(),
      config: this.config,
      globalIndex: this.globalMemoryIndex(),
      homedir: this.hostFacts.home,
      fs: this.auditFs,
      collection,
      gitHistory: async () => await this.gitAuditFacts(vaults),
    }, request)
  }

  // GitAuditFacts feeds the audit's churn rows and per-vault git rollup
  // (TASK-008) through the manager's read-only accessors, so no audit path
  // can adopt, provision, or mutate. A disabled gate answers the empty
  // list; an unadopted shared vault answers initialized:false without
  // git ever being contacted. On an adopted vault a null accessor answer
  // means the git command itself failed (the manager logged the cause),
  // which degrades that vault's entry to its error instead of failing the
  // audit (the reference auditGit degradation). The error wording stays
  // generic by adjudication (TASK-013): logShared/statusShared are NOT
  // widened to carry git's message into AuditGitFacts, because the
  // manager log is the one home of the command error and the model-facing
  // report keeps raw git stderr (paths, locale text) out of its tokens.
  private async gitAuditFacts(vaults: readonly VaultEntry[]): Promise<AuditGitFacts[]> {
    if (!this.config.git.enabled) {
      return []
    }
    const window = this.config.git.churnWindowCommits
    const adopted = new Set(this.vaultGit.adoptedRoots())
    const facts: AuditGitFacts[] = []
    for (const entry of vaults) {
      if (entry.mode !== VAULT_MODE_SHARED) {
        continue
      }
      if (!adopted.has(entry.path)) {
        facts.push({ vaultPath: entry.path, initialized: false, clean: null, headHash: null, error: null, commits: [] })
        continue
      }
      const commits = await this.vaultGit.logShared(entry.path, window)
      const status = await this.vaultGit.statusShared(entry.path)
      if (commits === null || status === null) {
        const failed = [commits === null ? 'log' : '', status === null ? 'status' : '']
          .filter((name) => name !== '')
          .join(' and ')
        facts.push({
          vaultPath: entry.path,
          initialized: true,
          clean: null,
          headHash: null,
          error: `git ${failed} failed for this vault; see the plugin log for the command error`,
          commits: commits ?? [],
        })
        continue
      }
      facts.push({
        vaultPath: entry.path,
        initialized: true,
        clean: status.clean,
        headHash: commits[0]?.hash ?? null,
        error: null,
        commits,
      })
    }
    return facts
  }

  // One describe + one statistics read; every Milvus failure comes back as
  // the typed probe result (reachable:false + error), never a throw, so a
  // dead child degrades into report lines instead of killing the audit.
  private async probeCollection(): Promise<CollectionProbeResult> {
    const client = this.client
    if (client === null) {
      return { reachable: false, exists: false, dim: null, count: null, error: 'no live client' }
    }
    try {
      const has = assertOk(
        await client.hasCollection({ collection_name: MILVUS_COLLECTION }),
        'audit hasCollection',
      ).value
      if (!has) {
        return { reachable: true, exists: false, dim: null, count: null, error: null }
      }
      const described = assertOk(
        await client.describeCollection({ collection_name: MILVUS_COLLECTION }),
        'audit describeCollection',
      )
      const statistics = assertOk(
        await client.getCollectionStatistics({ collection_name: MILVUS_COLLECTION }),
        'audit getCollectionStatistics',
      )
      const rowCount = (statistics.stats ?? []).find((entry) => entry.key === 'rowCount')?.value
      const count = rowCount === undefined ? null : Number(rowCount)
      return {
        reachable: true,
        exists: true,
        dim: storedDenseDim(described),
        count: count !== null && Number.isFinite(count) ? count : null,
        error: null,
      }
    } catch (error: unknown) {
      return { reachable: false, exists: false, dim: null, count: null, error: describeError(error) }
    }
  }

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
  async dream(request: DreamRequest = {}): Promise<DreamEngineResult> {
    const engine = this.dreamEngine()
    switch (request.operation ?? 'plan') {
      case 'plan': {
        return { operation: 'plan', plan: await engine.plan() }
      }
      case 'log_read': {
        const value = engine.readDreamLog()
        return { operation: 'log_read', ...value }
      }
      case 'log_edit': {
        // Contents validation is the tool's; a blank still reaches the
        // read guard here (PLAN-dream-log-ops Q2).
        const value = engine.editDreamLog(request.contents ?? '')
        return { operation: 'log_edit', ...value }
      }
      case 'log_append': {
        const value = engine.appendDreamLog(request.contents ?? '')
        return { operation: 'log_append', ...value }
      }
      case 'run': {
        const handle = engine.startRun(request.model === undefined ? {} : { model: request.model })
        return { operation: 'run', id: handle.id, done: handle.done }
      }
      case 'git_history': {
        return { operation: 'git_history', facts: await this.gitHistoryFacts(request) }
      }
      case 'git_branches': {
        return { operation: 'git_branches', facts: await this.gitBranchFacts(request) }
      }
    }
  }

  // Dream git facts (PLAN-findings-ledger TASK-014): the forgetting arm
  // (dream Step 4) never fires because positive voiding evidence (a
  // branch merged, a version bumped) needs a shell, which the dream
  // agent forbids. These two reads answer it from the plugin. The repo
  // is a PATH PARAM naming any git repo a note points at: validation is
  // absolute-path (after ~ expansion) plus isRepo() on a fresh
  // MemoryGit. Nothing here adopts, inits, creates, or writes: the
  // reads never ride the VaultGitManager registry or lanes, and no
  // config.git.enabled gate applies (the note names a repo the plugin
  // may not even version). Every failure answers the settled facts
  // shape naming the cause in `error`.

  /**
   * GitHistoryFacts answers operation `git_history`: the newest commit
   * subjects of a named repo, narrowed to commits touching
   * `request.path` when the request names one.
   */
  private async gitHistoryFacts(request: DreamRequest): Promise<DreamGitHistoryFacts> {
    const target = this.dreamGitRepo(request)
    if (target === null) {
      return { repo: String(request.repo ?? ''), path: null, subjects: [], error: 'repo must be an absolute path to the git repository to read' }
    }
    const path = request.path ?? null
    const count = Math.min(Math.max(Math.trunc(request.count ?? GIT_HISTORY_DEFAULT_COUNT), 1), GIT_HISTORY_MAX_COUNT)
    try {
      const git = new MemoryGit(target, this.gitRunner(target))
      if (!(await git.isRepo())) {
        return { repo: target, path, subjects: [], error: `${target} is not a git repository` }
      }
      const subjects = path === null
        ? (await git.log(count)).map((commit) => commit.message)
        : await git.logTouching(path, count)
      return { repo: target, path, subjects, error: null }
    } catch (error: unknown) {
      return { repo: target, path, subjects: [], error: describeError(error) }
    }
  }

  /**
   * GitBranchFacts answers operation `git_branches`: the named repo's
   * local branches with the merged-into-main fact, narrowed to
   * `request.branch` when the request names one (an awaited branch that
   * answers nothing never landed locally).
   */
  private async gitBranchFacts(request: DreamRequest): Promise<DreamGitBranchFacts> {
    const target = this.dreamGitRepo(request)
    if (target === null) {
      return { repo: String(request.repo ?? ''), branch: null, branches: [], error: 'repo must be an absolute path to the git repository to read' }
    }
    const branch = request.branch ?? null
    try {
      const git = new MemoryGit(target, this.gitRunner(target))
      if (!(await git.isRepo())) {
        return { repo: target, branch, branches: [], error: `${target} is not a git repository` }
      }
      const facts = await git.branchFacts()
      return {
        repo: target,
        branch,
        branches: branch === null ? facts : facts.filter((fact) => fact.name === branch),
        error: null,
      }
    } catch (error: unknown) {
      return { repo: target, branch, branches: [], error: describeError(error) }
    }
  }

  /**
   * DreamGitRepo validates and expands the `repo` param the two facts
   * reads share: non-empty and absolute, or `~`-prefixed (expanded
   * against home). A bare relative path is refused, never resolved
   * against a home or cwd: the note must carry the repo path itself.
   * Null when nothing readable was named.
   */
  private dreamGitRepo(request: DreamRequest): string | null {
    const raw = request.repo?.trim() ?? ''
    const homeAnchored = raw === '~' || raw.startsWith('~/') || raw.startsWith('~\\')
    if (raw === '' || (!isAbsolute(raw) && !homeAnchored)) return null
    return expandHomePath(raw, this.hostFacts.home)
  }

  /**
   * DreamRunBusy answers the orchestrator's live single-flight guard for
   * the events launch-window recall gate (PLAN-dream-isolation TASK-006).
   * It reads the private field directly (never {@link
   * ObsidianMemService.dreamEngine}), so answering the hot recall path
   * never constructs the orchestrator; false before any dream call.
   */
  dreamRunBusy(): boolean {
    return this.dreamEngineValue !== null && this.dreamEngineValue.busy
  }

  private dreamEngine(): DreamOrchestrator {
    if (this.dreamEngineValue === null) {
      this.dreamEngineValue = new DreamOrchestrator({
        fs: this.fs,
        config: this.config,
        // Same enumeration the audit walks: one inventory, two consumers.
        inventories: (): VaultInventory[] => this.listVaults().map((entry) => inventoryVault(entry, this.auditFs)),
        globalIndex: () => this.globalMemoryIndex(),
        // agentsGateway as DreamAgentsGateway over ctx.get('agents') and
        // defaultAgentOptions as DreamDefaultModelGateway over
        // ctx.get('agentDefaultModel'): reflection casts (no `unknown`
        // hop), the host service objects read structurally through their
        // gateway mirrors (dream-gateways.ts); ctx.get answers undefined
        // for an unmounted service, so no try/catch.
        agentsGateway: () => this.ctx.get('agents') as DreamAgentsGateway | undefined,
        defaultAgentOptions: () => (this.ctx.get('agentDefaultModel') as DreamDefaultModelGateway | undefined)?.currentSelection() ?? undefined,
        // agentPresetsGateway as DreamAgentPresetsGateway over
        // ctx.get('agentPresets'), the same reflection-cast pattern
        // (PLAN-dream-delegation TASK-004). It is optional because hosts
        // without the `agent-preset-registry` row answer undefined, and
        // their dream launches stay isolation-only and preset-free,
        // exactly as before (Q3: delegation is an upgrade, never a
        // launch precondition).
        agentPresetsGateway: () => this.ctx.get('agentPresets') as DreamAgentPresetsGateway | undefined,
        noteVectors: (targets) => this.fetchNoteVectors(targets),
        // Dream git seams (PLAN-git-versioning TASK-006, PLAN-findings-
        // ledger TASK-013): the manager's live gate answers [] when git is
        // disabled, so both call sites fire unconditionally. fetchAllShared
        // runs the launch-time Pre-Sync fetch whose outcomes the launch
        // text names; commitAllShared closes the ok path.
        syncMemory: () => this.vaultGit.fetchAllShared(),
        commitMemory: (message) => this.vaultGit.commitAllShared(message),
        // Successful compaction rebaselines Budget A's spend window
        // (PLAN-budget-rebaseline TASK-002): the closure reads the wired
        // registry at call time, and no-ops before the events row wires one.
        // It zeroes Budget A only; Budget B's window belongs to the
        // development cycle and events' root-registration reset (TASK-006).
        onRunSucceeded: () => { this.sessionRegistryValue?.resetRecallUsage() },
        log: (message) => {
          this.log.info(`dream: ${message}`)
        },
      })
    }
    return this.dreamEngineValue
  }

  // One bounded query per candidate note: stored chunk vectors, averaged
  // into a single pseudo-embedding for near-duplicate clustering. Any row
  // miss leaves the note out of clustering (the plan says so).
  private async fetchNoteVectors(targets: readonly DreamVectorTarget[]): Promise<Map<string, number[]>> {
    const out = new Map<string, number[]>()
    const client = this.client
    if (client === null) {
      return out
    }
    for (const target of targets) {
      try {
        const res = assertOk(
          await client.query({
            collection_name: MILVUS_COLLECTION,
            expr: `${MILVUS_FIELDS.sourcePath} == ${quoteExpr(target.rel)} && ${MILVUS_FIELDS.vault} == ${quoteExpr(vaultKey(target.vaultPath))}`,
            output_fields: [MILVUS_FIELDS.denseVector],
            limit: DREAM_VECTOR_QUERY_LIMIT,
          }),
          'dream noteVectors query',
        )
        const vectors = res.data
          .map((row) => row[MILVUS_FIELDS.denseVector])
          .filter((vector): vector is number[] => Array.isArray(vector))
        if (vectors.length === 0) {
          continue
        }
        const dim = (vectors[0] as number[]).length
        const mean = new Array<number>(dim).fill(0)
        for (const vector of vectors) {
          for (let i = 0; i < dim; i += 1) {
            mean[i] = (mean[i] as number) + ((vector[i] as number) ?? 0) / vectors.length
          }
        }
        out.set(target.path, mean)
      } catch (error: unknown) {
        this.log.warn(`dream: noteVectors query failed for ${target.path}: ${describeError(error)}`)
      }
    }
    return out
  }

  /**
   * ReadRecord answers the write-staleness guard (TASK-033): what the
   * plugin last saw at this path through read/applyWrite, or undefined
   * when the plugin never touched it.
   */
  readRecord(absPath: string): ReadRegistryEntry | undefined {
    return this.readRegistry.get(expandHomePath(absPath, this.hostFacts.home))
  }

  /**
   * Stop tears effects down once: pending write and read follow-ups get up
   * to TEARDOWN_FLUSH_TIMEOUT_MS to drain (on timeout it warns and
   * proceeds), then indexers stop, the child dies, the client closes.
   */
  stop(): Promise<void> {
    this.teardownPromise ??= this.teardown()
    return this.teardownPromise
  }

  // ProvisionCore is the fast half of the one-time provisioning pass; every
  // step awaits only local fs/git work, which is what ensureWriteAccess
  // confirms before letting a write land. See ensureMemoryAccess for
  // ordering; the slow index stack is startIndexStack. Each half numbers
  // its own steps.
  private async provisionCore(): Promise<string | undefined> {
    this.phase = 'provisioning'
    const registry = this.loadRegistry()

    // 1. Zero shared vaults -> provision the default vault + seed .INTENTS.
    // loadRegistry already admits an on-disk default as a shared entry, so
    // this branch only runs for a genuinely fresh tree: the notice and
    // this.defaultVault name a provisioning that happened in this process.
    let notice: string | undefined
    if (firstSharedVault(registry.vaults) === null) {
      const fresh = provisionDefaultVault(this.vaultFs(), this.hostFacts.home)
      // realpath so the registry stays canonical like resolveVaults output.
      fresh.path = this.canonicalize(fresh.path)
      seedIntentsFile(this.vaultFs(), fresh.path)
      registry.vaults.push(this.defaultVaultEntry(fresh.path))
      this.defaultVault = fresh
      notice = `Obsidian Mem is using the default memory vault at ${fresh.path}. `
        + 'Add your own vaults in the Obsidian Mem settings card to override.'
      this.noticeText = notice
      this.log.info(`provisioned default vault ${fresh.path}`)
    } else {
      // Self-heal (PLAN-restart-vaults TASK-005, the TASK-002 carry-over):
      // an entry loadRegistry admitted from disk may come from a hand-made
      // or half-provisioned tree whose .INTENTS.md no pass ever seeded,
      // because this branch skips provisioning for it. seedIntentsFile
      // seeds only when absent (a user's intents survive), and the plugin
      // owns this tree's protocol files: no notice, no mkdirp, no push.
      const onDisk = findDefaultVault(registry.vaults)
      if (onDisk !== null) {
        seedIntentsFile(this.vaultFs(), onDisk.path)
      }
    }

    // 2. dbDir + state dir for vaults.json and the lite data dir.
    this.fs.mkdirp(this.config.milvus.dbPath)
    this.fs.mkdirp(this.stateDirPath())

    // 3. Git adoption for the shared vaults, before any Milvus work: the
    // registry is final, so the pass covers the provisioned default vault
    // too, and a degraded Milvus start still leaves the vaults versioned.
    // Warn-don't-die: the manager owns every adoption failure; this belt
    // only documents the contract that a git problem never fails the pass.
    await this.vaultGit.ensureSharedVaults().catch((error: unknown) => {
      this.log.error(`vault git adoption pass failed: ${describeError(error)}`)
    })

    // 4. Best-effort background uvx warm (G13 cold starts run into minutes).
    // Resolution runs through the one shared resolver (milvus/uv.ts) with
    // the configured milvus.uvxPath as its override (TASK-014), so a host
    // whose uvx is reachable only through the knob still warms, and a uv
    // the plugin's own auto-install laid into the installer-target
    // directory warms too; a bare 'uvx' spawn would miss it there. No
    // uvx: skip (the launcher's ensureUvx still auto-installs on first
    // start, so skipping costs only first-run latency).
    if (this.config.milvus.mode === 'spawn') {
      const uvx = resolveUvx({
        ...this.hostFacts,
        override: this.config.milvus.uvxPath,
      })
      if (uvx === null) {
        this.log.debug(`uvx pre-warm skipped: no uvx found on this ${this.hostFacts.platform} host`)
      } else {
        try {
          this.prewarm(uvx, [
            '--with', 'pymilvus',
            '--from', `milvus-lite==${MILVUS_LITE_VERSION}`,
            'milvus-lite', '--help',
          ])
        } catch (error: unknown) {
          // The launcher resolves/installs uv itself; a missing warm changes
          // only first-run latency, never correctness.
          this.log.debug(`uvx pre-warm skipped: ${describeError(error)}`)
        }
      }
    }

    // Teardown is registered before anything exists to tear down, so a
    // dispose during the pass still unwinds whatever lands later.
    this.registerTeardown()

    return notice
  }

  // StartIndexStack is the slow half of the provisioning pass: milvus-lite
  // readiness (a cold uvx spawn measured up to 400 s against the G13
  // budget), the long-lived client, the collection drift remedy, and the
  // indexer background start. It never rejects: every failure settles
  // `'degraded'` exactly as the combined pass did before TASK-003 (status
  // reports, search answers IndexOfflineError, writes keep landing), so a
  // write-path caller that never awaits it cannot surface a crash.
  private async startIndexStack(): Promise<void> {
    // 1. Milvus start with the G13 readiness budget, then G12: the
    //    long-lived client is created ONLY against a answered server.
    const launcher = this.launcherFactory({
      config: {
        mode: this.config.milvus.mode,
        ...(this.config.milvus.address === '' ? {} : { address: this.config.milvus.address }),
        dataDir: this.config.milvus.dbPath,
        // TASK-013: '' is the unset sentinel, so the key is omitted and the
        // launcher's resolveUvx sweep runs; a configured path is already
        // home-expanded and is taken verbatim by the launcher.
        ...(this.config.milvus.uvxPath === '' ? {} : { uvxPath: this.config.milvus.uvxPath }),
      },
      // One host fact set drives the launcher's resolution, install, and
      // kill path too (TASK-009): it never reads process facts on its own.
      hostFacts: this.hostFacts,
      readinessTimeoutMs: this.config.milvus.readinessTimeoutMs,
      log: (message) => { this.log.warn(message) },
    })
    this.launcher = launcher
    let address: string
    try {
      const started = await launcher.start()
      address = started.address
      this.milvusVersion = started.version
    } catch (error: unknown) {
      // Degraded, not dead: status reports, search answers
      // IndexOfflineError, the harness never sees a crash.
      this.milvusError = describeError(error)
      this.phase = 'degraded'
      this.log.error(`memory index degraded: milvus start failed: ${this.milvusError}`)
      return
    }

    try {
      const client = await this.clientFactory(address)
      this.client = client

      // 2. Collection; dim/sparse drift is answered by a rebuild plus a
      //    forced full reindex (the vault state files are dropped so the
      //    indexer treats every file as new against the rebuilt collection).
      const collection = await ensureCollection(client, { dim: this.config.vectorDim })
      if (collection.needsRebuild) {
        this.log.warn(
          `collection drift (stored dim ${collection.storedDim ?? 'unknown'}, wanted `
          + `${this.config.vectorDim}); rebuilding and forcing a full reindex`,
        )
        await rebuildCollection(client, { dim: this.config.vectorDim })
        this.dropVaultStateFiles()
      }

      // 3. Indexer background start (full-scan + watchers).
      this.indexer = this.buildIndexer()
      this.indexer.start()
    } catch (error: unknown) {
      this.milvusError = describeError(error)
      this.phase = 'degraded'
      this.log.error(`memory index degraded after readiness: ${this.milvusError}`)
      return
    }

    this.phase = 'ready'
  }

  // Current vault registry (config + card + provisioned default), loaded
  // and validated once; reads vaults.json without ever writing it.
  private loadRegistry(): VaultRegistryView {
    if (this.registry !== null) return this.registry
    // probe as FsProbe over this.fs: the two existence reads core
    // resolveVaults performs (FsProbe stays core-owned; TASK-006 A3
    // direction adjudication).
    const probe: FsProbe = {
      exists: (path) => this.fs.exists(path),
      realpath: (path) => this.fs.realpath(path),
    }
    const settings = resolveVaults(this.config.vaults, probe)
    const card = resolveVaults(this.readVaultsFile(), probe)
    const vaults: VaultEntry[] = []
    const seen = new Set<string>()
    for (const vault of settings.vaults) {
      vaults.push({ ...vault, source: 'settings' })
      seen.add(vault.path)
    }
    for (const vault of card.vaults) {
      if (seen.has(vault.path)) {
        this.log.warn(`vaults.json entry ${vault.path} duplicates a settings vault; ignored`)
        continue
      }
      vaults.push({ ...vault, source: 'card' })
      seen.add(vault.path)
    }
    for (const rejection of [...settings.rejected, ...card.rejected]) {
      this.log.warn(`vault ${rejection.config.path} rejected (${rejection.kind}); not registered`)
    }
    // An already-provisioned default vault stays visible across restarts:
    // provisionCore pushes it only for a fresh tree and persistVaultsFile
    // deliberately never stores source 'default' entries. The seen set
    // covers a card or settings vault registered at the default path.
    if (firstSharedVault(vaults) === null) {
      const provisioned = this.provisionedDefaultPath()
      if (provisioned !== null && !seen.has(provisioned)) {
        vaults.push(this.defaultVaultEntry(provisioned))
        seen.add(provisioned)
      }
    }
    this.registry = { vaults }
    return this.registry
  }

  // ProvisionedDefaultPath returns the canonical default-vault path when
  // provisionedDefaultVault's tree evidence is on disk (root AND
  // `.obsidian-mem/metadata/` exist), else null. The one naming of that
  // evidence; loadRegistry uses it to keep the plugin's default visible
  // across restarts, and a hand-made tree of the same shape qualifies.
  private provisionedDefaultPath(): string | null {
    const path = defaultVaultPath(this.hostFacts.home)
    if (!this.fs.exists(path) || !this.fs.exists(metadataDir(path))) {
      return null
    }
    return this.canonicalize(path)
  }

  // DefaultVaultEntry is the one shape of the auto-provisioned default
  // vault's registry row, mirroring core provisionDefaultVault's
  // VaultConfig. It feeds both provisionCore's fresh push and loadRegistry's
  // on-disk inclusion, so the two can never drift.
  private defaultVaultEntry(path: string): VaultEntry {
    return {
      path,
      mode: VAULT_MODE_SHARED,
      globalFile: GLOBAL_MEMORY_FILE_DEFAULT,
      source: 'default',
    }
  }

  // Card vaults from <stateDir>/vaults.json; a corrupt file is logged and
  // treated as empty (self-healing persistence), never a dead plugin.
  // Entries missing globalFile (files written before TASK-004) reach core
  // resolveVaults without the key and default through resolveGlobalFile.
  private readVaultsFile(): VaultFileEntry[] {
    const raw = this.fs.readFile(this.vaultsFilePath())
    if (raw === null) return []
    try {
      const parsed = JSON.parse(raw) as Partial<VaultFileRecord>
      return Array.isArray(parsed.vaults)
        ? parsed.vaults
          .filter((v): v is VaultFileEntry & { path: string; mode: string } => (
            typeof v?.path === 'string' && typeof v?.mode === 'string'
          ))
          .map((v) => ({
            path: v.path,
            mode: v.mode,
            // A non-string globalFile (hand-edited junk) is dropped so the
            // core default, not the junk, wins.
            ...(typeof v.globalFile === 'string' ? { globalFile: v.globalFile } : {}),
          }))
        : []
    } catch (error: unknown) {
      this.log.warn(`vaults.json unreadable (${this.vaultsFilePath()}): ${describeError(error)}; starting empty`)
      return []
    }
  }

  private persistVaultsFile(): void {
    const registry = this.loadRegistry()
    const record: VaultFileRecord = {
      version: VAULTS_FILE_VERSION,
      vaults: registry.vaults
        .filter((entry) => entry.source === 'card')
        .map((entry) => ({
          path: entry.path,
          mode: entry.mode,
          // The file stores the resolved value, so every rewrite makes old
          // files self-describing; loading still tolerates a missing key.
          globalFile: entry.globalFile,
        })),
    }
    this.fs.mkdirp(this.stateDirPath())
    this.writeAtomic(this.vaultsFilePath(), `${JSON.stringify(record, null, 2)}\n`)
  }

  /**
   * ApplySettingsOverrides merges the whitelisted card overrides from
   * settings.json over the validated row config, card winning per leaf key
   * (the card edit is the newer user intent). A merged value that fails
   * schema re-validation (hand-edited junk) falls back to the row-only
   * config with a warn: a bad settings file costs its own edits, never the
   * boot. Runs before resolveServiceConfig.
   */
  private applySettingsOverrides(resolved: ResolvedObsidianMemConfig): ResolvedObsidianMemConfig {
    const overrides = this.readSettingsOverrides()
    if (Object.keys(overrides).length === 0) return resolved
    const merged = validateMergedCardSettings(resolved, overrides)
    if (merged.issues !== undefined) {
      this.log.warn(
        `${SETTINGS_FILE_NAME} overrides rejected: `
        + `${merged.issues.map((issue) => issue.message).join('; ')}; using the row config only`,
      )
      return resolved
    }
    return merged.value
  }

  // Card overrides from settings.json: a missing file answers {}, a corrupt
  // one is logged and answers {} (self-healing persistence, the vaults.json
  // precedent), a version newer than this plugin's is ignored, and keys
  // outside CARD_SETTINGS_KEYS are dropped with a warn naming them.
  private readSettingsOverrides(): Record<string, unknown> {
    const path = this.settingsFilePath()
    const raw = this.fs.readFile(path)
    if (raw === null) return {}
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch (error: unknown) {
      this.log.warn(`${SETTINGS_FILE_NAME} unreadable (${path}): ${describeError(error)}; starting without overrides`)
      return {}
    }
    if (!isRecord(parsed)) {
      this.log.warn(`${SETTINGS_FILE_NAME} malformed (${path}); starting without overrides`)
      return {}
    }
    const record = parsed as Partial<SettingsFileRecord>
    if (typeof record.version === 'number' && record.version > SETTINGS_FILE_VERSION) {
      this.log.warn(
        `${SETTINGS_FILE_NAME} version ${String(record.version)} is newer than this plugin understands; `
        + 'ignoring its overrides',
      )
      return {}
    }
    if (!isRecord(record.overrides)) return {}
    const dropped: string[] = []
    const kept = filterCardSettingsTree(record.overrides, dropped)
    if (dropped.length > 0) {
      this.log.warn(`ignoring non card-editable ${SETTINGS_FILE_NAME} keys: ${dropped.join(', ')}`)
    }
    return kept
  }

  // CommitCardSettings is the ONE persistence tail both updateCardSettings
  // and resetCardSettings share, and the home of the single in-flight
  // guard (TASK-004): while one apply chain runs, any other commit throws
  // (rejects at the public boundary) before it persists. The chain itself
  // (applyCardSettings) persists, carries, escalates, then answers the
  // fresh view (so restartPending reflects what the escalation did not
  // apply in-process).
  private commitCardSettings(overrides: Record<string, unknown>): Promise<CardSettingsView> {
    if (this.cardSettingsApplying !== null) {
      throw new Error(
        'obsidian-mem card settings rejected: another apply is still in flight; retry once it answers',
      )
    }
    const applying = this.applyCardSettings(overrides)
    this.cardSettingsApplying = applying
    const clear = (): void => {
      if (this.cardSettingsApplying === applying) this.cardSettingsApplying = null
    }
    applying.then(clear, clear)
    return applying
  }

  // The apply chain behind commitCardSettings: snapshot the persisted
  // view, write the record atomically, carry vaults.json forward when the
  // persisted milvus.dbPath moved, run the single live-apply call site,
  // then answer the fresh view.
  private async applyCardSettings(overrides: Record<string, unknown>): Promise<CardSettingsView> {
    const before = this.effectiveCardSettings().settings
    this.persistSettingsOverrides(overrides)
    const after = this.effectiveCardSettings().settings
    const changed = differingCardSettingsPaths(before, after)
    if (changed.includes('milvus.dbPath')) {
      this.copyVaultsFileToStateDir(dbStateDir(after.milvus.dbPath))
    }
    await this.escalateCardSettings(changed, after)
    return this.cardSettings()
  }

  // EffectiveCardSettings is the persisted view cardSettings displays: the
  // profile row re-merged with settings.json and run through
  // resolveServiceConfig, so `~` and the '' sentinels in a stored override
  // expand exactly like row values, the slice carries resolved paths, and
  // an `unset` leaf really returns its row value (this.config may still
  // carry the value it booted with). A merged draft that fails schema
  // validation (a file hand-edited after boot) answers the running values
  // instead, the boot fallback mirrored; `overrides` always answer exactly
  // what the file stored.
  private effectiveCardSettings(): {
    settings: CardEditableConfig
    overrides: CardEditablePartial
  } {
    const overrides = this.readSettingsOverrides()
    const merged = validateMergedCardSettings(this.rowConfig, overrides)
    const settings = merged.issues === undefined
      ? cardEditableSlice(resolveServiceConfig(merged.value, this.hostFacts.home))
      : cardEditableSlice(this.config)
    return { settings, overrides: overrides as CardEditablePartial }
  }

  private persistSettingsOverrides(overrides: Record<string, unknown>): void {
    const record: SettingsFileRecord = { version: SETTINGS_FILE_VERSION, overrides }
    this.fs.mkdirp(this.settingsDirPath())
    this.writeAtomic(this.settingsFilePath(), `${JSON.stringify(record, null, 2)}\n`)
  }

  // CopyVaultsFileToStateDir carries the live vaults.json into targetDir
  // best-effort when a persisted milvus.dbPath change moves where the next
  // host start reads it, so card-registered vaults survive the restart.
  // settings.json itself stays anchored (settingsFilePath); a missing
  // current file is the empty answer, and a failed copy only warns.
  private copyVaultsFileToStateDir(targetDir: string): void {
    try {
      const contents = this.fs.readFile(this.vaultsFilePath())
      if (contents === null) return
      this.fs.mkdirp(targetDir)
      this.writeAtomic(join(targetDir, VAULTS_FILE_NAME), contents)
    } catch (error: unknown) {
      this.log.warn(`vaults.json carry to ${targetDir} failed: ${describeError(error)}`)
    }
  }

  // EscalateCardSettings is the single live-apply call site for an accepted
  // card change (TASK-004), the smallest safe escalation per changed class.
  // It mutates this.config ONLY (INVARIANT: never the rowConfig base) by
  // replacing whole nested groups, then re-forms what the change touches:
  //   budgets.*: object swap; every consumer reads budgets at call time.
  //     budgets.thinkShotsPerTurn additionally rebases the boot-baked
  //     SessionRegistry cap through the view's setter.
  //   git.*: object swap only; the git consumers (TASK-004+) read
  //     config.git at call time, so no subsystem re-forms for the swap.
  //   llm.*: object swap plus restartIndexer (buildIndexer reads config.llm).
  //   vectorDim / model.id / model.cacheDir: config swap, drop the lazy
  //     embedder (the hooks.embedder seam stays authoritative), and when
  //     ready re-run the index-stack collection-rebuild pair (rebuild +
  //     dropVaultStateFiles) before restartIndexer on a width move. Same
  //     width or a cacheDir-only move is just restartIndexer: chunk ids bake
  //     modelId+vectorDim, so the indexer's state diff re-embeds changed
  //     content and stale-deletes the old rows by itself. Not yet
  //     provisioned: the config mutation is enough; provisioning picks the
  //     new values up (dim drift is answered at the collection step the
  //     same way).
  //   milvus.dbPath: persist-only by plan decision; the subsystems keep the
  //     old dir until a restart, and cardSettings' restartPending reports
  //     it (the commit tail's vaults.json carry is its one in-process
  //     effect).
  // An apply landing during 'provisioning' waits the pass out first: that
  // collection-rebuild pair may already have run against the pre-change
  // config, and no client exists before it. A failed re-form restores the
  // snapshotted
  // values so the previous config stays applied, then answers a
  // validation-style error.
  private async escalateCardSettings(
    changed: readonly string[],
    target: CardEditableConfig,
  ): Promise<void> {
    if (changed.length === 0) {
      return
    }
    if (this.phase === 'provisioning' && this.access !== null) {
      // Wait out the in-flight pass, failure included: the phase settles,
      // and a config-only apply stays correct when it never reaches ready.
      // The stack promise carries the whole pass (core chained in) and
      // never rejects, so the collection-rebuild pair is never mid-flight
      // under a swapped config.
      await this.access.stack
    }

    const budgetsChanged = changed.some((key) => key.startsWith('budgets.'))
    const llmChanged = changed.some((key) => key.startsWith('llm.'))
    const gitChanged = changed.some((key) => key.startsWith('git.'))
    const embedderChanged = changed.some((key) => EMBEDDER_CARD_SETTINGS_KEYS.includes(key))
    const dimChanged = changed.includes('vectorDim')
    const thinkShotsChanged = changed.includes('budgets.thinkShotsPerTurn')

    // Snapshot every field this escalation may swap; the catch restores it.
    const previous = {
      budgets: this.config.budgets,
      llm: this.config.llm,
      git: this.config.git,
      model: this.config.model,
      vectorDim: this.config.vectorDim,
      embedder: this.embedderStore,
    }

    if (budgetsChanged) this.config.budgets = { ...target.budgets }
    if (llmChanged) this.config.llm = { ...target.llm }
    if (gitChanged) this.config.git = { ...target.git }
    if (changed.includes('model.id') || changed.includes('model.cacheDir')) {
      // The model group swap keeps the non-card dtype leaf untouched.
      this.config.model = {
        ...this.config.model,
        id: target.model.id,
        cacheDir: target.model.cacheDir,
      }
    }
    if (dimChanged) this.config.vectorDim = target.vectorDim
    if (thinkShotsChanged) {
      this.sessionRegistryValue?.setThinkShotsPerTurn(this.config.budgets.thinkShotsPerTurn)
    }
    if (embedderChanged && !this.embedderSeamProvided) {
      this.embedderStore = null
    }

    if (!llmChanged && !embedderChanged) {
      // Pure budgets patch: call-time readers need no further work.
      return
    }

    try {
      const client = this.client
      if (dimChanged && this.phase === 'ready' && client !== null) {
        const collection = await ensureCollection(client, { dim: this.config.vectorDim })
        if (collection.needsRebuild) {
          this.log.warn(
            `card settings: vectorDim moved to ${String(this.config.vectorDim)} `
            + `(stored dim ${String(collection.storedDim ?? 'unknown')}); rebuilding the `
            + 'collection and forcing a full reindex',
          )
          await rebuildCollection(client, { dim: this.config.vectorDim })
          this.dropVaultStateFiles()
        }
      }
      // No-op while the index is not live; provisioning picks the swap up.
      this.restartIndexer()
    } catch (error: unknown) {
      this.config.budgets = previous.budgets
      this.config.llm = previous.llm
      this.config.git = previous.git
      this.config.model = previous.model
      this.config.vectorDim = previous.vectorDim
      if (thinkShotsChanged) {
        this.sessionRegistryValue?.setThinkShotsPerTurn(previous.budgets.thinkShotsPerTurn)
      }
      if (embedderChanged && !this.embedderSeamProvided) {
        this.embedderStore = previous.embedder
      }
      // restartIndexer stops the old manager before building the new one,
      // so the rollback re-forms over the restored config rather than
      // leaving a stopped indexer in place.
      try {
        this.restartIndexer()
      } catch (restoreError: unknown) {
        this.log.error(`card settings rollback re-form failed: ${describeError(restoreError)}`)
      }
      this.log.error(
        `card settings apply failed; previous values stay applied: ${describeError(error)}`,
      )
      throw new Error(
        `obsidian-mem card settings apply failed: ${describeError(error)}`,
        { cause: error },
      )
    }
  }

  private writeAtomic(path: string, contents: string): void {
    const tmp = `${path}.obsidian-mem.tmp`
    this.fs.writeFile(tmp, contents)
    this.fs.rename(tmp, path)
  }

  // <dbPath>/state mirrors core's stateDir(homedir) = dbDir/state for the
  // default dbPath, and follows a custom dbPath otherwise; dbStateDir keeps
  // the segment with core's layout definition.
  private stateDirPath(): string {
    return dbStateDir(this.config.milvus.dbPath)
  }

  private vaultsFilePath(): string {
    return join(this.stateDirPath(), VAULTS_FILE_NAME)
  }

  // settings.json anchors at the FIXED core stateDir(homedir), not the
  // config-derived stateDirPath(): a pending milvus.dbPath override lives
  // in this very file, so the file may never move with dbPath, or loading
  // it would be chicken-and-egg on exactly that knob. vaults.json keeps its
  // dbPath-derived location. This is the file's one anchor derivation.
  private settingsDirPath(): string {
    return stateDir(this.hostFacts.home)
  }

  private settingsFilePath(): string {
    return join(this.settingsDirPath(), SETTINGS_FILE_NAME)
  }

  // vaultFs as VaultFs over this.fs: the view core's provisioning helpers
  // receive (VaultFs stays core-owned; TASK-006 A3 direction
  // adjudication).
  private vaultFs(): VaultFs {
    return {
      exists: (path) => this.fs.exists(path),
      realpath: (path) => this.fs.realpath(path),
      mkdirp: (path) => { this.fs.mkdirp(path) },
      readFile: (path) => this.fs.readFile(path),
      writeFile: (path, contents) => { this.fs.writeFile(path, contents) },
    }
  }

  private canonicalize(path: string): string {
    return this.fs.exists(path) ? this.fs.realpath(path) : path
  }

  private duplicateVaultMessage(existing: VaultEntry, mode: VaultMode): string {
    const owner = existing.source === 'settings'
      ? 'the obsidian-mem-service row config.vaults (manage it there)'
      : existing.source === 'default'
        ? 'lazy provisioning (it is the default memory vault)'
        : 'the Obsidian Mem settings card'
    return `obsidian-mem addVault: ${existing.path} is already registered as `
      + `${existing.mode === mode ? 'the same mode by ' : `mode ${existing.mode} by `}${owner}`
  }

  private getEmbedder(): Embedder {
    this.embedderStore ??= createEmbedder({
      modelId: this.config.model.id,
      vectorDim: this.config.vectorDim,
      dtype: this.config.model.dtype,
      // resolveServiceConfig already fills the default; the '' check keeps a
      // hand-built resolved config from handing transformers.js an empty
      // env.cacheDir (createEmbedder would pass it through verbatim).
      cacheDir: this.config.model.cacheDir === ''
        ? modelCacheDir(this.hostFacts.home)
        : this.config.model.cacheDir,
    })
    return this.embedderStore
  }

  private buildIndexer(): IndexerLike {
    const options: ConstructorParameters<typeof IndexerManager>[0] = {
      vaults: this.listVaults(),
      embedder: this.getEmbedder(),
      // SDK `MilvusClient` cast to the IndexWriter slice; see the search()
      // casts for why the structural cast is needed.
      writer: this.client as unknown as IndexWriter,
      // The whole resolved `llm` group is the refiner's config, so a new llm
      // leaf reaches the pass without a stop here. apiKeyEnv rides even as
      // '': the refiner reads '' as "inert" and an omitted name as "no auth,
      // fire anyway".
      ...(this.config.llm.enabled ? { llm: { ...this.config.llm } } : {}),
      log: (message) => { this.log.debug(`[indexer] ${message}`) },
    }
    if (this.indexerFactory !== null) {
      return this.indexerFactory(options)
    }
    return new IndexerManager(options)
  }

  // Re-form the manager after a vault add/remove so the new registry is
  // watched/indexed without a restart. Cheap: watchers close, indexers
  // re-diff their state files (no re-embed for unchanged files).
  private restartIndexer(): void {
    if (this.indexer === null || this.client === null) {
      return
    }
    const previous = this.indexer
    previous.stop()
    this.indexer = this.buildIndexer()
    this.indexer.start()
  }

  // Drop each vault's indexer state file (and stale tmp) so the next run
  // treats every file as new: the forced full reindex after a collection
  // rebuild. Best-effort per vault; a missing file is the empty answer.
  private dropVaultStateFiles(): void {
    for (const vault of this.listVaults()) {
      for (const suffix of ['', STATE_FILE_TMP_SUFFIX]) {
        const statePath = `${indexStatePath(vault.path)}${suffix}`
        try {
          if (this.fs.exists(statePath)) {
            this.fs.unlink(statePath)
          }
        } catch (error: unknown) {
          this.log.warn(`state reset skipped for ${statePath}: ${describeError(error)}`)
        }
      }
    }
  }

  // Delete the vault's rows in the collection (TASK-030 removeVault). The
  // stored `vault` column is the path truncated to the column width, so
  // the filter uses the same truncation.
  private async dropVaultChunks(path: string): Promise<void> {
    const client = this.client
    if (client === null) {
      return
    }
    try {
      await client.delete({
        collection_name: MILVUS_COLLECTION,
        filter: `${MILVUS_FIELDS.vault} == ${quoteExpr(vaultKey(path))}`,
      })
    } catch (error: unknown) {
      this.log.warn(`chunk delete failed for vault ${path}: ${describeError(error)}`)
    }
  }

  // Registry lookup for the search result `vault` column value.
  private modeForVaultValue(value: string): VaultMode | undefined {
    return this.listVaults().find((entry) => vaultKey(entry.path) === value)?.mode
  }

  private registerTeardown(): void {
    if (this.teardownRegistered) return
    this.teardownRegistered = true
    this.ctx.effect(() => () => this.stop(), `${OBSIDIAN_MEM_SEAM}.effects`)
  }

  private async teardown(): Promise<void> {
    await this.boundedFollowUpFlush()
    this.indexer?.stop()
    const launcher = this.launcher
    this.launcher = null
    if (launcher !== null) {
      try {
        await launcher.dispose()
      } catch (error: unknown) {
        this.log.warn(`milvus launcher dispose failed: ${describeError(error)}`)
      }
    }
    const client = this.client
    this.client = null
    if (client !== null) {
      try {
        await client.closeConnection()
      } catch (error: unknown) {
        this.log.warn(`milvus client close failed: ${describeError(error)}`)
      }
    }
  }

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
  private async boundedFollowUpFlush(): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined
    const cap = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => {
        resolve('timeout')
      }, TEARDOWN_FLUSH_TIMEOUT_MS)
      timer.unref?.()
    })
    try {
      const outcome = await Promise.race([
        this.flushWriteFollowUps().then(() => 'drained' as const),
        cap,
      ])
      if (outcome === 'timeout') {
        this.log.warn(
          `memory follow-up flush timed out after ${TEARDOWN_FLUSH_TIMEOUT_MS}ms; `
          + `${this.pendingFollowUps.size} follow-up chain(s) still unsettled and dropped `
          + '(the next start re-indexes from the state-file diff)',
        )
      }
    } catch (error: unknown) {
      this.log.warn(`memory follow-up flush failed: ${describeError(error)}`)
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer)
      }
    }
  }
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
export function withObsidianMemHooks(hooks: ObsidianMemHooks): typeof ObsidianMemService {
  return class extends ObsidianMemService {
    constructor(ctx: Context, config: ObsidianMemConfig = {}) {
      super(ctx, config, hooks)
    }
  }
}

/** DefaultUvxPrewarm warms the uv cache for the pinned milvus-lite wheel. */
function defaultUvxPrewarm(command: string, args: readonly string[]): void {
  // Detached from any lifecycle: if uvx is absent or fails, the launcher's
  // own ensureUvx path is unchanged; this only shaves the first-start wait.
  const child = spawn(command, [...args], { stdio: 'ignore', detached: false })
  child.on('error', () => {
    // This listener is the guarantee that keeps a missing uvx off the host's
    // uncaught channel: an 'error' event with no listener is rethrown as an
    // uncaughtException through Node (TASK-005). Nothing warmed; the
    // launcher's own ensureUvx path is unchanged.
  })
  child.unref()
}

// Expr literal quoting, matching search.ts's filter escaping.
function quoteExpr(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

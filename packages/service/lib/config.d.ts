/**
 * The obsidianMem plugin Config: one Standard-Schema (cordis `Config` slot)
 * whose resolved values are the defaults, so a mounted `{}` is a complete
 * config, plus {@link resolveServiceConfig}, the only place `~` expands and
 * relative paths become absolute.
 *
 * The schema is hand-rolled (no zod/schemastery dependency, and core keeps
 * its "no gray-matter-style deps" reach): unknown keys never throw. They are
 * collected onto the resolved value under {@link UNKNOWN_CONFIG_KEYS} so the
 * service can warn once through the plugin logger (warn-don't-die), and they
 * never reach the resolved config the plugin runs on. Wrong types and
 * out-of-enum values DO fail validation: cordis then fails the fiber loudly
 * instead of the plugin silently running on garbage.
 * @module dsh-plugin-obsidian-mem/service/config
 */
import type { Plugin } from '@deepseek-ai/cordis';
import type { VaultConfig } from '../../core/lib/index.js';
/** G13: cold uvx on an empty cache can exceed 400 s (1.3 GB wheels). */
export declare const DEFAULT_READINESS_TIMEOUT_MS = 600000;
/**
 * DEFAULT_LLM_TIMEOUT_MS caps one keyword-LLM chat request. The 2026-11-30
 * endpoint measurement put the short refine prompt's p50 at 23,799 ms, and
 * real prompts run to the 6,000-char input cap, so the old 15 s literal
 * aborted every call; 45 s clears the full-prompt tail.
 */
export declare const DEFAULT_LLM_TIMEOUT_MS = 45000;
/**
 * DEFAULT_LLM_GROUP is the inert `llm` group: the pass off, nothing
 * configured, the default timeout. It seeds the config defaults and the
 * LlmRefiner's no-config constructor, so the inert shape has one home.
 * Readers spread a copy; the shared object itself is never handed out.
 */
export declare const DEFAULT_LLM_GROUP: ResolvedLlmGroup;
/** One card-managed dreaming trigger row (mirrors the DSH schedule shapes). */
export interface DreamingSchedule {
    id: string;
    label: string;
    /** cron expression; XOR everySeconds. */
    expression?: string;
    /** fixed interval seconds; XOR expression. */
    everySeconds?: number;
}
/**
 * MountedVaultEntry is one `vaults` row as it arrives in config: mode
 * defaults to shared and globalFile to the layout default during validation.
 */
export interface MountedVaultEntry {
    path: string;
    mode?: string;
    globalFile?: string;
}
/**
 * ResolvedVaultEntry is one validated `vaults` row: mode and globalFile are
 * present, paths still raw. After resolveServiceConfig absolutizes the path
 * the entry is a core VaultConfig.
 */
export interface ResolvedVaultEntry {
    path: string;
    mode: string;
    globalFile: string;
}
/**
 * MountedLlmGroup is the `llm` row as it arrives in config: the optional
 * keyword-extraction pass, every leaf optional (validation defaults them).
 */
export interface MountedLlmGroup {
    enabled?: boolean;
    baseUrl?: string;
    model?: string;
    /** Env var NAME holding the bearer key; '' (the default) names no env var, so the pass stays inert. */
    apiKeyEnv?: string;
    /** Per-request chat timeout in ms; must be a positive integer. */
    timeoutMs?: number;
}
/**
 * ResolvedLlmGroup is the validated `llm` group the service runs on, the
 * card-editable slice shape, and the shape buildIndexer hands the LlmRefiner:
 * one declaration, so renaming an llm knob touches one type instead of three
 * (the CARD_SETTINGS_KEYS rows still list the leaves by path).
 */
export interface ResolvedLlmGroup {
    enabled: boolean;
    baseUrl: string;
    model: string;
    apiKeyEnv: string;
    timeoutMs: number;
}
/**
 * MountedGitGroup is the `git` row as it arrives in config: the
 * git-versioning gate plus the churn tunables, every leaf optional
 * (validation defaults them from the core churn constants).
 */
export interface MountedGitGroup {
    enabled?: boolean;
    /** Whole percent; a path must churn in more than this share of the window to stress the dream. */
    churnThresholdPercent?: number;
    /** How many of the most recent commits the churn window inspects. */
    churnWindowCommits?: number;
}
/**
 * ResolvedGitGroup is the validated `git` group the service runs on, the
 * card-editable slice shape, and the escalation swap shape: one
 * declaration, so renaming a git knob touches one type instead of three
 * (the CARD_SETTINGS_KEYS rows still list the leaves by path).
 */
export interface ResolvedGitGroup {
    enabled: boolean;
    churnThresholdPercent: number;
    churnWindowCommits: number;
}
/** Mounted (pre-default) config shape: every field optional. */
export interface ObsidianMemConfig {
    vaults?: MountedVaultEntry[];
    vectorDim?: number;
    /** cacheDir: an omitted (default) value takes core modelCacheDir(homedir) at resolveServiceConfig time. */
    model?: {
        id?: string;
        dtype?: string;
        cacheDir?: string;
    };
    milvus?: {
        mode?: string;
        address?: string;
        dbPath?: string;
        readinessTimeoutMs?: number;
        /** spawn mode: uvx program used verbatim instead of the resolveUvx sweep; '' (the default) resolves. */
        uvxPath?: string;
    };
    budgets?: {
        turnStartRecallTokens?: number;
        globalMemoryTokens?: number;
        recallSpendTokens?: number;
        readSections?: number;
        readSectionTokens?: number;
        searchTopK?: number;
        thinkShotsPerTurn?: number;
    };
    llm?: MountedLlmGroup;
    dreaming?: {
        schedules?: DreamingSchedule[];
        /** Dream agent model override; '' uses the session default model. */
        model?: string;
        /** Pairwise cosine at or above which notes join a merge cluster. */
        nearDuplicateThreshold?: number;
    };
    git?: MountedGitGroup;
}
/** The fully defaulted config the service runs on (paths still raw). */
export interface ObsidianMemResolvedConfig {
    /** globalFile is resolved: blank or omitted takes GLOBAL_MEMORY_FILE_DEFAULT via core resolveGlobalFile. */
    vaults: ResolvedVaultEntry[];
    vectorDim: number;
    /** cacheDir: never '' after resolveServiceConfig; an omitted knob takes core modelCacheDir(homedir). */
    model: {
        id: string;
        dtype: string;
        cacheDir: string;
    };
    milvus: {
        mode: 'spawn' | 'external';
        address: string;
        dbPath: string;
        readinessTimeoutMs: number;
        uvxPath: string;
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
    /** The keyword-extraction pass; every consumer reads this resolved group. */
    llm: ResolvedLlmGroup;
    dreaming: {
        schedules: DreamingSchedule[];
        model: string;
        nearDuplicateThreshold: number;
    };
    /** Gate for git-versioning shared vaults plus the churn tunables; every consumer reads this resolved group. */
    git: ResolvedGitGroup;
}
/** The config after path resolution: vault paths and dbPath are absolute. */
export interface ResolvedObsidianMemConfig extends ObsidianMemResolvedConfig {
    /** Mode narrowed by schema validation (VAULT_MODES membership); entries are core VaultConfigs. */
    vaults: VaultConfig[];
}
/**
 * UNKNOWN_CONFIG_KEYS carries the dot-joined paths of unknown config keys
 * the schema collected during validation (non-enumerable symbol property on
 * the resolved value). The service logs them once; nothing else reads them.
 */
export declare const UNKNOWN_CONFIG_KEYS: unique symbol;
/** The plugin `Config` slot shape cordis validates the mounted row config against. */
type ConfigSchema = NonNullable<Plugin.Base<ResolvedObsidianMemConfig>['Config']>;
/** One validation issue: a message plus its config path. */
export interface ConfigIssue {
    message: string;
    path: (string | number)[];
}
/** The synchronous validation result of {@link validateObsidianMemConfig}. */
export type ObsidianMemConfigValidation = {
    value: ResolvedObsidianMemConfig;
    issues: undefined;
} | {
    issues: readonly ConfigIssue[];
};
/**
 * CARD_SETTINGS_KEYS whitelists the config leaf dot-paths the settings card
 * may edit and persist to settings.json (the README Configuration table).
 * The service override filter, the ui route descriptions, and the tests all
 * read this one list, so the card cannot drift from what is persistable.
 * milvus.mode/address/readinessTimeoutMs/uvxPath and model.dtype are infra
 * knobs and stay profile-row-config only.
 */
export declare const CARD_SETTINGS_KEYS: readonly string[];
/**
 * CardEditableConfig is the config slice the settings card edits: exactly
 * the {@link CARD_SETTINGS_KEYS} leaves in nested shape (the settings tests
 * pin it against the list). Values are the RESOLVED forms the service runs
 * on: paths home-expanded, and a cleared `model.cacheDir` / `milvus.dbPath`
 * already carrying the core layout default, never the `''` sentinel.
 */
export interface CardEditableConfig {
    vectorDim: number;
    model: {
        id: string;
        cacheDir: string;
    };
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
    /** The card-editable keyword-LLM leaves, the same resolved group. */
    llm: ResolvedLlmGroup;
    git: ResolvedGitGroup;
}
/**
 * CardEditablePartial is {@link CardEditableConfig} with every group and
 * every leaf optional in turn, the nested-partial shape of a settings
 * patch `set` and of the stored settings.json overrides. A present group
 * overrides only the leaves it carries; an absent key means "fall back to
 * the profile row", never "clear".
 */
export type CardEditablePartial = {
    [Key in keyof CardEditableConfig]?: CardEditableConfig[Key] extends object ? {
        [Leaf in keyof CardEditableConfig[Key]]?: CardEditableConfig[Key][Leaf];
    } : CardEditableConfig[Key];
};
/** The default budgets table (core constants are the single source;
 * thinkShotsPerTurn has no core constant: TASK-043 is its consumer).
 * Exported so the Configuration pane's placeholder copy pins against it
 * (client configuration.spec.ts) instead of drifting as a second literal. */
export declare const DEFAULT_BUDGETS: {
    readonly turnStartRecallTokens: 1200;
    readonly globalMemoryTokens: 2860;
    readonly recallSpendTokens: 40000;
    readonly readSections: 2;
    readonly readSectionTokens: 350;
    readonly searchTopK: 6;
    readonly thinkShotsPerTurn: 3;
};
/** Defaults returns the whole shipped default config table (raw sentinels
 * included). Exported for the card defaults slice (card-settings.ts); the
 * shipped digits have no other writable home. */
export declare function defaults(): ObsidianMemResolvedConfig;
/** ObsidianMemConfigSchema validates a mounted row config and defaults it whole. */
export declare const ObsidianMemConfigSchema: ConfigSchema;
/**
 * GlobalFileShapeIssue returns the validation phrase for why a resolved
 * (already defaulted) globalFile is not a vault-root-relative path, or null
 * when it is fine. The row-config schema and the service's addVault share it
 * so the structural rule (no leading `/`, no `..` segment) has one
 * definition; the blank default itself lives in core resolveGlobalFile.
 */
export declare function globalFileShapeIssue(resolved: string): string | null;
/**
 * ResolveServiceConfig expands `~`, absolutizes every vault path,
 * milvus.uvxPath, and relative knob value against the home, and fills the
 * dbPath and model.cacheDir defaults from core dbDir and modelCacheDir. It
 * is the only place $HOME enters the config (mirrors core's homedir-argument
 * discipline).
 */
export declare function resolveServiceConfig(config: ObsidianMemResolvedConfig, homedir: string): ResolvedObsidianMemConfig;
/**
 * ExpandHomePath turns a leading `~` into home and resolves a relative path
 * against it; absolute paths pass through unchanged.
 */
export declare function expandHomePath(path: string, home: string): string;
/** VaultKey is the vault identity stored in the Milvus `vault` column. */
export declare function vaultKey(path: string): string;
/**
 * ValidateObsidianMemConfig is the schema's synchronous validator, exported
 * so the service class can re-validate a hand-passed config object the same
 * way cordis validated the mounted row (idempotent on already-resolved
 * values, and it carries the unknown-key list onto the result).
 */
export declare function validateObsidianMemConfig(value: unknown): ObsidianMemConfigValidation;
/**
 * IsRecord reports whether a value is a non-null, non-array object. The
 * config validator and the card-settings tree walkers share this one
 * guard instead of keeping a copy each.
 */
export declare function isRecord(value: unknown): value is Record<string, unknown>;
export {};
//# sourceMappingURL=config.d.ts.map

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
import { isAbsolute, join, resolve } from 'node:path';
import { dbDir, DEFAULT_CHURN_THRESHOLD_PERCENT, DEFAULT_CHURN_WINDOW_COMMITS, DEFAULT_MODEL_ID, DREAM_NEAR_DUPLICATE_THRESHOLD, GLOBAL_MEMORY_TOKENS, isVaultMode, isVectorDim, MILVUS_SCALAR_MAX_LENGTHS, modelCacheDir, RECALL_READ_MAX_SECTIONS, RECALL_READ_SECTION_TOKENS, RECALL_SPEND_TOKENS, RECALL_TURN_START_TOKENS, resolveGlobalFile, SEARCH_DEFAULT_TOP_K, TRANSFORMERS_PIPELINE_OPTIONS, VAULT_MODE_SHARED, VAULT_MODES, VECTOR_DIM_DEFAULT, VECTOR_DIM_LOSSY, } from '../../core/lib/index.js';
/** G13: cold uvx on an empty cache can exceed 400 s (1.3 GB wheels). */
export const DEFAULT_READINESS_TIMEOUT_MS = 600_000;
/**
 * DEFAULT_LLM_TIMEOUT_MS caps one keyword-LLM chat request. The 2026-11-30
 * endpoint measurement put the short refine prompt's p50 at 23,799 ms, and
 * real prompts run to the 6,000-char input cap, so the old 15 s literal
 * aborted every call; 45 s clears the full-prompt tail.
 */
export const DEFAULT_LLM_TIMEOUT_MS = 45_000;
/**
 * DEFAULT_LLM_GROUP is the inert `llm` group: the pass off, nothing
 * configured, the default timeout. It seeds the config defaults and the
 * LlmRefiner's no-config constructor, so the inert shape has one home.
 * Readers spread a copy; the shared object itself is never handed out.
 */
export const DEFAULT_LLM_GROUP = {
    enabled: false,
    baseUrl: '',
    model: '',
    // '' names no env var: the sentinel that keeps a default mount inert.
    apiKeyEnv: '',
    timeoutMs: DEFAULT_LLM_TIMEOUT_MS,
};
/**
 * UNKNOWN_CONFIG_KEYS carries the dot-joined paths of unknown config keys
 * the schema collected during validation (non-enumerable symbol property on
 * the resolved value). The service logs them once; nothing else reads them.
 */
export const UNKNOWN_CONFIG_KEYS = Symbol('obsidian-mem.unknownConfigKeys');
const TOP_KEYS = ['vaults', 'vectorDim', 'model', 'milvus', 'budgets', 'llm', 'dreaming', 'git'];
/**
 * CARD_SETTINGS_KEYS whitelists the config leaf dot-paths the settings card
 * may edit and persist to settings.json (the README Configuration table).
 * The service override filter, the ui route descriptions, and the tests all
 * read this one list, so the card cannot drift from what is persistable.
 * milvus.mode/address/readinessTimeoutMs/uvxPath and model.dtype are infra
 * knobs and stay profile-row-config only.
 */
export const CARD_SETTINGS_KEYS = [
    'vectorDim',
    'model.id',
    'model.cacheDir',
    'milvus.dbPath',
    'budgets.turnStartRecallTokens',
    'budgets.globalMemoryTokens',
    'budgets.recallSpendTokens',
    'budgets.readSections',
    'budgets.readSectionTokens',
    'budgets.searchTopK',
    'budgets.thinkShotsPerTurn',
    'llm.enabled',
    'llm.baseUrl',
    'llm.model',
    'llm.apiKeyEnv',
    'llm.timeoutMs',
    'git.enabled',
    'git.churnThresholdPercent',
    'git.churnWindowCommits',
];
// Known keys of a mounted `vaults` row; anything else lands in
// UNKNOWN_CONFIG_KEYS.
const VAULT_ENTRY_KEYS = ['path', 'mode', 'globalFile'];
/** The default budgets table (core constants are the single source;
 * thinkShotsPerTurn has no core constant: TASK-043 is its consumer).
 * Exported so the Configuration pane's placeholder copy pins against it
 * (client configuration.spec.ts) instead of drifting as a second literal. */
export const DEFAULT_BUDGETS = {
    turnStartRecallTokens: RECALL_TURN_START_TOKENS,
    globalMemoryTokens: GLOBAL_MEMORY_TOKENS,
    recallSpendTokens: RECALL_SPEND_TOKENS,
    readSections: RECALL_READ_MAX_SECTIONS,
    readSectionTokens: RECALL_READ_SECTION_TOKENS,
    searchTopK: SEARCH_DEFAULT_TOP_K,
    thinkShotsPerTurn: 3,
};
/** Defaults returns the whole shipped default config table (raw sentinels
 * included). Exported for the card defaults slice (card-settings.ts); the
 * shipped digits have no other writable home. */
export function defaults() {
    return {
        vaults: [],
        vectorDim: VECTOR_DIM_DEFAULT,
        model: {
            id: DEFAULT_MODEL_ID,
            dtype: TRANSFORMERS_PIPELINE_OPTIONS.dtype,
            // '' = "core modelCacheDir(homedir)" decided at resolveServiceConfig
            // time, the same sentinel seam as milvus.dbPath (keeps core env-free).
            cacheDir: '',
        },
        milvus: {
            mode: 'spawn',
            address: '',
            // '' = "core dbDir(homedir)" decided at resolveServiceConfig time,
            // the only place $HOME enters (keeps core env-free).
            dbPath: '',
            readinessTimeoutMs: DEFAULT_READINESS_TIMEOUT_MS,
            // '' = unset (TASK-013): the launcher runs the resolveUvx candidate
            // sweep. A mounted path is home-expanded by resolveServiceConfig and
            // taken verbatim by the launcher, the same sentinel idempotence rule
            // as dbPath and model.cacheDir.
            uvxPath: '',
        },
        budgets: { ...DEFAULT_BUDGETS },
        llm: { ...DEFAULT_LLM_GROUP },
        dreaming: { schedules: [], model: '', nearDuplicateThreshold: DREAM_NEAR_DUPLICATE_THRESHOLD },
        // The core churn constants seed these config defaults only; consumers
        // read the resolved group (TASK-004+).
        git: {
            enabled: true,
            churnThresholdPercent: DEFAULT_CHURN_THRESHOLD_PERCENT,
            churnWindowCommits: DEFAULT_CHURN_WINDOW_COMMITS,
        },
    };
}
/** ObsidianMemConfigSchema validates a mounted row config and defaults it whole. */
export const ObsidianMemConfigSchema = {
    '~standard': {
        version: 1,
        vendor: 'obsidian-mem',
        validate: validateConfig,
    },
};
function validateConfig(value) {
    const issues = [];
    const unknownKeys = [];
    const resolved = defaults();
    if (value === undefined || value === null) {
        return succeed(resolved, unknownKeys);
    }
    if (!isRecord(value)) {
        return { issues: [{ message: 'config must be an object', path: [] }] };
    }
    collectUnknown(value, [], TOP_KEYS, unknownKeys);
    if (value.vaults !== undefined) {
        if (!Array.isArray(value.vaults)) {
            issues.push({ message: 'vaults must be an array', path: ['vaults'] });
        }
        else {
            resolved.vaults = validateVaultEntries(value.vaults, unknownKeys, issues);
        }
    }
    if (value.vectorDim !== undefined) {
        if (typeof value.vectorDim === 'number' && isVectorDim(value.vectorDim)) {
            resolved.vectorDim = value.vectorDim;
        }
        else {
            issues.push({
                message: `vectorDim must be ${String(VECTOR_DIM_DEFAULT)} (full width) or one of ${VECTOR_DIM_LOSSY.join('/')} `
                    + '(LOSSY truncation, forces a full re-index)',
                path: ['vectorDim'],
            });
        }
    }
    if (value.model !== undefined) {
        if (!isRecord(value.model)) {
            issues.push({ message: 'model must be an object', path: ['model'] });
        }
        else {
            collectUnknown(value.model, ['model'], ['id', 'dtype', 'cacheDir'], unknownKeys);
            const model = value.model;
            const stringField = (key, path) => {
                const given = model[key];
                if (given === undefined)
                    return resolved.model[key];
                if (typeof given === 'string' && given.trim() !== '')
                    return given;
                issues.push({ message: `model.${key} must be a non-empty string`, path });
                return resolved.model[key];
            };
            resolved.model = {
                id: stringField('id', ['model', 'id']),
                dtype: stringField('dtype', ['model', 'dtype']),
                // cacheDir follows the milvus.dbPath sentinel rule, NOT model.id's
                // non-empty rule: the schema default is '' (the home default is not
                // knowable at validate time), cordis re-validates the resolved row
                // through this same schema, and resolveServiceConfig fills '' to
                // core modelCacheDir(homedir), so a plain-string rule is the only
                // one that is idempotent. An explicit '' means "the default".
                cacheDir: stringOr(model.cacheDir, resolved.model.cacheDir, ['model', 'cacheDir'], issues),
            };
        }
    }
    if (value.milvus !== undefined) {
        if (!isRecord(value.milvus)) {
            issues.push({ message: 'milvus must be an object', path: ['milvus'] });
        }
        else {
            collectUnknown(value.milvus, ['milvus'], ['mode', 'address', 'dbPath', 'readinessTimeoutMs', 'uvxPath'], unknownKeys);
            const mode = value.milvus.mode === undefined ? 'spawn' : value.milvus.mode;
            if (mode !== 'spawn' && mode !== 'external') {
                issues.push({ message: 'milvus.mode must be spawn or external', path: ['milvus', 'mode'] });
            }
            const timeout = positiveNumber(value.milvus.readinessTimeoutMs);
            if (value.milvus.readinessTimeoutMs !== undefined && timeout === null) {
                issues.push({
                    message: 'milvus.readinessTimeoutMs must be a positive number of ms',
                    path: ['milvus', 'readinessTimeoutMs'],
                });
            }
            resolved.milvus = {
                mode: mode === 'external' ? 'external' : 'spawn',
                address: stringOr(value.milvus.address, resolved.milvus.address, ['milvus', 'address'], issues),
                dbPath: stringOr(value.milvus.dbPath, resolved.milvus.dbPath, ['milvus', 'dbPath'], issues),
                readinessTimeoutMs: timeout ?? resolved.milvus.readinessTimeoutMs,
                // Plain stringOr, not the model.id non-empty rule: '' is the unset
                // sentinel and cordis re-validates the resolved row through this
                // same schema (the cacheDir/dbPath idempotence argument).
                uvxPath: stringOr(value.milvus.uvxPath, resolved.milvus.uvxPath, ['milvus', 'uvxPath'], issues),
            };
        }
    }
    if (value.budgets !== undefined) {
        if (!isRecord(value.budgets)) {
            issues.push({ message: 'budgets must be an object', path: ['budgets'] });
        }
        else {
            const entries = Object.entries(DEFAULT_BUDGETS);
            collectUnknown(value.budgets, ['budgets'], entries.map(([key]) => key), unknownKeys);
            for (const [key, fallback] of entries) {
                // Budgets are whole tokens and counts (TASK-008): a 5.9 reports at
                // ['budgets', key] and keeps the shipped default instead of
                // silently resolving 5 through the old positiveNumber + Math.trunc.
                ;
                resolved.budgets[key] = positiveIntegerOr(value.budgets[key], fallback, ['budgets', key], issues);
            }
        }
    }
    if (value.llm !== undefined) {
        resolved.llm = validateLlm(value.llm, resolved.llm, unknownKeys, issues);
    }
    if (value.dreaming !== undefined) {
        if (!isRecord(value.dreaming)) {
            issues.push({ message: 'dreaming must be an object', path: ['dreaming'] });
        }
        else {
            collectUnknown(value.dreaming, ['dreaming'], ['schedules', 'model', 'nearDuplicateThreshold'], unknownKeys);
            const threshold = value.dreaming.nearDuplicateThreshold;
            if (threshold !== undefined && (typeof threshold !== 'number' || !Number.isFinite(threshold) || threshold <= 0 || threshold > 1)) {
                issues.push({ message: 'dreaming.nearDuplicateThreshold must be a number in (0, 1]', path: ['dreaming', 'nearDuplicateThreshold'] });
            }
            resolved.dreaming = {
                schedules: validateSchedules(value.dreaming.schedules, issues),
                model: stringOr(value.dreaming.model, '', ['dreaming', 'model'], issues),
                nearDuplicateThreshold: typeof threshold === 'number' ? threshold : resolved.dreaming.nearDuplicateThreshold,
            };
        }
    }
    if (value.git !== undefined) {
        resolved.git = validateGit(value.git, resolved.git, unknownKeys, issues);
    }
    if (issues.length > 0) {
        return { issues };
    }
    return succeed(resolved, unknownKeys);
}
// ValidateVaultEntries validates and defaults the mounted `vaults` rows:
// mode defaults to the shared constant and globalFile through core
// resolveGlobalFile. Rows that trip an issue are dropped; the issues join
// the caller's list.
function validateVaultEntries(entries, unknownKeys, issues) {
    const vaults = [];
    entries.forEach((entry, index) => {
        if (!isRecord(entry)) {
            issues.push({ message: 'vault entry must be an object', path: ['vaults', index] });
            return;
        }
        collectUnknown(entry, ['vaults', index], VAULT_ENTRY_KEYS, unknownKeys);
        if (typeof entry.path !== 'string' || entry.path.trim() === '') {
            issues.push({ message: 'vault path must be a non-empty string', path: ['vaults', index, 'path'] });
            return;
        }
        const mode = entry.mode === undefined ? VAULT_MODE_SHARED : entry.mode;
        if (typeof mode !== 'string' || !isVaultMode(mode)) {
            issues.push({
                message: `vault mode must be one of ${VAULT_MODES.join(' | ')}, got ${JSON.stringify(entry.mode)}`,
                path: ['vaults', index, 'mode'],
            });
            return;
        }
        const globalFile = validateGlobalFile(entry.globalFile, index, issues);
        if (globalFile === null)
            return;
        vaults.push({ path: entry.path, mode, globalFile });
    });
    return vaults;
}
/**
 * ValidateGlobalFile resolves one vault entry's optional globalFile through
 * core resolveGlobalFile: blank, whitespace-only, and omitted all take
 * GLOBAL_MEMORY_FILE_DEFAULT. R1 ruling: this row-config boundary defaults
 * exactly like core resolveVaults treats card-side vaults.json entries, per
 * the layout contract ("Blank/omitted defaults to GLOBAL.md"); a previously
 * blank-rejecting schema would fork that rule in two places. Structural
 * forms stay rejected here, through {@link globalFileShapeIssue}: a
 * non-string, a leading `/`, or a `..` segment. Invalid rows report at
 * ['vaults', index, 'globalFile'] and return null so the caller drops the
 * entry.
 */
function validateGlobalFile(given, index, issues) {
    const path = ['vaults', index, 'globalFile'];
    if (given !== undefined && typeof given !== 'string') {
        issues.push({ message: 'vault globalFile must be a string', path });
        return null;
    }
    const value = resolveGlobalFile(given);
    const shape = globalFileShapeIssue(value);
    if (shape !== null) {
        issues.push({ message: `vault globalFile ${shape}`, path });
        return null;
    }
    return value;
}
/**
 * GlobalFileShapeIssue returns the validation phrase for why a resolved
 * (already defaulted) globalFile is not a vault-root-relative path, or null
 * when it is fine. The row-config schema and the service's addVault share it
 * so the structural rule (no leading `/`, no `..` segment) has one
 * definition; the blank default itself lives in core resolveGlobalFile.
 */
export function globalFileShapeIssue(resolved) {
    if (resolved.startsWith('/'))
        return 'must be vault-root-relative, not absolute';
    if (resolved.split('/').includes('..'))
        return 'must not contain a ".." segment';
    return null;
}
function validateSchedules(given, issues) {
    if (given === undefined)
        return [];
    if (!Array.isArray(given)) {
        issues.push({ message: 'dreaming.schedules must be an array', path: ['dreaming', 'schedules'] });
        return [];
    }
    const schedules = [];
    given.forEach((entry, index) => {
        const path = ['dreaming', 'schedules', index];
        if (!isRecord(entry)) {
            issues.push({ message: 'schedule entry must be an object', path });
            return;
        }
        if (typeof entry.id !== 'string' || entry.id.trim() === '') {
            issues.push({ message: 'schedule id must be a non-empty string', path: [...path, 'id'] });
            return;
        }
        if (typeof entry.label !== 'string') {
            issues.push({ message: 'schedule label must be a string', path: [...path, 'label'] });
            return;
        }
        const hasExpression = entry.expression !== undefined;
        const hasEvery = entry.everySeconds !== undefined;
        const every = positiveNumber(entry.everySeconds);
        if (hasExpression === hasEvery) {
            issues.push({
                message: 'schedule takes exactly one of expression or everySeconds',
                path,
            });
            return;
        }
        if (hasExpression && typeof entry.expression !== 'string') {
            issues.push({ message: 'schedule expression must be a string', path: [...path, 'expression'] });
            return;
        }
        if (hasEvery && every === null) {
            issues.push({ message: 'schedule everySeconds must be a positive number', path: [...path, 'everySeconds'] });
            return;
        }
        schedules.push({
            id: entry.id,
            label: entry.label,
            ...(hasExpression ? { expression: entry.expression } : {}),
            ...(hasEvery ? { everySeconds: every } : {}),
        });
    });
    return schedules;
}
/**
 * ValidateLlm validates and defaults the mounted `llm` group: the boolean
 * gate, the three plain-string leaves, and the whole-number timeout. The
 * timeout is stricter than the budgets loop's truncation: a wall clock
 * budget of 0.5 ms (a truncated 0 would abort every call) reports instead of
 * silently rounding. Each failing leaf keeps its resolved default and reports
 * at its ['llm', leaf] path; a non-record group reports at ['llm']. The
 * group's known leaves come from DEFAULT_LLM_GROUP, the same way the budgets
 * loop reads DEFAULT_BUDGETS. Unknown keys join the caller's list.
 */
function validateLlm(given, fallback, unknownKeys, issues) {
    if (!isRecord(given)) {
        issues.push({ message: 'llm must be an object', path: ['llm'] });
        return fallback;
    }
    collectUnknown(given, ['llm'], Object.keys(DEFAULT_LLM_GROUP), unknownKeys);
    const enabled = booleanOr(given.enabled, fallback.enabled, ['llm', 'enabled'], issues);
    const timeoutMs = positiveIntegerOr(given.timeoutMs, fallback.timeoutMs, ['llm', 'timeoutMs'], issues, 'must be a positive integer number of ms');
    return {
        enabled,
        baseUrl: stringOr(given.baseUrl, fallback.baseUrl, ['llm', 'baseUrl'], issues),
        model: stringOr(given.model, fallback.model, ['llm', 'model'], issues),
        apiKeyEnv: stringOr(given.apiKeyEnv, fallback.apiKeyEnv, ['llm', 'apiKeyEnv'], issues),
        timeoutMs,
    };
}
/**
 * ValidateGit validates and defaults the mounted `git` group: the boolean
 * gate and the two whole-number churn knobs. Both numbers share the
 * positiveInteger rule (TASK-007, matching llm.timeoutMs and since
 * TASK-008 the budgets loop): a sub-1 window (0.5) trunced to 0 under the
 * old rule and silently disabled all churn. Each failing leaf keeps its
 * resolved default and reports at its ['git', leaf] path; a non-record
 * group reports at ['git'].
 * Unknown keys join the caller's list.
 */
function validateGit(given, fallback, unknownKeys, issues) {
    if (!isRecord(given)) {
        issues.push({ message: 'git must be an object', path: ['git'] });
        return fallback;
    }
    collectUnknown(given, ['git'], ['enabled', 'churnThresholdPercent', 'churnWindowCommits'], unknownKeys);
    const enabled = booleanOr(given.enabled, fallback.enabled, ['git', 'enabled'], issues);
    // The 100 ceiling is the percent knob's own bound, stated in its rule
    // copy; the whole-positive-integer half is shared.
    const churnThresholdPercent = positiveIntegerOr(given.churnThresholdPercent, fallback.churnThresholdPercent, ['git', 'churnThresholdPercent'], issues, 'must be an integer in (0, 100]', 100);
    // The window is a commit count: whole commits, no upper bound. The
    // positiveInteger rule replaced the old positiveNumber + Math.trunc
    // shape (TASK-007), which resolved 0.5 to 0 and disabled churn.
    const churnWindowCommits = positiveIntegerOr(given.churnWindowCommits, fallback.churnWindowCommits, ['git', 'churnWindowCommits'], issues, 'must be a positive integer number of commits');
    return {
        enabled,
        churnThresholdPercent,
        churnWindowCommits,
    };
}
/**
 * ResolveServiceConfig expands `~`, absolutizes every vault path,
 * milvus.uvxPath, and relative knob value against the home, and fills the
 * dbPath and model.cacheDir defaults from core dbDir and modelCacheDir. It
 * is the only place $HOME enters the config (mirrors core's homedir-argument
 * discipline).
 */
export function resolveServiceConfig(config, homedir) {
    return {
        ...config,
        vaults: config.vaults.map((vault) => ({
            path: expandHome(vault.path, homedir),
            mode: vault.mode,
            // globalFile is vault-root-relative: no ~ expansion, no absolutizing.
            globalFile: vault.globalFile,
        })),
        milvus: {
            ...config.milvus,
            dbPath: config.milvus.dbPath === ''
                ? dbDir(homedir)
                : expandHome(config.milvus.dbPath, homedir),
            // Same path discipline as dbPath: this function is the only place
            // $HOME enters, and '' passes through as the launcher's unset
            // sentinel (its override branch is truthy-gated).
            uvxPath: config.milvus.uvxPath === ''
                ? ''
                : expandHome(config.milvus.uvxPath, homedir),
        },
        model: {
            ...config.model,
            // Same sentinel seam as dbPath: '' takes the core layout default, so
            // the resolved model.cacheDir is never '' (createEmbedder feeds it
            // straight into transformers.js env.cacheDir, where '' would disable
            // the download cache).
            cacheDir: config.model.cacheDir === ''
                ? modelCacheDir(homedir)
                : expandHome(config.model.cacheDir, homedir),
        },
    };
}
/**
 * ExpandHomePath turns a leading `~` into home and resolves a relative path
 * against it; absolute paths pass through unchanged.
 */
export function expandHomePath(path, home) {
    return expandHome(path, home);
}
/** ExpandHome turns a leading `~` into home and resolves relative paths against it. */
function expandHome(path, home) {
    if (path === '~')
        return home;
    if (path.startsWith('~/') || path.startsWith('~\\'))
        return join(home, path.slice(2));
    return isAbsolute(path) ? path : resolve(home, path);
}
/** VaultKey is the vault identity stored in the Milvus `vault` column. */
export function vaultKey(path) {
    return path.slice(0, MILVUS_SCALAR_MAX_LENGTHS.vault);
}
/**
 * ValidateObsidianMemConfig is the schema's synchronous validator, exported
 * so the service class can re-validate a hand-passed config object the same
 * way cordis validated the mounted row (idempotent on already-resolved
 * values, and it carries the unknown-key list onto the result).
 */
export function validateObsidianMemConfig(value) {
    return validateConfig(value);
}
function succeed(value, unknownKeys) {
    if (unknownKeys.length > 0) {
        Object.defineProperty(value, UNKNOWN_CONFIG_KEYS, { value: unknownKeys, enumerable: false });
    }
    return { value: value, issues: undefined };
}
function collectUnknown(value, prefix, known, out) {
    for (const key of Object.keys(value)) {
        if (!known.includes(key))
            out.push([...prefix, key].join('.'));
    }
}
/**
 * IsRecord reports whether a value is a non-null, non-array object. The
 * config validator and the card-settings tree walkers share this one
 * guard instead of keeping a copy each.
 */
export function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function positiveNumber(value) {
    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}
/**
 * PositiveInteger returns the value when it is a whole number above 0, else
 * null. The two whole-number knobs share this one rule (git's churn percent
 * and llm's timeout); their own bounds ride on top of it.
 */
function positiveInteger(value) {
    return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;
}
/**
 * PositiveIntegerOr is the reports-plus-keeps leaf shape around
 * {@link positiveInteger}: an absent leaf answers the fallback silently;
 * a present one must be a whole number above 0 (and at or below `max`,
 * when the caller names one), else it reports one issue at the dot-path
 * derived from the path segments themselves, carrying the caller's rule
 * copy, and the fallback stands. The seven budgets keys, llm.timeoutMs,
 * and the two git churn knobs share this shape (the one booleanOr and
 * stringOr already established for their types).
 */
function positiveIntegerOr(given, fallback, path, issues, rule = 'must be a positive integer', max = Number.POSITIVE_INFINITY) {
    if (given === undefined)
        return fallback;
    const parsed = positiveInteger(given);
    if (parsed === null || parsed > max) {
        issues.push({ message: `${String(path[0])}.${String(path[1])} ${rule}`, path });
        return fallback;
    }
    return parsed;
}
/**
 * BooleanOr returns the given value when it is a boolean, else the fallback.
 * A present non-boolean reports one issue at the dot-path derived from the
 * path segments themselves, and the fallback stands. The two group gates
 * (llm.enabled, git.enabled) share this rule.
 */
function booleanOr(given, fallback, path, issues) {
    if (given === undefined)
        return fallback;
    if (typeof given === 'boolean')
        return given;
    issues.push({ message: `${String(path[0])}.${String(path[1])} must be a boolean`, path });
    return fallback;
}
/**
 * StringOr returns the given value when it is a string, else the fallback.
 * A present non-string reports one issue at the dot-path derived from the
 * path segments themselves, and the fallback stands.
 */
function stringOr(given, fallback, path, issues) {
    if (given === undefined)
        return fallback;
    if (typeof given === 'string')
        return given;
    issues.push({ message: `${String(path[0])}.${String(path[1])} must be a string`, path });
    return fallback;
}
//# sourceMappingURL=config.js.map

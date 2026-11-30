/**
 * The read-only store audit engine (TASK-034, the service side of
 * `memory_audit`). It merges five sources the way the engramory doctor and
 * the engramory-ext audit canon do: the vault filesystem (stat-only walk),
 * the per-vault indexer state files, the live Milvus collection (one
 * describe + one statistics call through an injected probe), the service
 * status/global-budget echo, and the shared vaults' git history through an
 * injected read-only reader (TASK-008: note churn plus the per-vault rollup).
 *
 * Nothing here writes: the seam it reads through ({@link AuditFs}) has no
 * mutating method to call, no read stat is bumped, and no provisioning is
 * triggered (audit is a doctor, not an accessor). Reads are bounded because
 * the store is attacker-influenceable: note sizes are stat'd before any
 * parse, notes past AUDIT_NOTE_READ_CAP_BYTES are flagged and never opened,
 * and store text echoed into the report is quoted and truncated so a
 * hostile note cannot flood or instruct the reader. Severity splits ISSUE
 * (fix this) from INFO (context); rollups always cover the whole store
 * while the row list is bounded by `limit`.
 * @module dsh-plugin-obsidian-mem/service/audit
 */
import type { MemoryGitCommit, NoteMeta, VaultConfig } from '../../core/lib/index.js';
import type { ResolvedObsidianMemConfig } from './config.js';
import type { IndexProgress } from './indexer.js';
import type { GlobalMemoryIndex, ObsidianMemStatus, VaultEntry } from './service.js';
/** ISSUE means fix something; INFO is report context. */
export type AuditSeverity = 'ISSUE' | 'INFO';
/** One audit finding. `remediation` is the fix instruction, never advice. */
export interface AuditIssue {
    id: string;
    severity: AuditSeverity;
    detail: string;
    remediation: string;
}
/**
 * The bounded row list a `memory_audit` call shows. `checkpoint` carries
 * exactly `full`'s rows and ordering; the name exists so the tool layer can
 * append the completion-checkpoint instructions (TASK-008/TASK-009).
 */
export declare const AUDIT_VIEWS: readonly ["full", "topStale", "oldestUnread", "checkpoint"];
/** One of the {@link AUDIT_VIEWS} note-row orders. */
export type AuditView = typeof AUDIT_VIEWS[number];
/** Request knobs of one audit pass; rollups are unbounded, rows are not. */
export interface AuditRequest {
    view?: AuditView;
    limit?: number;
}
/** One note as the audit saw it (size-first; big notes stay unread). */
export interface AuditedNote {
    path: string;
    vaultPath: string;
    /** Vault-relative posix path, the indexer state key space. */
    rel: string;
    sizeBytes: number;
    mtimeMs: number;
    /** True past the read cap: size is known, frontmatter is not. */
    flaggedNotRead: boolean;
    /** Quoted parse error; null when the note parsed (or was not read). */
    malformed: string | null;
    meta: NoteMeta | null;
    /** Present in the vault indexer state file. */
    indexed: boolean;
    /** `[[wikilink]] targets in the body (core wikilinkTargets); [] when the body was never read. */
    linkTargets: string[];
    /** Modelled frontmatter `aliases` (the Obsidian alias convention), read from the parsed meta; [] when absent or unread. */
    aliases: string[];
}
/** One vault's stat facts. */
export interface VaultFsFacts {
    exists: boolean;
    /** The vault root exists as a directory; it IS the indexed note root. */
    rootIsDirectory: boolean;
    /** The <vault>/.obsidian-mem/metadata/ sidecar directory exists. */
    sidecarPresent: boolean;
    writable: boolean;
}
/** What the audit could read of one vault's indexer state file. */
export interface VaultStateInfo {
    path: string;
    present: boolean;
    parseError: string | null;
    modelId: string | null;
    vectorDim: number | null;
    fileCount: number;
    expectedChunks: number;
    /**
     * Vault-relative state keys; the note walk builds the `indexed` flag's
     * lookup Set from these once (the row itself stays a serializable array).
     */
    fileKeys: string[];
}
/** One vault fully inventoried by {@link inventoryVault}. */
export interface VaultInventory {
    vault: VaultEntry;
    facts: VaultFsFacts;
    notes: AuditedNote[];
    /**
     * Reserved protocol names at paths that are never skip-indexed: copies
     * below the vault root, plus any reachable DREAMS.md (its home is the
     * dot-hidden sidecar dir, so a visible copy is misplaced wherever it sits).
     */
    reservedMisplaced: string[];
    /** True when the stat walk hit its entry cap. */
    walkTruncated: boolean;
    /** Bytes under the vault root (dot dirs excluded; the model cache lives outside vaults). */
    usageBytes: number;
    state: VaultStateInfo;
    /**
     * Lowercased basenames of every non-dot file the walk saw that is not an
     * indexed note (attachments, reserved protocol names wherever they sit).
     * Link resolution counts them as existing targets so embeds of real
     * media files never surface as misses.
     */
    nonNoteFiles: string[];
}
/** The live-collection answer the service's injected probe produces. */
export interface CollectionProbeResult {
    reachable: boolean;
    exists: boolean;
    /** Stored dense_vector width, null when unknown. */
    dim: number | null;
    /** Approximate entity count from collection statistics. */
    count: number | null;
    error: string | null;
}
/**
 * The git facts one SHARED vault contributes through
 * {@link AuditDeps.gitHistory}. One record carries both the churn input
 * (the window's commits) and the rollup fields, so the engine never reads
 * git twice per vault.
 */
export interface AuditGitFacts {
    vaultPath: string;
    /** The git layer manages a repository for this vault. */
    initialized: boolean;
    /** Working-tree summary; null when unadopted or a read failed. */
    clean: boolean | null;
    /** Full hash of the newest commit; null when unknown or a read failed. */
    headHash: string | null;
    /** This vault's git-read failure; null while the reads answer. */
    error: string | null;
    /** Newest-first commits inside the churn window (`MemoryGit.log` output). */
    commits: MemoryGitCommit[];
}
/** The global-memory budget section (TASK-045 consumes what feeds this). */
export interface GlobalBudgetReport {
    budgetTokens: number;
    usedTokens: number;
    /** False when no turn-start memory has been injected in the current development cycle. */
    measured: boolean;
    overBudget: boolean;
    /** Live global notes in FULL, protected global files counted (they inject). */
    globalNoteCount: number;
    /** Absolute paths of live global notes, sorted least-read first. */
    globalNotePaths: string[];
    /**
     * The compaction-target subset: live global notes that are not some
     * vault's own globalFile (TASK-015). A protected file still counts above
     * and injects every session; it just never appears in a work list.
     */
    compactableGlobalNotePaths: string[];
}
/** A report row (a bounded, model-facing projection of an AuditedNote). */
export interface AuditNoteRow {
    path: string;
    sizeBytes: number;
    mtimeMs: number;
    readCount: number;
    lastReadAt: string;
    archived: boolean;
    indexed: boolean;
    flaggedNotRead: boolean;
    oversized: boolean;
    /**
     * Git churn: the share of the recent commit window that touched this
     * note (0 when untouched, gitless, or the vault is unadopted).
     */
    churn: number;
}
/** The complete structured answer of one audit pass. */
export interface AuditReport {
    ok: boolean;
    generatedAt: number;
    view: AuditView;
    limit: number;
    issues: AuditIssue[];
    stats: {
        vaultCount: number;
        sharedVaultCount: number;
        noteCount: number;
        archivedCount: number;
        totalBytes: number;
        vaultUsage: Array<{
            vault: string;
            notes: number;
            bytes: number;
        }>;
        oversizedNotes: string[];
        hugeNotReadNotes: string[];
        malformedNotes: string[];
        indexer: IndexProgress | null;
        collectionCount: number | null;
        expectedChunks: number | null;
        lastDreamAt: number | null;
        dreamingSchedules: number;
        /**
         * Git rollups in shared-registry order; read-only vaults never appear
         * and a disabled git gate leaves the list empty (TASK-008).
         */
        git: Array<{
            vault: string;
            initialized: boolean;
            clean: boolean | null;
            headHash: string | null;
            error: string | null;
        }>;
    };
    rows: AuditNoteRow[];
    totalRows: number;
    budget: GlobalBudgetReport;
}
/**
 * AuditFs is the strictly read-only fs seam the engine walks. There is no
 * write method to spy on: writing from the engine is unrepresentable, and
 * service-level tests additionally assert the service's own fs recorded no
 * mutation across an audit call.
 */
export interface AuditFs {
    exists(path: string): boolean;
    /** Null when the path does not exist. */
    stat(path: string): {
        sizeBytes: number;
        mtimeMs: number;
        directory: boolean;
        writable: boolean;
    } | null;
    /** UTF-8 contents, or null when missing/unreadable. */
    readFile(path: string): string | null;
    /** Directory entries; null when missing or unreadable. */
    listDirectory(path: string): Array<{
        name: string;
        directory: boolean;
    }> | null;
}
/** nodeAuditFs as AuditFs over node:fs. */
export declare const nodeAuditFs: AuditFs;
/** Everything the engine reads of the live index; injected so status stays sync. */
export interface AuditDeps {
    vaults: VaultEntry[];
    status: ObsidianMemStatus;
    config: ResolvedObsidianMemConfig;
    globalIndex: GlobalMemoryIndex & {
        overBudget?: boolean;
    };
    /** Absolute home base (no os calls inside the engine). */
    homedir: string;
    fs: AuditFs;
    /** Live collection probe; null when the index is cold (never contacted). */
    collection: (() => Promise<CollectionProbeResult>) | null;
    /**
     * Read-only git reader over the SHARED vaults (the service's
     * VaultGitManager accessors): one entry per registered shared vault while
     * the git gate is on, the empty list when it is off. It never adopts,
     * provisions, or mutates, and a per-vault git failure arrives as that
     * entry's `error`, never as a throw.
     */
    gitHistory: () => AuditGitFacts[] | Promise<AuditGitFacts[]>;
}
/**
 * UNRESOLVED_LINK_ISSUE_THRESHOLD is the per-vault debt line that turns
 * the one grouped unresolved-link line from INFO into an ISSUE: once a
 * shared vault carries this many distinct (note, target) misses. A forward
 * stub (a link to a note not yet written) is legitimate, so the misses are
 * INFO while a session or two of stubs explain the count; ten misses in
 * one vault is beyond that, the link graph has drifted from the note set,
 * and one ISSUE earning a sweep is honest. Deliberately independent of
 * git.churnThresholdPercent, which gates nothing (TASK-007).
 */
export declare const UNRESOLVED_LINK_ISSUE_THRESHOLD = 10;
/**
 * InventoryVault walks one vault read-only: the root note tree (the vault
 * root IS the note root; size-before-read, read cap, reserved placement,
 * dot-dir skips), the whole-tree disk usage (dot dirs excluded), and the
 * indexer state file. Shared by the audit report and the dream plan (single
 * source of truth).
 */
export declare function inventoryVault(vault: VaultEntry, fs: AuditFs): VaultInventory;
/** DreamStatePath is the ONE location of the dream stamp file (`<dbPath>/state/state.json`). */
export declare function dreamStatePath(dbPath: string): string;
/** ReadLastDreamAt answers the dream stamp from the plugin state dir. */
export declare function readLastDreamAt(readSource: {
    readFile(path: string): string | null;
}, dbPath: string): number | null;
/**
 * GlobalNotePaths lists live global-scope notes sorted least-read first:
 * the order the over-budget compaction instruction names, and the dream
 * plan's budget input (shared with memory_dream, single source of truth).
 */
export declare function globalNotePaths(notes: readonly AuditedNote[]): string[];
/**
 * GlobalFileTargets answers the absolute note paths the dreaming pass must
 * never pick as compaction or merge targets: each vault's own
 * `<vault path>/<globalFile>` through the ONE joined-path definition (core
 * globalFilePath). Vaults are independent: vault A's globalFile protects
 * only the copy inside vault A. A globalFile that escapes its vault root
 * (hand-edited registry) protects nothing, mirroring the injection skip.
 */
export declare function globalFileTargets(vaults: readonly Pick<VaultConfig, 'path' | 'globalFile'>[]): Set<string>;
/**
 * GlobalBudgetReport folds the tracker echo and the note inventory into the
 * shared budget section. Audit and the dream plan read the same numbers
 * from here (single source of truth for the compaction instruction).
 * Protected global files stay in `globalNoteCount` and the token math (they
 * inject into every session) but drop out of `compactableGlobalNotePaths`.
 */
export declare function globalBudgetReport(notes: readonly AuditedNote[], vaults: readonly Pick<VaultConfig, 'path' | 'globalFile'>[], globalIndex: GlobalMemoryIndex & {
    overBudget?: boolean;
}): GlobalBudgetReport;
/**
 * BudgetProtectedOnly reports the over-budget shape where EVERY live global
 * note is some vault's protected globalFile: neither memory_dream nor any
 * work list can reclaim budget there, only hand-tightening the file can
 * (TASK-015). Audit's instruction and the dream work plan branch on this
 * one predicate.
 */
export declare function budgetProtectedOnly(budget: GlobalBudgetReport): boolean;
export declare const BUDGET_CYCLE_WINDOW = "in this development cycle";
export declare const BUDGET_CYCLE_RESET = "a new root session starts a fresh cycle and a host restart clears the counter";
/**
 * BudgetCycleUsage renders the Budget B spend clause the report surfaces
 * share: the tokens used, the cap, the channel that spends it (turn start),
 * and the window that resets it. The audit's `budget.over` line, the dream
 * work plan, and the two tools renderers compose this one sentence.
 */
export declare function budgetCycleUsage(usedTokens: number, budgetTokens: number): string;
/**
 * DayEnd answers the epoch of the end of the day (23:59:59.999Z) a
 * YYYY-MM-DD note stamp names, so a read on that day counts as access
 * through the whole day. Full ISO stamps parse as they are; an
 * unparseable stamp answers 0. Audit's staleness ranking and the dream
 * engine's unread-since-last-dream test share this rule (single source).
 */
export declare function dayEnd(stamp: string): number;
/**
 * RunStoreAudit runs the full doctor pass and assembles the structured
 * report. It never provisions and never writes; the collection probe (when
 * given) is one describe plus one statistics read.
 */
export declare function runStoreAudit(deps: AuditDeps, request?: AuditRequest): Promise<AuditReport>;
//# sourceMappingURL=audit.d.ts.map

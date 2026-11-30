/**
 * `memory_write`: creates or updates one memory note in a shared vault's
 * indexed note tree (the vault root itself, and the bare root path is a
 * valid new-note directory), or rewrites a shared vault's root
 * `.INTENTS.md` whole-file (TASK-011). The guard ladder is the
 * contract, in order: target inside a registered vault, reserved protocol
 * file names refuse (except a shared vault's root `.INTENTS.md`, which
 * exits to the intents seam with the verbatim `contents` as the whole
 * file), read-only vaults refuse explicitly, plugin-internal
 * and other non-note paths refuse (the existing shared-vault root excepted,
 * which routes to the new-note path), and a rewrite of an existing file
 * requires a prior memory_read whose read-registry hash still matches the
 * on-disk bytes (changed-since-read refuses with a re-read instruction; a
 * path absent from disk is the only exemption; the intents file skips the
 * ladder because memory_read cannot read it). Frontmatter goes through
 * core validateMeta; its errors are refusals. The three meta params are
 * schema-optional (Q7) because the intents target carries none; for a
 * NOTE target a missing one is an execute-side invalid_meta refusal
 * naming it. The advisory families (the
 * Why:/How to apply: lines, the project-slug known-set check, the
 * [[wikilink]] form check) fold on the SERVICE write path: applyWrite
 * carries them on its success result (TASK-012), and this handler forwards
 * that array unchanged, computing none of the predicates itself. A new
 * file's name is slugged from index_title with collision suffixes into the
 * directory the passed path names, so the response reports the FINAL
 * absolute path. The service's applyWrite does the raw-merging atomic
 * write and confirms the note on disk; the reindex and the git commit
 * settle asynchronously afterwards.
 * @module dsh-plugin-obsidian-mem/tools/write
 */
import type { MemoryService } from '../../service/lib/index.js';
import type { JsonSchemaNode, ToolDefinition } from './host.js';
/** Bounds the guard ladder plus the atomic write; the process's first
 * call also bounds core provisioning. Index and git settle after return. */
export declare const WRITE_TIMEOUT_MS = 10000;
/** The description the model sees for `memory_write`. */
export declare const WRITE_DESCRIPTION = "Create or update one memory note in a shared vault (the vault root is the note root). Updating an existing file requires a prior memory_read of that exact path in this session; a path not on disk yet is written without one, and its filename is derived from index_title (the path you pass supplies the directory). Notes in read-only vaults are refused. The note is written atomically and confirmed on disk; indexing and the git commit settle asynchronously afterwards. The result reports the final absolute path and any discipline warnings. The note's Obsidian aliases are modelled frontmatter: author them with the aliases parameter. A shared vault's root .INTENTS.md is also writable: contents is that file's whole body, kept verbatim with no frontmatter, and index_title, index_description, and type go unused for that target.";
/** Parameter schema; every pairing and naming rule lives on its parameter. */
export declare const WRITE_PARAMETERS: JsonSchemaNode;
/** Closed output union keyed on kind. */
export declare const WRITE_OUTPUT: JsonSchemaNode;
/** The value one memory_write call returns. */
export type WriteValue = {
    kind: 'written';
    path: string;
    created: boolean;
    vault: string;
    warnings: string[];
    write_through: 'queued';
    notice?: string;
} | {
    kind: 'read_required';
    path: string;
    message: string;
    notice?: string;
} | {
    kind: 'stale';
    path: string;
    message: string;
    notice?: string;
} | {
    kind: 'read_only_vault';
    path: string;
    vault: string;
    message: string;
    notice?: string;
} | {
    kind: 'outside_notes';
    path: string;
    message: string;
    shared_vault_roots: string[];
    notice?: string;
} | {
    kind: 'reserved_file';
    path: string;
    message: string;
    notice?: string;
} | {
    kind: 'invalid_meta';
    path: string;
    errors: string[];
    notice?: string;
};
/** Execute one memory_write call; every expected refusal is a value. */
export declare function executeWrite(service: MemoryService, args: unknown): Promise<WriteValue>;
/** Model-facing rendering of one memory_write value. */
export declare function renderWrite(value: WriteValue): string;
/** Build the memory_write ToolDefinition from its MemoryToolSpec literal for one service seam. */
export declare function createWriteTool(service: MemoryService): ToolDefinition;
//# sourceMappingURL=write.d.ts.map

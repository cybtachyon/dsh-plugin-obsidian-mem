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
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { classifyPath, contentHash, formatLocalDate, INTENTS_FILE, isPluginInternalPath, isReservedVaultFile, parseNote, PLUGIN_VAULT_DIR, titleToFilename, TOOL_MEMORY_WRITE, validateMeta, } from '../../core/lib/index.js';
import { expandHomePath } from '../../service/lib/config.js';
import { asRecord, optionalBoolean, optionalString, requiredString } from './host.js';
import { defineMemoryTool, makePresentCall, noticeHeader, withNotice } from './toolkit.js';
/** Bounds the guard ladder plus the atomic write; the process's first
 * call also bounds core provisioning. Index and git settle after return. */
export const WRITE_TIMEOUT_MS = 10_000;
/** The description the model sees for `memory_write`. */
export const WRITE_DESCRIPTION = 'Create or update one memory note in a shared vault (the vault root is the note root). Updating an existing file requires a prior memory_read of that exact path in this session; a path not on disk yet is written without one, and its filename is derived from index_title (the path you pass supplies the directory). Notes in read-only vaults are refused. The note is written atomically and confirmed on disk; indexing and the git commit settle asynchronously afterwards. The result reports the final absolute path and any discipline warnings. The note\'s Obsidian aliases are modelled frontmatter: author them with the aliases parameter. A shared vault\'s root .INTENTS.md is also writable: contents is that file\'s whole body, kept verbatim with no frontmatter, and index_title, index_description, and type go unused for that target.';
/** Parameter schema; every pairing and naming rule lives on its parameter. */
export const WRITE_PARAMETERS = {
    type: 'object',
    additionalProperties: false,
    required: ['path', 'contents'],
    properties: {
        path: {
            type: 'string',
            description: 'Absolute .md path inside a shared vault (the vault root is the note root). An existing file is updated at this exact path; for a new note only the directory is used (a non-.md path names that directory, a .md path its parent) and the filename is slugged from index_title. Passing the shared vault root itself (with or without a trailing slash) creates the note at the root. A .INTENTS.md path directly at a shared vault\'s root rewrites that intents file whole-file instead of writing a note.',
        },
        index_title: {
            type: 'string',
            description: 'Note title in the \'Topic: Scenario\' form, e.g. \'Typescript: Writing style\'. A new note takes its filename from this title. Required for a note target; unused for a root .INTENTS.md target.',
        },
        index_description: {
            type: 'string',
            description: 'One-line recall hook deciding whether to open the note: the situation it applies to and what following it changes. Do not restate index_title; stay near 120 characters. Required for a note target; unused for a root .INTENTS.md target.',
        },
        type: {
            type: 'string',
            description: 'Scope the memory holds true in: \'global\', \'domain\', \'reference\', or a kebab-case project slug. Required for a note target; unused for a root .INTENTS.md target.',
        },
        contents: {
            type: 'string',
            description: 'Complete Markdown body; the note is replaced with this text, not appended to. Keep settled facts and include a \'Why:\' line and a \'How to apply:\' line so a future reader can act on the note. For a root .INTENTS.md target this is the whole intents file: plain Markdown, written verbatim, no frontmatter added.',
        },
        archive: {
            type: 'boolean',
            description: 'Set true to retire the note from search defaults. Omitted: an existing note keeps its current archive state, a new note starts unarchived.',
        },
        aliases: {
            type: 'array',
            items: { type: 'string' },
            description: 'Obsidian aliases for the note: alternative names it should resolve from. Given: they author the modelled aliases frontmatter key (an empty array clears it). Omitted: an existing note keeps its current aliases, a new note starts without aliases.',
        },
    },
};
/** Closed output union keyed on kind. */
export const WRITE_OUTPUT = {
    oneOf: [
        {
            type: 'object',
            additionalProperties: false,
            required: ['kind', 'path', 'created', 'vault', 'warnings', 'write_through'],
            properties: {
                kind: { type: 'string', const: 'written' },
                path: { type: 'string' },
                created: { type: 'boolean' },
                vault: { type: 'string' },
                warnings: { type: 'array', items: { type: 'string' } },
                write_through: { type: 'string', const: 'queued' },
                notice: { type: 'string' },
            },
        },
        {
            type: 'object',
            additionalProperties: false,
            required: ['kind', 'path', 'message'],
            properties: {
                kind: { type: 'string', const: 'read_required' },
                path: { type: 'string' },
                message: { type: 'string' },
                notice: { type: 'string' },
            },
        },
        {
            type: 'object',
            additionalProperties: false,
            required: ['kind', 'path', 'message'],
            properties: {
                kind: { type: 'string', const: 'stale' },
                path: { type: 'string' },
                message: { type: 'string' },
                notice: { type: 'string' },
            },
        },
        {
            type: 'object',
            additionalProperties: false,
            required: ['kind', 'path', 'vault', 'message'],
            properties: {
                kind: { type: 'string', const: 'read_only_vault' },
                path: { type: 'string' },
                vault: { type: 'string' },
                message: { type: 'string' },
                notice: { type: 'string' },
            },
        },
        {
            type: 'object',
            additionalProperties: false,
            required: ['kind', 'path', 'message', 'shared_vault_roots'],
            properties: {
                kind: { type: 'string', const: 'outside_notes' },
                path: { type: 'string' },
                message: { type: 'string' },
                shared_vault_roots: { type: 'array', items: { type: 'string' } },
                notice: { type: 'string' },
            },
        },
        {
            type: 'object',
            additionalProperties: false,
            required: ['kind', 'path', 'message'],
            properties: {
                kind: { type: 'string', const: 'reserved_file' },
                path: { type: 'string' },
                message: { type: 'string' },
                notice: { type: 'string' },
            },
        },
        {
            type: 'object',
            additionalProperties: false,
            required: ['kind', 'path', 'errors'],
            properties: {
                kind: { type: 'string', const: 'invalid_meta' },
                path: { type: 'string' },
                errors: { type: 'array', items: { type: 'string' } },
                notice: { type: 'string' },
            },
        },
    ],
};
/** Execute one memory_write call; every expected refusal is a value. */
export async function executeWrite(service, args) {
    const raw = asRecord(args);
    const path = requiredString(raw, 'path');
    // The three meta params are schema-optional (Q7): the root `.INTENTS.md`
    // target carries none. For a NOTE target they stay required, enforced
    // before the note-meta build (guard 6) with a refusal naming each.
    const indexTitle = optionalString(raw, 'index_title');
    const indexDescription = optionalString(raw, 'index_description');
    const type = optionalString(raw, 'type');
    const contents = requiredString(raw, 'contents');
    const archive = optionalBoolean(raw, 'archive');
    // The cold split (TASK-003): the write gate awaits only core
    // provisioning, so the first write of a process never waits the index
    // stack; applyWrite gates the same way, so neither call re-introduces
    // the full-readiness await.
    const notice = await service.ensureWriteAccess();
    const target = expandHomePath(path, homedir());
    const vaults = service.listVaults();
    const sharedRoots = vaults
        .filter((vault) => vault.mode === 'shared')
        .map((vault) => vault.path);
    // The shared outside_notes refusal: one construction point so every
    // non-note answer carries the same shared-vault-root echo.
    const outsideNotes = (message) => withNotice({
        kind: 'outside_notes',
        path: target,
        message,
        shared_vault_roots: sharedRoots,
    }, notice);
    // Guard 1: containment. Everything after this line knows its vault.
    const classified = classifyPath(vaults, target);
    if (classified === null) {
        return outsideNotes(`${target} is not inside any registered vault. memory_write targets the note tree of a shared vault.`);
    }
    // Guard 2: reserved protocol files are never authored notes. The note
    // tree excludes them from indexing, so this guard is what names them.
    // The one exception (TASK-011, Q7): a shared vault's ROOT `.INTENTS.md`,
    // the intents file the completion checkpoint edits. It is not a note, so
    // it never enters the note serializer, and memory_read refuses to read
    // reserved files, so it cannot ride the read-before-write ladder either;
    // guard 5's absence is deliberate. Read-only vaults fall through to
    // guard 3 (the read_only_vault refusal wins for this name), and a NESTED
    // `.INTENTS.md` keeps the reserved refusal: the file belongs at a vault
    // root only.
    const rootIntentsFile = basename(target) === INTENTS_FILE
        && dirname(target) === withoutTrailingSeparator(classified.vault.path);
    if (isReservedVaultFile(classified.vault.path, target) && !rootIntentsFile) {
        return withNotice({
            kind: 'reserved_file',
            path: target,
            message: `${basename(target)} is a reserved vault file (.INTENTS.md, DREAMS.md, *_history.md); those are owned by the plugin. Write memory as a regular .md note.`,
        }, notice);
    }
    // Guard 3: writes only go to shared vaults.
    if (classified.mode !== 'shared') {
        return withNotice({
            kind: 'read_only_vault',
            path: target,
            vault: classified.vault.path,
            message: `${target} lies in read-only vault ${classified.vault.path}. Register a shared vault (settings card or config.vaults) to write memory.`,
        }, notice);
    }
    // Intents write (TASK-011): the shared vault root `.INTENTS.md` exits
    // here, before the note guards. The verbatim `contents` IS the whole
    // file; the service seam re-checks containment and shared mode, writes
    // atomically, and commits it on the vault git lane.
    if (rootIntentsFile) {
        const intents = await service.writeIntentsFile(target, contents);
        return withNotice({
            kind: 'written',
            path: intents.path,
            created: intents.created,
            vault: intents.vaultPath,
            warnings: intents.warnings,
            write_through: 'queued',
        }, notice);
    }
    // Guard 4: in-vault paths the note tree excludes. The plugin-internal
    // dir names itself (the plugin's own sidecars); dot paths take the
    // generic never-indexed answer. The one exception (TASK-010): the bare
    // shared-vault root IS the note root, so when the target names exactly
    // the containing vault's root and that root exists as a directory, it is
    // a valid NEW-note directory. The core membership truth
    // (isNotesPath/classifyPath) deliberately still says the root itself is
    // not a file inside the tree; this write-path rule is separate.
    const targetStat = statSync(target, { throwIfNoEntry: false });
    const atVaultRoot = withoutTrailingSeparator(target) === withoutTrailingSeparator(classified.vault.path);
    if (!classified.insideNotes && !(atVaultRoot && (targetStat?.isDirectory() ?? false))) {
        return isPluginInternalPath(classified.vault.path, target)
            ? outsideNotes(`${target} lies in vault ${classified.vault.path}'s plugin-internal ${PLUGIN_VAULT_DIR}/ directory: the plugin's own sidecar files live there and are never indexed notes. Write inside the vault's note tree instead.`)
            : outsideNotes(`${target} is inside vault ${classified.vault.path} but outside its indexed note tree, so it would never be indexed.`);
    }
    // Guard 5: read-before-write staleness. The on-disk re-hash is the whole
    // point: the registry proves a read happened, the hash proves the bytes
    // under this edit are the bytes that read saw. A directory target (the
    // vault root included) is a NEW note (the documented contract: pass the
    // directory itself); only an existing FILE triggers the read-before-write
    // ladder.
    const exists = targetStat?.isFile() ?? false;
    const record = service.readRecord(target);
    let existingMeta;
    if (exists && record === undefined) {
        return withNotice({
            kind: 'read_required',
            path: target,
            message: `${target} exists but this session has not read it. Call memory_read on it first, then repeat this write with your edits merged into what you read.`,
        }, notice);
    }
    if (exists && record !== undefined) {
        const current = readFileSync(target, 'utf8');
        if (contentHash(current) !== record.contentHash) {
            return withNotice({
                kind: 'stale',
                path: target,
                message: `${target} changed on disk after your last memory_read. Call memory_read on it again and merge your edit into the fresh text before writing.`,
            }, notice);
        }
        existingMeta = parseNote(current).meta;
    }
    // The intents target above already returned; from here the target is a
    // note, and the note contract needs all three meta params (Q7: the
    // schema stays narrow because of the intents target, so the enforcement
    // lives here, refusing with the same invalid_meta channel and naming
    // each missing param).
    if (indexTitle === undefined || indexDescription === undefined || type === undefined) {
        const missing = [
            indexTitle === undefined ? 'index_title' : '',
            indexDescription === undefined ? 'index_description' : '',
            type === undefined ? 'type' : '',
        ].filter((name) => name !== '');
        return withNotice({
            kind: 'invalid_meta',
            path: target,
            errors: missing.map((name) => `${name} is required for a memory note; only a vault-root ${INTENTS_FILE} write omits the meta params`),
        }, notice);
    }
    // Aliases (TASK-009): a given value authors the key (trimmed); a
    // present-but-malformed one reaches validateMeta's shape rule verbatim
    // instead of a silent drop. An omitted one preserves the existing note's
    // list from the staleness guard's parse (one read, no second), and a new
    // note starts with none.
    const aliasesParam = raw['aliases'] ?? null;
    const authoredAliases = Array.isArray(aliasesParam)
        && aliasesParam.every((entry) => typeof entry === 'string')
        ? aliasesParam.map((entry) => entry.trim())
        : undefined;
    const aliases = authoredAliases
        ?? (aliasesParam === null ? existingMeta?.aliases : aliasesParam);
    // Guard 6: frontmatter contract. Errors refuse; discipline nudges ride
    // along on the success value. applyWrite additionally hard-throws on
    // validateMeta errors; this guard stays the invalid_meta value channel.
    const today = formatLocalDate(new Date());
    const meta = {
        index_title: indexTitle,
        index_description: indexDescription,
        type,
        archive: archive ?? existingMeta?.archive ?? false,
        created: existingMeta?.created ?? today,
        updated: today,
        ...(existingMeta?.last_read_at === undefined ? {} : { last_read_at: existingMeta.last_read_at }),
        read_count: existingMeta?.read_count ?? 0,
        ...(aliases === undefined ? {} : { aliases }),
    };
    const validation = validateMeta(meta);
    if (validation.errors.length > 0) {
        return withNotice({
            kind: 'invalid_meta',
            path: target,
            errors: validation.errors,
        }, notice);
    }
    // The advisory fold (why/how, type-scope, link-form) is the service
    // seam's, not the handler's (TASK-012): applyWrite computes it over the
    // pre-write vault state and carries it on its success result, so every
    // seam caller shares it. The handler only forwards the array.
    // New notes take their filename from the title (slug plus collision
    // ordinal); updates keep the exact read path so links into it hold.
    const newNoteDir = newNoteDirectory(target, targetStat?.isDirectory() ?? false);
    const finalPath = exists ? target : join(newNoteDir, titleToFilename(indexTitle, takenMarkdownNames(newNoteDir)));
    const result = await service.applyWrite(finalPath, meta, contents);
    return withNotice({
        kind: 'written',
        path: result.path,
        created: result.created,
        vault: result.vaultPath,
        warnings: result.warnings,
        write_through: 'queued',
    }, notice);
}
// NewNoteDirectory is the one place a new note's path picks its directory:
// an existing directory, or a path spelled with a trailing separator, IS
// the directory; a `.md` basename names a file, so the note lands beside
// it; any other path names a directory to create. The `path` parameter
// promises that a path supplies the directory, missing ones included:
// applyWrite mkdirs it.
function newNoteDirectory(target, isExistingDirectory) {
    const trimmed = withoutTrailingSeparator(target);
    if (isExistingDirectory || trimmed !== target) {
        return trimmed;
    }
    return basename(trimmed).endsWith('.md') ? dirname(trimmed) : trimmed;
}
// WithoutTrailingSeparator drops a trailing path separator. Guard 4's
// vault-root comparison and newNoteDirectory's directory naming share this
// one root-spelling trim. The regex requires a non-separator character
// first, so a separator-only path comes back unchanged (the guards
// upstream never let one here).
function withoutTrailingSeparator(path) {
    return path.replace(/^(.+)[/\\]+$/s, '$1');
}
// Existing .md names beside the target, for titleToFilename's collision
// suffix. A missing dir is the empty answer (applyWrite creates it).
function takenMarkdownNames(dir) {
    if (!existsSync(dir)) {
        return [];
    }
    return readdirSync(dir).filter((name) => name.endsWith('.md'));
}
/** Model-facing rendering of one memory_write value. */
export function renderWrite(value) {
    const notice = noticeHeader(value.notice);
    if (value.kind === 'written') {
        const lines = [
            `${value.created ? 'Created' : 'Updated'} memory note: ${value.path} (vault ${value.vault}; note confirmed on disk; indexing and git commit are settling in the background).`,
        ];
        if (value.warnings.length > 0) {
            lines.push('Warnings:', ...value.warnings.map((warning) => `- ${warning}`));
        }
        return `${notice}${lines.join('\n')}`;
    }
    if (value.kind === 'invalid_meta') {
        return `${notice}memory_write refused: the frontmatter needs fixing.\n${value.errors.map((error) => `- ${error}`).join('\n')}`;
    }
    // The five remaining refusals all carry their full instruction.
    return `${notice}${value.message}`;
}
/** Build the memory_write ToolDefinition from its MemoryToolSpec literal for one service seam. */
export function createWriteTool(service) {
    return defineMemoryTool({
        name: TOOL_MEMORY_WRITE,
        description: WRITE_DESCRIPTION,
        parameters: WRITE_PARAMETERS,
        output: WRITE_OUTPUT,
        timeoutMs: WRITE_TIMEOUT_MS,
        execute: async (args) => await executeWrite(service, args),
        render: renderWrite,
        presentCall: makePresentCall({ tool: TOOL_MEMORY_WRITE, kind: 'edit', field: 'path', fallback: '' }),
    });
}
//# sourceMappingURL=write.js.map

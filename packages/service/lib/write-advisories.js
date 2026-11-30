/**
 * The write-advisory family: {@link writeAdvisoryWarnings} folds the memory
 * write path's advisory checks into the one ordered warnings array that rides
 * every applyWrite success value, and {@link liveNoteTypes} is its known-set
 * input. Module-level functions with zero class state; the vault path and the
 * read-only AuditFs arrive as arguments from the calling service seam.
 * @module dsh-plugin-obsidian-mem/service/write-advisories
 */
import { join } from 'node:path';
import { AUDIT_NOTE_READ_CAP_BYTES, ensureKnownScope, ensureLinkForm, ensureWhyAndHow, isArchived, isNamedScope, isReservedNonIndexed, parseNote, validateMeta, } from '../../core/lib/index.js';
import { MAX_FILES_PER_VAULT } from './indexer.js';
// Live (non-archived) note types in one vault, the known-set input of the
// type-scope advisory. The indexer state keeps no types, so this walks the
// note tree through the service's read-only AuditFs with the indexer's skip
// gates (dot dirs, reserved names) and the shared per-vault file cap.
// A note past AUDIT_NOTE_READ_CAP_BYTES is skipped without being opened,
// mirroring the audit's read cap: this walk reads the same
// attacker-influenceable store the doctor flags such notes for. Archived
// notes are excluded on purpose (63e7b0c): a retired note's legacy type
// must not legitimize a new write. A malformed or vanished file is
// skipped; the advisory never fails a write. Exported for the module
// spec; the seam consumes it only through writeAdvisoryWarnings.
export function liveNoteTypes(vaultRoot, fs) {
    const types = [];
    let budget = MAX_FILES_PER_VAULT;
    const stack = [vaultRoot];
    while (stack.length > 0 && budget > 0) {
        const dir = stack.pop();
        for (const entry of fs.listDirectory(dir) ?? []) {
            if (entry.name.startsWith('.')) {
                continue;
            }
            if (entry.directory) {
                stack.push(join(dir, entry.name));
                continue;
            }
            if (!entry.name.endsWith('.md') || isReservedNonIndexed(entry.name)) {
                continue;
            }
            budget -= 1;
            const abs = join(dir, entry.name);
            if ((fs.stat(abs)?.sizeBytes ?? 0) > AUDIT_NOTE_READ_CAP_BYTES) {
                continue;
            }
            const text = fs.readFile(abs);
            if (text === null) {
                continue;
            }
            try {
                const note = parseNote(text);
                if (!isArchived(note)) {
                    types.push(note.meta.type);
                }
            }
            catch {
                // Malformed YAML is an audit finding, not a write-time refusal.
            }
        }
    }
    return types;
}
/**
 * WriteAdvisoryWarnings folds the write path's advisory families into the
 * one ordered warnings array that rides every applyWrite success value:
 * validateMeta warnings, the Why:/How to apply: lines, the project-slug
 * known-set check (a named scope never consults the vault), and the
 * [[wikilink]] form check, in that order. Nothing here rejects: errors stay
 * the guard ladder's and validateMeta's job (PLAN-honest-signals TASK-012).
 * The vault's known set is read from `fs` at call time, so the caller
 * computes this BEFORE the note lands: the note's own type must not join
 * the set that judges its first write.
 */
export function writeAdvisoryWarnings(meta, body, vaultRoot, fs) {
    return [
        ...validateMeta(meta).warnings,
        ...ensureWhyAndHow(body),
        ...ensureKnownScope(meta.type, isNamedScope(meta.type) ? [] : liveNoteTypes(vaultRoot, fs)),
        ...ensureLinkForm(body),
    ];
}
//# sourceMappingURL=write-advisories.js.map

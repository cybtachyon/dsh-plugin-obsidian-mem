/**
 * The write-advisory family: {@link writeAdvisoryWarnings} folds the memory
 * write path's advisory checks into the one ordered warnings array that rides
 * every applyWrite success value, and {@link liveNoteTypes} is its known-set
 * input. Module-level functions with zero class state; the vault path and the
 * read-only AuditFs arrive as arguments from the calling service seam.
 * @module dsh-plugin-obsidian-mem/service/write-advisories
 */
import type { NoteMeta } from '../../core/lib/index.js';
import type { AuditFs } from './audit.js';
export declare function liveNoteTypes(vaultRoot: string, fs: AuditFs): string[];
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
export declare function writeAdvisoryWarnings(meta: NoteMeta, body: string, vaultRoot: string, fs: AuditFs): string[];
//# sourceMappingURL=write-advisories.d.ts.map

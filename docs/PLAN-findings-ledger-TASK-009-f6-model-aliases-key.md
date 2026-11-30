# TASK-009 f6-model-aliases-key

Finding F6: `memory_write` cannot add un-modelled frontmatter keys
(`aliases`) and `memory_read` hides them from read output; the vault
round-trip note records the workaround boundary
(`obsidian-mem-memory-note-frontmatter-round-trip-through-memory-read-and-memory-write.md`).

## Decision (questionnaire Q3)

**Model `aliases` as a ninth key.** Obsidian's alias convention becomes
modelled frontmatter. The audit already parses the raw `aliases` value
(audit.ts `noteAliases`, `AuditedNote.aliases`); this task lifts the key
into `NoteMeta` so `memory_write` can author it and `memory_read` renders
it. Load the `agent-experience` skill first (tool description + parameter
schema change).

## Plan

1. `packages/core/src/note.ts`:
   - Add `aliases?: string[]` to `NoteMeta` (optional; omitted when
     absent so untouched re-serialization stays byte-identical).
   - `parseNote`: normalize `data['aliases']` to `string[]` (accept a
     single string, a list of scalars; drop non-strings; reuse the
     coercion style of `textOf`/`countOf`). Omit when empty.
   - `NOTE_FRONTMATTER_KEYS`: add `'aliases'` (so `serializeNoteWithRaw`
     knows it is modelled and does not also copy a stale raw copy).
   - `orderedMeta`: render `aliases` (only when non-empty) in a stable
     position — after `read_count` is the natural trailing slot; keep the
     key order comment in sync.
   - `validateMeta`: an `aliases` value, when present, must be a `string[]`
     of non-empty trimmed strings; malformed shapes are errors. No hard
     requirement (notes may have none).
2. `packages/tools/src/write.ts`: add an `aliases` array parameter to
   `WRITE_PARAMETERS`, plumb it into the constructed `NoteMeta` (default:
   preserve the existing note's `aliases` when the param is omitted, so a
   title-only edit does not silently drop aliases; new note defaults to
   none). Update `WRITE_DESCRIPTION` + `contents` copy to state that
   `aliases` is now modelled and authorable.
3. `packages/tools/src/read.ts`: ensure the frontmatter the tool renders
   carries `aliases` (it renders `meta`; verify the render path includes
   it and add a pin).
4. `packages/service/src/audit.ts`: `readNote` currently reads
   `noteAliases(note.raw?.['aliases'])`; switch it to the now-modelled
   `note.meta.aliases` (single source: the model, not the raw copy) so the
   audit's link-resolution alias table reads the same values the modelled
   key carries. Keep `noteAliases` if it still serves the raw-merge edge.
5. Tests: core `note.spec.ts` (parse/render round-trip of `aliases`,
   omission when empty, validate errors on bad shapes, byte-identical
   re-serialize without aliases); `write.spec.ts` (author aliases; omit
   preserves existing); `read.spec.ts` (render includes aliases);
   `audit.spec.ts` (alias link-resolution now sourced from the model).
6. Vault: append the decision (aliases modelled as the ninth key as of
   this plan; the round-trip boundary note is now partly historical) to
   the round-trip vault note.

## Definition of Done

- `memory_write` can author `aliases`; `memory_read` renders them; a
  title-only rewrite preserves them (pinned).
- `aliases` has one home in the model; audit reads the model, not a second
  raw parse (grep shows `readNote` no longer parses raw aliases).
- Gates: build (core/service/tools lib re-emit), `pnpm test`, `pnpm lint`,
  prek. One commit (`feat(core,tools,service): ...`).

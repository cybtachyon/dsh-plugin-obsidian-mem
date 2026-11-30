# TASK-010 type-scope-warning

Advisory warning at write time when `type` is off the known-shape set.
No new rejects.

Ground: the real split this would have caught: one project tagged
`obsidian-mem` x2 and `dsh-plugin-obsidian-mem` x24. `isScopeType`
(core constants.ts:56-65) accepts any kebab slug, so a first-time typo slug
passes validation silently.

Change:
- New core predicate beside `ensureWhyAndHow` (packages/core/src/note.ts:262
  shape): returns a warning string when the `type` is outside
  `SCOPE_TYPES` and outside the set of slug types already present in the
  target vault. The vault's known-slug set is computed where the write path
  can see it: prefer the service seam that already lists vault notes (look
  for the read-record registry or the indexer's note inventory before
  walking the tree; a fresh directory of the vault's frontmatter `type`
  values is acceptable if the seam is cheap). Keep the predicate pure:
  `(type, knownTypes) => string[]`.
- Wire it in `packages/tools/src/write.ts` at the warnings fold (line 304):
  `const warnings = [...validation.warnings, ...ensureWhyAndHow(contents), ...ensureKnownScope(...)]`.
- Warning text names the near-miss pattern: lists the vault's existing slugs
  so the model can pick the established one.

Definition of Done:
- tools tests: writing with `type: 'obsidian-mem'` into a vault that already
  holds 24 `dsh-plugin-obsidian-mem` notes returns `kind: 'written'` WITH a
  warning; writing the established slug returns none; a brand-new project
  slug into a vault with no slugs yet warns once and, once one note carries
  it, does not warn again.
- No new refusal kind anywhere.
- pnpm build + touched tests green; emit staged.

Dependencies: none.

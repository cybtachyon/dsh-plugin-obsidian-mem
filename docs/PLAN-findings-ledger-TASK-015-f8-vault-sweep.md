# TASK-015 f8-vault-sweep

Finding F8: roughly 90 vault notes carry legacy un-modelled `scope:`
extras (verified 2026-11-30: `grep -rln "^scope:"` over
`~/.dsh/obsidian-mem` outside `.trash` answers 90); one drupal note's
`index_description` is truncated on disk.

## Decision

None needed. This task is vault-side: its commits live in the vault
repo, not this repo. No repo code changes.

## Plan

1. `scope:` extras accounting: confirm the extras are the harmless
   duplicate of the modelled `type` (spot-check a sample: `scope:
   global` beside `type: global`), confirm they survive `memory_write`
   via `serializeNoteWithRaw` (already pinned by the round-trip note and
   `write.spec`), and confirm they are invisible to recall and audit.
   Record the count and the decision (leave them: they cannot be removed
   through the tools, cost zero, and are preserved on every rewrite) in
   the vault note
   `obsidian-mem-memory-note-frontmatter-round-trip-through-memory-read-and-memory-write.md`
   via `memory_write`.
2. Truncated `index_description`: locate it. A scripted pass already run
   (yaml-parse of every live note, checks: unparsable YAML, missing
   frontmatter, trailing punctuation, dangling stopword endings,
   ellipsis, sub-50-char values) found no candidate in `drupal/`; the
   sweep here must widen the pass (compare each `drupal/**` note's
   `index_description` against its body's lead sentence; check the
   vault's `memory_audit` links/index rows and the index sidecar rows for
   a description that ends mid-token). If the ledger's note was repaired
   inside the closed run's TASK-017 vault pass (vault commits `4ecf5a7`,
   `4da28fe`, `c2b7a5f`, `694b191`, `3e3ca80`, `46838f0`, `59ac254`,
   `b807317` rewrote drupal notes), record the non-reproduction with the
   vault commit evidence; otherwise repair via memory_read + memory_write
   (one vault commit).
3. Either way, land the accounting + repair record as vault commits
   (subject convention `obsidian-mem: memory_write <relPath>` rides
   automatically through the plugin).

## Definition of Done

- The ledger line for F8 cites: the `scope:` count with its disposition,
  and the truncated-description outcome (repair commit hash or
  non-reproduction evidence).
- No changes staged in this repo (the closeout task records the ledger).

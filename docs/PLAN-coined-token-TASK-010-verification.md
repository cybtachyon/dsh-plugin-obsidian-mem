# TASK-010: whole-repo verification

Run and record in PLAN Results (with exact numbers):

- `pnpm build` (tree clean after), `pnpm test` (counts),
  `pnpm test:coverage` vs the vitest.config.ts floors, `pnpm lint`,
  the AGENTS.md import-specifier grep (must print nothing), and
  `prek run --files` on every path this plan touched.
- One final `RUN_LIVE=1` invocation of the coined-token live test
  (and, if TASK-009 landed production changes, confirm the token probe's
  new outcome against the shipped code path, not just the prototype).
- `git status --porcelain` clean.

Definition of Done: Results section complete with measured output; any
failure investigated and either fixed or recorded as a discovered
pre-existing issue; final commit.

Depends on: TASK-009.

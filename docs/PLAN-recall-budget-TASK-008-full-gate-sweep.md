# TASK-008 — Full gate sweep

Parent: [PLAN-recall-budget](../PLAN-recall-budget.md)

Depends on: TASK-007.

## Work

Run the AGENTS.md gate set over the whole plan range from the repo root and
record every figure in the commit message, following the repo's existing
sweep-message idiom:

- `pnpm build` (note the `verify-emit` artifact count and the `dsh/client.js`
  byte size; do not restate a count in any doc).
- A confirming second build to prove zero lib drift.
- `pnpm test`, `pnpm test:coverage` (against the vitest floors), `pnpm lint`.
- The AGENTS.md NodeNext import grep over `packages/*/src` (must print nothing).
- `prek run --files` over every path in `git diff --name-only <plan-base>..HEAD`.
- A consistency grep proving every live reader now sees one number:
  `grep -rn "GLOBAL_MEMORY_TOKENS|globalMemoryTokens" packages/*/src
  packages/client/src README.md`.

## Definition of Done

- Every gate exits 0 and the full-suite baseline delta against the pre-plan
  baseline is stated (expected: zero test-count delta).
- The tree is clean after the final build.

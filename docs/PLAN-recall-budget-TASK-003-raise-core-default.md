# TASK-003 — Raise the core default

Parent: [PLAN-recall-budget](../PLAN-recall-budget.md)

Depends on: TASK-002.

## Work

1. In `packages/core/src/constants.ts`, change
   `export const GLOBAL_MEMORY_TOKENS = 1500` to the decided integer.
2. Rewrite its doc comment so it states what the constant actually governs:
   the ceiling on recall tokens injected across every live session since the
   last successful `memory_dream` run or host restart, and a pointer to the
   sizing findings doc. Correct any wording that calls it per-session.
3. Run `pnpm build` and stage `packages/core/src/constants.ts` together with
   the re-emitted `packages/core/lib/constants.js` and
   `packages/core/lib/constants.d.ts`.

## Definition of Done

- `grep -n "GLOBAL_MEMORY_TOKENS = " packages/core/src/constants.ts
  packages/core/lib/constants.d.ts` prints the new integer in both files.
- A second `pnpm build` leaves `git status --porcelain` empty.
- `pnpm lint` exits 0.
- The commit contains src plus its lib emit plus this plan's check-off, nothing
  else.

# TASK-003 — Raise the core default

Parent: [PLAN-recall-budget](../PLAN-recall-budget.md)

Depends on: TASK-002.

## Work

1. In `packages/core/src/constants.ts`, change
   `export const GLOBAL_MEMORY_TOKENS = 1500` to the decided integer, written
   with the repo's digit-separator idiom (see `NOTE_TIMELINE_BYTES = 12_288`).
2. Rewrite its doc comment so it states what the constant actually governs:
   the ceiling on recall tokens injected across every live session since the
   last successful `memory_dream` run or host restart, and a pointer to
   `docs/research/recall-budget-sizing-findings.md`. Correct the wording that
   calls it a per-session budget.
3. Keep the suite green in this same commit (the repo's keep-green idiom):
   `packages/core/tests/constants.spec.ts` pins the literal at its
   `expect(GLOBAL_MEMORY_TOKENS).toBe(1500)` line, so change that one number to
   the new default and nothing else in that file. TASK-004 owns proving the pin
   bites and adding its provenance comment.
4. Run `pnpm build` and stage `packages/core/src/constants.ts` together with
   the re-emitted `packages/core/lib/constants.js` and
   `packages/core/lib/constants.d.ts` in the same commit.

## Definition of Done

- `grep -n "GLOBAL_MEMORY_TOKENS = " packages/core/src/constants.ts
  packages/core/lib/constants.d.ts` prints the new integer in both files.
- A second `pnpm build` leaves `git status --porcelain` empty.
- `pnpm test packages/core` and `pnpm lint` exit 0; the full suite carries zero
  new failures against the recorded baseline (1163 tests, 1161 passed,
  2 skipped).
- The commit contains src plus its lib emit plus the keep-green spec digit plus
  this plan's check-off, nothing else.

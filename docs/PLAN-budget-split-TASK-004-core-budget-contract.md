# TASK-004: core-budget-contract

Extend the core contract slice and document the two budgets.

## Files

- `packages/core/src/session-registry-view.ts`
- `packages/core/src/budget.ts`
- re-emitted `packages/core/lib/**` (tracked)

## Change spec

1. `SessionRegistryView`: add
   `turnStartTokensUsedTotal(): number` (SHIPPED name, TASK-004; Budget B's meter: the sum of the
   live per-session turn-start-channel counters over the current development
   cycle). Keep `totalRecallTokensUsed()` and `resetRecallUsage()`, and
   update their doc comments: the summed number is Budget A's spend, zeroed
   by a successful dream (the A reset); the B window is reset by the events
   row when a new root session registers, through a method the events
   package owns directly (the service never calls it, so it stays off this
   view).
2. `budget.ts`: update the module and `isOverGlobalBudget` doc comments to
   state the split: one strictly-over comparison read by both budgets;
   Budget A is enforced on all four injection paths, Budget B is report-only.
   State that the remedy fragments (`MANUAL_COMPACTION_RECIPE`,
   `MANUAL_COMPACTION_APPROVAL`, `DREAM_RUN_SUGGESTION`) attach to Budget B
   surfaces only (audit `budget.over`, dream plan text, the two tool
   renderers). The fragments' text and the predicate body do not change.

## Definition of Done

- Slice compiles with the new method; doc comments name both budgets and
  both windows; `pnpm build` clean; lib re-emits committed.

## Depends

TASK-002 (names exist).

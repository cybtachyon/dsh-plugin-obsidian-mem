# TASK-007 — Refactor risk review over the plan's commits

Parent: [PLAN-recall-budget](../PLAN-recall-budget.md)

Depends on: TASK-004, TASK-005, TASK-006.

## Work

Review the files touched by the previous 4 commits and identify the following
code risks:
 - **Multiple Sources of Truth**: Same calculations done in multiple places.
 - **Duplicate Code**: Nearly-identical code in multiple methods.
 - **Bloaters**: Too many things done in a single method or class.
 - **Data Clumps**: Single variables that travel in a group for multiple methods.
 - **Shotgun Edits**: Commits with singular changes that touch multiple files.
 - **Feature Envy**: Method where over 50% of the code manipulates a different class.
 - **Magic Numbers**: Literals without context in method bodies.
 - **Overengineering**: Methods with single lines of code or slim classes.
Then address and resolve each risk.

Pay particular attention to:
- Whether the new default now appears as a literal in more than one shipped
  place (it must live only in `packages/core/src/constants.ts`; the spec pin is
  the deliberate independent witness).
- Whether any comment now describes a magnitude the code no longer has.

## Definition of Done

- Every listed risk carries a written verdict (fixed, or keep with the reason).
- Any fix lands with its gates (`pnpm build`, `pnpm test`, `pnpm lint`) and its
  lib emit in the same commit.

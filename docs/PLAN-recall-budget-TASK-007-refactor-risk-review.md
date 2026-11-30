# TASK-007 — Refactor risk review over the plan's commits

Parent: [PLAN-recall-budget](../PLAN-recall-budget.md)

Depends on: TASK-004, TASK-005, TASK-006, TASK-012.

## Work

Review the files touched by the previous 6 commits and identify the following
code risks:

The six commits, oldest first, are the plan's whole shipped delta:
`be6a6be` (constant plus its doc comment plus the keep-green spec digit),
`caf9e1b` (card copy plus `dsh/client.js` emit plus the service default-config
fixture), `bfcdbcc` (the spec's provenance comment), `72251a6` (README knob row),
`a837d99` (the four test fixtures that now read `DEFAULT_BUDGETS`), and
`ae51d07` (the re-ship to 39,300 across all four mirrors plus §13). Enumerate the
touched files with
`git show --name-only --format='%h %s' be6a6be caf9e1b bfcdbcc 72251a6 a837d99 ae51d07`.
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

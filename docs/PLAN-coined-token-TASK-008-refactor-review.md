# TASK-008: Refactor review

Refactor:
Review the files touched by the previous 7 commits and identify the following code risks:
 - **Multiple Sources of Truth**: Same calculations done in multiple places.
 - **Duplicate Code**: Nearly-identical code in multiple methods.
 - **Bloaters**: Too many things done in a single method or class.
 - **Data Clumps**: Single variables that travel in a group for multiple methods.
 - **Shotgun Edits**: Commits with singular changes that touch multiple files.
 - **Feature Envy**: Method where over 50% of the code manipulates a different class.
 - **Magic Numbers**: Literals without context in method bodies.
 - **Overengineering**: Methods with single lines of code or slim classes.
Then address and resolve each risk.

Scope notes for THIS pass (do not churn beyond them):
- The live bench's duplicated dispatch (TASK-004) is a deliberate
  measurement mirror, like the scripts/eval independent-fusion copies
  (deliberate keeps, TASK-008 review precedent d2b43d9): adjudicate and
  WAIVE the duplication with a reason in PLAN Results rather than
  converging the bench onto production internals.
- The token-shape predicate existing in two places (bench variant,
  core harvest prototype) is a known convergence candidate: record it as
  a landing decision input for TASK-009, converge it there if a variant
  ships.
- Magic numbers in the benches (length 16, 26-char token) name their
  constants.

Definition of Done: all eight smell classes adjudicated (resolved or
waived with reason) in the PLAN Results section; behavior-neutral
cleanups committed; build + tests + lint green.

Depends on: TASK-005, TASK-007.

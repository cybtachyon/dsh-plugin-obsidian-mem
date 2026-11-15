# TASK-010 — Refactor: review the Phase 2 placement moves (tasks 002-006)

Review the files touched by the previous 5 commits and identify the following code risks:
 - **Multiple Sources of Truth**: Same calculations done in multiple places.
 - **Duplicate Code**: Nearly-identical code in multiple methods.
 - **Bloaters**: Too many things done in a single method or class.
 - **Data Clumps**: Single variables that travel in a group for multiple methods.
 - **Shotgun Edits**: Commits with singular changes that touch multiple files.
 - **Feature Envy**: Method where over 50% of the code manipulates a different class.
 - **Magic Numbers**: Literals without context in method bodies.
 - **Overengineering**: Methods with single lines of code or slim classes.
Then address and resolve each risk.

Waiver precedent: docs/research commits and byte-carrier lib emits are not
smell subjects. Record each adjudication in the findings doc.

DoD: adjudications recorded; any resolved risk committed (src + lib); gates
green.

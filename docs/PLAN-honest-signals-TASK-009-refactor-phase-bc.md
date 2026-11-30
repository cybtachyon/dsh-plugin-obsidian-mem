# TASK-009 refactor-phase-bc

Review the files touched by the previous 4 commits and identify the following code risks:
 - **Multiple Sources of Truth**: Same calculations done in multiple places.
 - **Duplicate Code**: Nearly-identical code in multiple methods.
 - **Bloaters**: Too many things done in a single method or class.
 - **Data Clumps**: Single variables that travel in a group for multiple methods.
 - **Shotgun Edits**: Commits with singular changes that touch multiple files.
 - **Feature Envy**: Method where over 50% of the code manipulates a different class.
 - **Magic Numbers**: Literals without context in method bodies.
 - **Overengineering**: Methods with single lines of code or slim classes.
Then address and resolve each risk.

Scope: commits for TASK-005 through TASK-008 (core churn.ts, config.ts
validateGit, audit.ts churn rows, dream.ts prompt interpolation, client
configuration.tsx Git group). Watch specifically for: the percent/fraction
conversion having more than one home; the subject-parsing helper being
re-implemented at a consumer; `churnThresholdFraction` surviving as a
single-use sliver if the threshold work lands on the copy-fix branch.
Commit each resolved refactor separately; record consciously refused risks in
the commit body.

Dependencies: TASK-008.

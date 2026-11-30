# TASK-022 refactor-phase-g

Review the files touched by the previous 3 commits and identify the following code risks:
 - **Multiple Sources of Truth**: Same calculations done in multiple places.
 - **Duplicate Code**: Nearly-identical code in multiple methods.
 - **Bloaters**: Too many things done in a single method or class.
 - **Data Clumps**: Single variables that travel in a group for multiple methods.
 - **Shotgun Edits**: Commits with singular changes that touch multiple files.
 - **Feature Envy**: Method where over 50% of the code manipulates a different class.
 - **Magic Numbers**: Literals without context in method bodies.
 - **Overengineering**: Methods with single lines of code or slim classes.
Then address and resolve each risk.

Scope: commits for TASK-019 through TASK-021 (read-bump commit path in
service.ts / vault-git.ts, AGENTS.md). Watch specifically for: the read-bump
commit duplicating applyWrite's lane-scheduling block (extract a shared
enqueue helper); the `read_stats` subject literal living in two places.
Commit each resolved refactor separately; record consciously refused risks in
the commit body.

Dependencies: TASK-021.

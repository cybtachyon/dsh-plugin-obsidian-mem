# TASK-014 refactor-phase-d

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

Scope: commits for TASK-010 through TASK-013 (core note.ts predicates, tools
write.ts, service write/applyWrite, audit.ts link check). Watch specifically
for: the wikilink regex living in both write.ts-side and audit.ts (make it one
core helper); the known-types scan duplicated per predicate; the warnings
array built at two layers.
Commit each resolved refactor separately; record consciously refused risks in
the commit body.

Dependencies: TASK-013.

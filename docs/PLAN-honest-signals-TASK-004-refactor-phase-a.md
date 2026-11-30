# TASK-004 refactor-phase-a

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

Scope: commits for TASK-001 through TASK-003 (service.ts buildIndexer,
llm-refine.ts, config.ts llm group, audit.ts remedy line, client
configuration.tsx if the knob landed). Commit each resolved refactor
separately; record any risk consciously refused in the commit body with the
reason.

Dependencies: TASK-003.

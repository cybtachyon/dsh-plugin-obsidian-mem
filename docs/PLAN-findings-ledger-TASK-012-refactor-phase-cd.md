# TASK-012 refactor-phase-cd

Refactor:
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

Scope: the TASK-008 (budgets integer rule), TASK-009 (un-modelled-keys
boundary copy), TASK-010 (note-root directory), and TASK-011 (intents
write) commits. Behavior-preserving refactors only; a risk needing a
behavior change is reported to the parent.

## Definition of Done

- Each named risk resolved or listed as a deliberate no-op with its
  reason in the commit body.
- No test pin deleted or weakened; total test count conserved or grown.
- Gates: build twice zero drift, `pnpm test`, `pnpm lint`, prek. One
  commit (`refactor: ...`).

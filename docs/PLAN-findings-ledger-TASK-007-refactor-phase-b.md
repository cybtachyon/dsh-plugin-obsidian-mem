# TASK-007 refactor-phase-b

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

Scope: the four Phase B commits — `e43d5ac` (F2 write-advisories
extraction), `80ff445` (F9 write() fold), `083c143` (F3 shared walker), and
`c2c0978` (F2 direct spec + the `liveNoteTypes` module export). A finding
that needs a behavior change beyond refactoring is reported to the parent
instead of being smuggled in.

## Definition of Done

- Each named risk is either resolved in the refactor commit or listed as
  a deliberate no-op with its reason in the commit body.
- No test pin deleted or weakened; total test count conserved or grown.
- Gates: build twice zero drift, `pnpm test`, `pnpm lint`, prek. One
  commit (`refactor: ...`).

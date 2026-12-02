# TASK-009: Refactor: Phase 2 lifecycle and wiring

Review the files touched by the previous 2 commits and identify the following code risks:
 - **Multiple Sources of Truth**: Same calculations done in multiple places.
 - **Duplicate Code**: Nearly-identical code in multiple methods.
 - **Bloaters**: Too many things done in a single method or class.
 - **Data Clumps**: Single variables that travel in a group for multiple methods.
 - **Shotgun Edits**: Commits with singular changes that touch multiple files.
 - **Feature Envy**: Method where over 50% of the code manipulates a different class.
 - **Magic Numbers**: Literals without context in method bodies.
 - **Overengineering**: Methods with single lines of code or slim classes.
Then address and resolve each risk.

Scope notes for this pass:

- `platform`, `env`, and `home` now travel together to the resolver, the install
  command, and the kill seam. If they move as three loose arguments through
  more than one signature, name the clump and give it a type.
- The service and the launcher must reach `resolveUvx` through the same seam; a
  second copy of the input shape in either file is a duplicate to remove.
- The kill ladder's grace window and the respawn backoff bounds stay named
  constants, never inline literals.

Definition of Done:

- Each risk above is either resolved in a follow-up commit or recorded as
  explicitly not present, with the file and line that prove it, in the commit
  message body.
- `pnpm build`, `pnpm lint`, `pnpm test`, `pnpm test:coverage` pass.

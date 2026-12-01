# TASK-005: Refactor pass over the plan's commits

Review the files touched by the previous 4 commits and identify the
following code risks:
 - **Multiple Sources of Truth**: Same calculations done in multiple places.
 - **Duplicate Code**: Nearly-identical code in multiple methods.
 - **Bloaters**: Too many things done in a single method or class.
 - **Data Clumps**: Single variables that travel in a group for multiple methods.
 - **Shotgun Edits**: Commits with singular changes that touch multiple files.
 - **Feature Envy**: Method where over 50% of the code manipulates a different class.
 - **Magic Numbers**: Literals without context in method bodies.
 - **Overengineering**: Methods with single lines of code or slim classes.
Then address and resolve each risk.

Watch specifically:
- The default-vault existence evidence (root + metadataDir) must have one
  named seam, not two inline `fs.exists` pairs reused between
  `loadRegistry()` and `provisionCore()`.
- The `source: 'default'` entry construction must have one home feeding
  both `loadRegistry()` inclusion and `provisionCore()` push.
- `status()` default-entry lookup (`find(v => v.source === 'default')`)
  must not be duplicated.
- Commit messages in scope: the four preceding TASK commits.

Definition of Done: risks triaged (resolved or explicitly waved with a
one-line reason in the commit body); full `pnpm test` + `pnpm build` +
`pnpm lint` green; lib/client emit committed together.

Dependencies: TASK-001..TASK-004.

# TASK-006: Refactor: Phase 1 platform abstraction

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

Scope notes for this pass:

- The platform string must reach `resolveUvx`, the install command, and the kill
  path from one launcher field, not from repeated `process.platform` reads.
- The launcher and the service must not each carry their own copy of the
  install-URL or executable-name facts.
- TASK-004 carry-in, in scope here: `resolveUvx` reads `env.PATH` and
  `env.LOCALAPPDATA` case-sensitively. Production `process.env` on Windows is a
  case-insensitive view so the shipped path is safe, but an injected or
  hand-built env spelling them `Path` or `LocalAppData` (the Win32 spelling)
  silently yields zero PATH and zero WinGet candidates. Add one named
  case-insensitive env lookup on the resolver's boundary and a test for the
  `Path` spelling, or record the invariant in the `ResolveUvxInput` doc comment
  and pin it with a test that the Linux lookup is exact.
- If the launcher and the service still compute any PATH or candidate list on
  their own, that duplication is in scope for TASK-008.

Definition of Done:

- Each risk above is either resolved in a follow-up commit or recorded as
  explicitly not present, with the file and line that prove it, in the commit
  message body.
- `pnpm build`, `pnpm lint`, `pnpm test`, `pnpm test:coverage` pass.

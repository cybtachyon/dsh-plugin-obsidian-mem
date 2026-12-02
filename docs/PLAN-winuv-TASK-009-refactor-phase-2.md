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

- TASK-008 carry-in, in scope here: the `launcherFactory` call site in
  `startIndexStack` still builds `MilvusLauncherOptions` without `platform` or
  `env`, so the launcher re-reads `process.platform` and `process.env` while the
  pre-warm next to it uses the service's injected `HostPlatform` and env.
  Forward both fields so one host fact set drives resolution, install, and the
  kill path.
- If that forwarding makes `platform`, `env`, and `home` move as three loose
  fields through more than one signature, name the clump (for example a
  `HostFacts` record built once by the service) and pass the named type.
- The kill ladder's grace window and the respawn backoff bounds stay named
  constants, never inline literals.
- TASK-007 carry-in, decide and record either way: `killedChildren` is add-only,
  so a long degraded/respawn loop accumulates stale child entries. Bound it (for
  example drop the entry once the child's exit has been handled) or state in the
  commit body why unbounded is acceptable at one entry per teardown.
- TASK-007 carry-in, measurement only: `packages/service/src/milvus/launcher.ts`
  sits at 77.62% per-file branch coverage against the 78% global floor, and the
  production `defaultSpawner`/`nodeTaskkill`/`defaultUvxPrewarm` arrows are
  unit-uncovered by design. Do not chase the per-file number; if a branch this
  pass adds makes the global floor margin materially thinner, report the new
  global figure rather than lowering a threshold.

Definition of Done:

- Each risk above is either resolved in a follow-up commit or recorded as
  explicitly not present, with the file and line that prove it, in the commit
  message body.
- `pnpm build`, `pnpm lint`, `pnpm test`, `pnpm test:coverage` pass.

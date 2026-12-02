# TASK-007: Terminate the whole uvx process tree on Windows

`child.kill('SIGTERM')` reaches one process. On Windows Node's `kill` maps to
`TerminateProcess` on the direct child only, and `uvx.exe` is a launcher whose
Python `milvus-lite server` grandchild survives, keeps listening, and keeps the
data-dir LOCK, so the next start sees `DataDirLockedError` against a port nobody
owns. The reference plugin's `stopProcessPlan` uses
`taskkill /PID <pid> /T` on a Windows plan and `kill` elsewhere
(`/home/derek/src/dsh-plugin-local-infer/packages/core/src/deploy-steps.ts`).

Changes in `packages/service/src/milvus/launcher.ts`:

- Introduce one kill seam: `MilvusLauncherOptions.processKiller?:
  (child: LiteChild, platform: HostPlatform) => void`, defaulting to a function
  in this module that, on Windows with a defined `child.pid`, spawns
  `taskkill` with `['/PID', String(pid), '/T', '/F']` through
  `node:child_process.spawn` (with an `error` listener so a missing `taskkill`
  never reaches the host's uncaught channel), and otherwise applies the existing
  `SIGTERM` then `SIGKILL` ladder after `killGraceMs`.
- Route every teardown call site through the seam so there is one: `dispose()`
  and the failed-start cleanup branch in `attachOrSpawn()`. Keep the
  grace-window wait (`childExitAfterKill`) unchanged on POSIX; on Windows the
  force kill is terminal, so wait the same window for the `exit` event and log
  when it never arrives.
- Keep `killedChildren` bookkeeping exactly as is: a tree-killed child must not
  flip the launcher to degraded and start a respawn.
- Update the module doc comment and the `dispose()` comment, which currently
  promise "SIGTERM then SIGKILL", to state the OS split.

Carry-in facts from TASK-006, which restructured the same file:

- The two signal sites the seam must take over are `dispose()` (the SIGTERM then
  SIGKILL ladder) and the `catch` branch in `attachOrSpawn()` (a bare SIGTERM).
  `attachLockedOwner()` was extracted out of `attachOrSpawn` in `9a79b93` and
  deliberately does not reap its child, resting on the documented invariant
  that a lock error is only raised after the child exited (`waitForReady`
  checks `watch.exit` first). Preserve that invariant; do not add a second kill
  site there.
- `ChildWatch` now carries `command` and `error` (TASK-005); a tree-killed child
  must still land in `killedChildren` so neither the error nor the exit flips
  the launcher to degraded.

Definition of Done:

- Launcher tests with `platform: 'win32'` and an injected `processKiller`
  assert `dispose()` calls the killer once with the owned child and that no
  `SIGTERM`/`SIGKILL` reaches `FakeChild.kill`; the existing POSIX teardown
  tests keep asserting the `SIGTERM` then `SIGKILL` ladder.
- A test covers the default killer's argv on Windows through an injected spawn
  recorder, or the default killer stays a named exported function tested in
  isolation, so its `taskkill` argv is asserted without a Windows host.
- The degraded-respawn tests still pass: a tree-killed child does not schedule a
  respawn.
- `pnpm build`, `pnpm lint`, `pnpm test` pass; coverage floors hold.

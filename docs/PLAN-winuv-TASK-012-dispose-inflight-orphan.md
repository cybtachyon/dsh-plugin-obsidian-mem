# TASK-012: Do not orphan a child when dispose lands during an in-flight start

Found by the TASK-009 refactor review; a pre-existing lifecycle bug in
`packages/service/src/milvus/launcher.ts`, in scope here because TASK-007 and
TASK-009 reshaped exactly this teardown path.

The race, confirmed in `6c0d07c`:

- `dispose()` reads `this.child`, which stays `null` until the success path of
  `attachOrSpawn()` assigns it, and returns early when nothing is owned.
- The success path (`this.child = child` after `waitForReady` resolves) assigns
  without checking `this.disposed`.
- A `dispose()` that lands while readiness polling is in flight therefore kills
  nothing, and the child that finishes starting afterwards becomes an owned
  child of a disposed launcher: never killed, never reaped, its port file left
  behind, and its later unexpected exit hitting a disposed instance.

The cold-start window is long (the readiness budget is 90 s by launcher default,
600 s through the service config, and a cold `uvx` wheel resolution measured up
to 400 s), so a host shutdown during a first start is an ordinary event, not a
corner case.

Required fix, with the one rule stated once: after `waitForReady` resolves, a
disposed launcher must not adopt the child, and the child must go through the
existing `killChild` seam. Two acceptable shapes, pick one and say why:

- Check `this.disposed` immediately before adopting in `attachOrSpawn()` and,
  when set, `killChild(child)`, clear the port file, and reject with the
  existing `milvus launcher: already disposed` error.
- Or track the in-flight child in a field that `dispose()` also drains, so
  `dispose()` never returns early while a spawn is outstanding.

Preserve the TASK-007 and TASK-009 invariants: `killChild` stays the only
teardown entry point, the `killedChildren` set stays bounded, `attachLockedOwner`
stays kill-free, and the adopted-child path must not start a respawn or flip
degraded.

Definition of Done:

- A launcher test drives the race: `start()` in flight with readiness pending,
  `dispose()` called, then readiness answers; it asserts the child went through
  the injected `processKiller` exactly once, `degraded` stayed false, no respawn
  was scheduled, and the port file is gone.
- A second test keeps the normal ordering honest: `dispose()` after a completed
  `start()` still kills exactly once (the existing teardown tests stay green).
- `pnpm build`, `pnpm lint`, `pnpm test`, `pnpm test:coverage` pass with the
  floors in `vitest.config.ts` unmoved.

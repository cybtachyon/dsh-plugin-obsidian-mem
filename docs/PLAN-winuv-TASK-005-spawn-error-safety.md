# TASK-005: Make a failed child spawn observable instead of fatal or silent

A `spawn` whose program is missing reports through an asynchronous `error`
event. Today neither child path listens: `installUv()` awaits only `exit`, so
the promise never settles, and `spawnLite()`'s child can raise an unlistened
`error` that Node rethrows as an uncaughtException through the host. The
reference plugin's `guardedShellRunner` names this exact trap and listens.

Changes in `packages/service/src/milvus/launcher.ts`:

- Extend the `LiteChild` view with `once(event: 'error', listener: (error: Error) => void): unknown`.
- Add `error: string | null` to the private `ChildWatch` record; `spawnLite()`
  records the first `error` message into it.
- `waitForReady()` bails as soon as `watch.error` is non-null, throwing an error
  that names the unresolved program and the host OS (today a bad `uvxPath` burns
  the whole `readinessTimeoutMs` (the launcher's own default is 90 s; the
  service config hands it 600 s).
- `installUv()` settles on `error` as well as `exit` (whichever lands first),
  logs the failure through `this.log`, and returns `null` so `ensureUvx()`
  raises the actionable uvx-not-found error.
- `childDiedError()` includes the recorded spawn error text when present.
- Give the service's `defaultUvxPrewarm` the same guarantee check: it already
  listens for `error`, so leave it and note in the comment that the listener is
  what keeps a missing uv off the host's uncaught channel (TASK-008 keeps it).

Definition of Done:

- Launcher tests: a spawner whose child emits `error` before any `exit` makes
  `start()` reject within the test timeout (no hang) with a message naming the
  program; the same for the installer child emitting `error`.
- A test asserts readiness polling stops early when the spawn errored, using a
  small `readinessTimeoutMs` and asserting fewer than the full budget of probe
  attempts.
- `FakeChild` in the spec grows an `emitError` helper used by these cases.
- `pnpm build`, `pnpm lint`, `pnpm test` pass; coverage floors hold.

# TASK-001: status() answers the persisted registry

File: `packages/service/src/service.ts`.

Problem: `status()` builds `vaults` from the raw private field
(`const registry = this.registry; vaults: registry === null ? [] : ...`),
so before the first `loadRegistry()` (which today only happens inside
`provisionCore()`) the card poll shows zero vaults even though
`<stateDir>/vaults.json` carries the user's vaults. `listVaults()` and
`GET /obsidian-mem/vaults` already read through `loadRegistry()`.

Change:
- In `status()`, obtain the registry with `this.loadRegistry()` (the
  read-only seam: it reads `vaults.json` and probes paths, never writes,
  never provisions). Map the entries as today.
- Keep `state`, `notice`, and every other field's behavior unchanged in
  this task (notice/defaultVault derive moves are TASK-002 scope).
- `defaultVaultPath` keeps its `this.defaultVault?.path ?? null` form in
  this task; TASK-002 derives it from the registry default entry.
- Update the `/** Status answers the card and audit without triggering
  provisioning. */` doc comment to name the registry read explicitly.

Definition of Done:
- `packages/service/tests/service.spec.ts` suite passes unchanged except
  where a pin genuinely contradicts the fix (none expected: the fresh
  `status is side-effect free` test has no vaults.json on disk, so its
  `toEqual([])` still holds, and `h.fs.mutations` stays empty since
  loadRegistry only reads).
- `pnpm build` green; lib emit committed in the same commit.

Dependencies: none. TASK-002, TASK-003 build on this.

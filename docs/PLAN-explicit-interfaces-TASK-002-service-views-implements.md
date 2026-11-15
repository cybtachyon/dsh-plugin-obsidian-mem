# TASK-002 — Service views: move to the implementing package, declare implements

Per A1, move the three behavior views of `ObsidianMemService` into
`packages/service/src/service.ts` (the file where their single implementation
lives): `MemoryService` (from tools/host.ts), `MemoryEventsService` (from
events/host.ts), `RouteService` (from ui/index.ts). All types they reference
already live in service (or core), so the moves are import-local.

- `ObsidianMemService` gains
  `implements MemoryService, MemoryEventsService, RouteService`.
- tools, events, ui repoint their imports to `../../service/lib/index.js` (or
  the service module that exports the name); old declarations deleted; no
  aliases.
- If the three declarations duplicated a member with drifting signatures,
  converge to one authoritative member shape; record any behavior-affecting
  convergence in the commit message.

DoD: `tsc -b` green (the implements clause IS the 1:1 conformance check for the
three views); `pnpm test` green; `pnpm lint` green; each view declared exactly
once, in service.ts; lib committed.

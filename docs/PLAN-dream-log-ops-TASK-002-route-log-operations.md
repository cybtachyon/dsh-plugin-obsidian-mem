# TASK-002: route the log operations through service.dream()

File: `packages/service/src/service.ts`, method `dream()` (~line 1393).

Replace the `plan`-else-`run` branch with a total switch over
`request.operation ?? 'plan'`:

- `'plan'`: unchanged.
- `'log_read'`: `const value = engine.readDreamLog(); return { operation:
  'log_read', ...value }`.
- `'log_edit'`: `engine.editDreamLog(request.contents ?? '')` mapped to the
  `log_edit` result (contents validation already happened at the tool
  layer; a blank here still reaches the guard, and Q2 decides blank
  handling; prefer forwarding `request.contents ?? ''`).
- `'log_append'`: same shape through `engine.appendDreamLog(...)`.
- `'run'`: unchanged.

Update the `dream()` doc comment to name the three log operations. The
`MemoryService` / `RouteService` view interfaces keep the same `dream()`
signature (the unions widened in TASK-001), so no other service file moves.

Definition of Done: `pnpm build` green; `pnpm test packages/service` green.
Commit.

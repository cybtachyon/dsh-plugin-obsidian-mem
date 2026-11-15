# TASK-008 — events package: remaining implements additions

Apply the still-open TASK-001 inventory rows in `packages/events` (SessionRegistry's
`implements SessionRegistryView` already landed via TASK-003). Every remaining
class gains its `implements <list>` for each plugin interface it structurally
satisfies. Same rule-2 stop condition as TASK-007: report genuine partial
satisfaction instead of adding stubs.

Per TASK-001 (findings doc): no new clauses remain in events beyond the
SessionRegistry x SessionRegistryView clause owned by TASK-003. Do NOT declare
`implements WatchHandle` on SessionRegistry: the pair is an incidental close()
collision (findings row), not a satisfaction. HookLogger (events) vs
RouteLogger (ui) are deliberate per-package host mirrors; do not converge them.
This task reduces to verifying the landed clause against the findings-doc rows
and closing those rows.

DoD: `tsc -b` green; `pnpm test` green; `pnpm lint` green; findings doc rows
closed; lib committed if anything moved.

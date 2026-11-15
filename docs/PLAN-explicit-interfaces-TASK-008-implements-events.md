# TASK-008 — events package: remaining implements additions

Apply the still-open TASK-001 inventory rows in `packages/events` (SessionRegistry's
`implements SessionRegistryView` already landed via TASK-003). Every remaining
class gains its `implements <list>` for each plugin interface it structurally
satisfies. Same rule-2 stop condition as TASK-007: report genuine partial
satisfaction instead of adding stubs.

DoD: `tsc -b` green; `pnpm test` green; `pnpm lint` green; findings doc rows
closed; lib committed.

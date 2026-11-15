# TASK-003 — SessionRegistryView: move to core, make members 1:1

Move `SessionRegistryView` from service.ts to core (`packages/core/src/`,
direction adjudication recorded in TASK-001's findings: only production
implementation is events' SessionRegistry, but service also consumes it and the
package direction is events -> service, so events is not import-compatible;
core is the compliant home). Pure data signatures, core-safe.

Rule 2: `setThinkShotsPerTurn` becomes a required member (the live
SessionRegistry implements it; the version-skew optional is the
runtime-synthesized remainder). The service call site drops its optional
chaining. `SessionRegistry` (events/sessions.ts) gains
`implements SessionRegistryView`.

DoD: `tsc -b` green; `pnpm test` green; `pnpm lint` green; no `?.setThink` call
sites remain; SessionRegistryView declared exactly once in core and re-exported
through the core barrel; lib committed.

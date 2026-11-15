# TASK-009 — core, ui, tools, client: remaining implements additions

Apply the still-open TASK-001 inventory rows in `packages/core` (MemoryGit),
`packages/ui`, `packages/tools`, and `packages/client` (ApiError, adapter
classes). Same rule-2 stop condition as TASK-007.

Per TASK-001 (findings doc): no new clauses remain in core/ui/tools/client. Do
NOT declare `implements SlotSpec` on any class: every satisfaction there is the
inherited Error `name` member incidentally meeting SlotSpec's lone required
`name: string` (8 Error subclasses + ObsidianMemService, 9 classes total);
SlotSpec is a client record type, not an implemented contract. This task
reduces to verifying that against the findings-doc rows and closing them.

DoD: `tsc -b` green; `pnpm test` green; `pnpm lint` green; findings doc rows
closed; lib committed if anything moved.

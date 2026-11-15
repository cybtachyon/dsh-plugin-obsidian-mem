# TASK-009 — core, ui, tools, client: remaining implements additions

Apply the still-open TASK-001 inventory rows in `packages/core` (MemoryGit),
`packages/ui`, `packages/tools`, and `packages/client` (ApiError, adapter
classes). Same rule-2 stop condition as TASK-007.

DoD: `tsc -b` green; `pnpm test` green; `pnpm lint` green; findings doc rows
closed; lib committed (client artifact rebuild if dsh/client.js changed).

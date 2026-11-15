# TASK-005: tool specs for the log operations

File: `packages/tools/tests/dream.spec.ts` (fake service from
`packages/tools/tests/testkit.ts`).

- Definition pins: `DREAM_PARAMETERS.operation.enum` lists the five
  operations; the `contents` property exists and its description names
  `log_edit`/`log_append`; `DREAM_OUTPUT.oneOf` carries the new kinds.
- Forwarding: `executeDream` sends `{ operation: 'log_append', contents }`
  and `{ operation: 'log_edit', contents }` to `service.dream` verbatim
  (untrimmed string preserved).
- `log_edit`/`log_append` with missing or non-string `contents` answer
  `kind: 'failed'` and the service is never called.
- `DreamLogReadRequiredError` from the seam answers
  `kind: 'log_read_required'`; `DreamLogStaleError` answers
  `kind: 'log_stale'`.
- `renderDream` for `log_read` includes the path and the raw contents; for
  `log_edited`/`log_appended` it returns the message.
- Existing plan/run/value pins keep passing (extend the fake service
  `dream()` if its fixture type needs the widened union).

Definition of Done: `pnpm test packages/tools` green. Commit.

# TASK-004: service specs for the log operations

File: `packages/service/tests/dream.spec.ts` (fixture idioms from
`packages/service/tests/dream-testkit.ts`; note: a plan-text pin needs a
budget-independent candidate, but these specs drive the orchestrator
methods / `service.dream()` directly).

Cover on `DreamOrchestrator` (and the `service.dream()` routing):

- `log_read` on an existing diary answers its exact text and path.
- `log_read` on a missing diary answers empty contents and arms the guard
  (Q2).
- `log_append` on a missing diary creates it (with parent dir) and answers
  the appended text; on an existing diary it preserves the old text plus a
  newline separator plus the appended string.
- `log_append` never needs a preceding `log_read`.
- `log_edit` without a preceding `log_read` throws
  `DreamLogReadRequiredError` and does not write.
- `log_read` then `log_edit` writes the contents verbatim (whitespace kept).
- `log_read`, then an outside change to the file, then `log_edit` throws
  `DreamLogStaleError` and does not write.
- No shared vault: every log operation fails with a message naming the
  missing shared vault, and nothing is written.
- `service.dream({ operation: 'log_read' })` / `'log_append'` / `'log_edit'`
  route to the orchestrator and answer the discriminated results.
- `seedDreamsDiary` still seeds at the same path (regression pin for the
  `dreamLogPath()` refactor).

Definition of Done: `pnpm test packages/service` green. Commit.

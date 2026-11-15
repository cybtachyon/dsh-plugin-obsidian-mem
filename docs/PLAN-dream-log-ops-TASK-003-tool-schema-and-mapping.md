# TASK-003: widen the memory_dream tool face

File: `packages/tools/src/dream.ts`.

- `DREAM_DESCRIPTION`: keep the existing plan/run sentences; add one
  sentence stating the three log operations maintain the dream log
  (`DREAMS.md` diary): `log_read` returns the log text, `log_append` adds
  `contents` to it, `log_edit` replaces the whole log with `contents` and
  requires a preceding `log_read`. Say each fact once; put the rules on the
  parameters.
- `DREAM_PARAMETERS`: `operation.enum` becomes
  `['plan', 'run', 'log_edit', 'log_read', 'log_append']` with the
  description extended to name the new values. Add
  `contents: { type: 'string', description: 'The string to write (log_edit
  replaces the whole dream log with it) or append (log_append adds it to the
  log). Applies only to those two operations; ignored by plan, run, and
  log_read.' }`.
- `DREAM_OPERATIONS`: extend the const tuple to the five values.
- `executeDream`: parse `contents` with a raw-string read, NOT
  `optionalString` (it trims; log text must pass through verbatim). Take it
  as `raw['contents']` narrowed to `string | undefined`, and for
  `log_edit`/`log_append` return `failedValue(TOOL_MEMORY_DREAM, ...)` with
  "contents must be a string" when absent or wrong-typed. Forward it on the
  `DreamRequest` when present.
- Catch `DreamLogReadRequiredError` → `{ kind: 'log_read_required', message }`
  and `DreamLogStaleError` → `{ kind: 'log_stale', message }` (import both
  from `../../service/lib/dream.js`).
- `DreamValue` union: add
  `{ kind: 'log_read', path: string, contents: string }`,
  `{ kind: 'log_edited', path: string, message: string }`,
  `{ kind: 'log_appended', path: string, message: string }`.
- `DREAM_OUTPUT` `oneOf`: add the three matching object schemas
  (`additionalProperties: false`, required fields as in the types).
- `mapResult`: map the three engine operations to those kinds.
- `renderDream`: `log_read` renders a header line
  `memory_dream log_read <path> (<n> chars):` then the raw contents; the
  other two kinds ride their `message` through the existing
  non-plan branch.
- `presentCall`: unchanged (log operations read as `other`).

Definition of Done: `pnpm build` green; `pnpm test packages/tools` green.
Commit.

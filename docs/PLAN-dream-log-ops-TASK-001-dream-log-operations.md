# TASK-001: dream-log operations in the service orchestrator

File: `packages/service/src/dream.ts`.

Add to `DreamRequest`: `operation?: 'plan' | 'run' | 'log_edit' | 'log_read' | 'log_append'`
and `contents?: string` (doc: the string a `log_edit` writes as the whole log
or a `log_append` appends; ignored elsewhere).

Extend `DreamEngineResult` with three variants:

- `{ operation: 'log_read', path: string, contents: string }`
- `{ operation: 'log_edit', path: string, message: string }`
- `{ operation: 'log_append', path: string, message: string }`

Add error classes (same shape as `DreamBusyError` / `DreamBlockedError`):

- `DreamLogReadRequiredError`: thrown by `log_edit` when no preceding
  `log_read` armed the guard.
- `DreamLogStaleError`: thrown by `log_edit` when the file bytes changed on
  disk since the last `log_read` (the recorded hash no longer matches).

In `DreamOrchestrator`:

- Private seam `dreamLogPath(): string | undefined` returning
  `join(metadataDir(<first shared vault with facts.exists>), DREAMS_FILE)`.
  Refactor `seedDreamsDiary` to take its path from this seam (single source
  of truth; keep its create-once behavior).
- Private field holding the last log read: `{ contentHash: string } | null`,
  set by `readDreamLog`, cleared on a failed guard.
- `readDreamLog(): { path: string, contents: string }`: resolve the path
  (throw a plain `Error` naming the missing shared vault when undefined);
  read through `deps.fs.readFile` (Q2: a missing file answers `''` and still
  arms the guard); record `contentHash(contents)` (from core `idhash`) for
  the edit guard; return the pair.
- `appendDreamLog(contents: string): { path: string, message: string }`: no
  read guard; create the parent dir (`mkdirp`) and write existing + appended
  text so a missing log is created; appended text separated by a newline.
- `editDreamLog(contents: string): { path: string, message: string }`: no
  recorded read throws `DreamLogReadRequiredError` (message names calling
  `log_read` first); on-disk re-hash mismatch throws `DreamLogStaleError`;
  otherwise write `contents` verbatim and clear the recorded read.

In `DEFAULT_DREAM_PROMPT` (Q1: yes), replace the diary ground rule sentence
"Use the \`read\` and \`edit\` tools ONLY for this file, as it is
not a memory." with instructions to maintain the diary through
`memory_dream` with `operation: 'log_read'`, `'log_append'`, and `'log_edit'`
instead of file tools. Keep the "plain file log, never a memory note" rule.

Definition of Done: `pnpm build` type-checks; no behavior change to
`plan`/`run`; existing dream specs still pass (`pnpm test
packages/service`). Commit.

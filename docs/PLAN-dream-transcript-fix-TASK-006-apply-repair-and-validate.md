# TASK-006: Apply the transcript repair and validate every dream session

## Context

TASK-005's dry-run report is approved. This task rewrites the 13 corrupt
`dream-*` transcripts in place so the harness loads them again, with backups
and a full structural re-validation.

## Steps

1. Confirm no `dream-*` session is live before writing: no
  `dsh`/`node` process holds the transcript open (`fuser` or `lsof` on the
  target file returns nothing) and each session's turn is closed in its own
  transcript (`turn/end` present).
2. Take the backups the tool's report names (outside the session directories),
  then run the tool in `--apply` mode over the 13 WOULD-PATCH transcripts.
3. Re-run the validator replica over all 21 `dream-*` transcripts. Expected: 0
  failures; every previously corrupt transcript now carries `id` + `role` on
  its launch `user/message` and still reports exactly one patched record.
4. Integrity pass per rewritten artifact: `zstd -t` clean; decompressed line
  count equals the pre-repair count from the dry-run report; the first
  decompressed line is still the header record with the same `id`, `cwd`, and
  `createdAt`; `seq` values are gapless and unchanged; `zstd -v -l` reports the
  rebuilt frame count.
5. Leave a one-paragraph record in the task result: how many transcripts were
  rewritten, where the backups live, and how to restore one (copy the backup
  file back over `session.v4.jsonl.zstd`).

## Definition of Done

- The validator replica reports 0 corrupt `dream-*` transcripts.
- All step-4 integrity checks pass for the 13 rewritten artifacts.
- Nothing under `~/.dsh/sessions/` other than the 13 `session.v4.jsonl.zstd`
  artifacts changed (no new files inside session directories, `session.lock`
  and the `~/.dsh/storages/session_projcache/` files untouched).

## Dependencies

- TASK-005. Blocks TASK-007.

# TASK-005: Write the transcript repair tool and dry-run it

## Context

13 `dream-*` transcripts on disk each carry exactly one unidentified
`user/message`: the dream launch prompt written by the pre-fix launcher. The
harness cold-load validator rejects the whole session over it. This task builds
the repair and proves the plan on copies only. No stored byte changes here;
that is TASK-006.

## Facts the tool must encode

- Locations: every `dream-*` directory under `~/.dsh/sessions/*/` (both
  `--home-derek-.dsh-obsidian-mem-db--/` and `_no-cwd/`), artifact
  `session.v4.jsonl.zstd`.
- Patch rule: in each transcript, for every event whose `type` is one of
  `user/message`, `assistant/message`, `system/message`, `developer/message`,
  `tool/result`, take the message object (for `user/message` the event `data`
  itself, otherwise `data.message`). If it lacks a non-empty string `id`, add
  `id` (a fresh UUID) and, when `role` is missing, the role the type implies
  (`user`, `assistant`, `system`, `developer`, `tool`). Nothing else in the
  record changes: `type`, `seq`, `time`, `data.content`, `data.source`,
  `surfaceOp` stay byte-equivalent in decoded form. In particular the tool
  never rewrites a stored `source`: repaired launches keep `{ kind: 'user' }`
  while new launches send the plugin notice form (blueprint decision 2), and
  that divergence is intended.
- Validator replica for the check, mirroring `assertMessageEventShape`:
  message object present, `id` a non-empty string, `role` equal to the type's
  role, `source.kind` a non-empty string, `content` an array; plus the
  type-specific source rules the installed validator applies
  (`system/message` → `system-prompt`, `assistant/message` → `model` with
  non-empty `provider` and `model`, `tool/result` → `tool` with non-empty
  `callId` matching `message.toolCallId`).
- Physical format invariants (`@deepseek-ai/dsh-session-persistence-jsonl`):
  the first zstd frame must decompress to exactly the header record line plus
  one trailing newline (`assertZstdHeaderFrame`, lib/index.js:2298); later
  frames are plain concatenated JSONL and their split carries no meaning
  (`readZstdPrefix`, lib/index.js:2980). So: rebuild the artifact as frame 1 =
  the header record line alone, frame 2 = all remaining record lines, each
  frame an independently complete checksummed zstd frame. The `zstd` CLI
  (1.6.0 is installed) or a two-call `node:zlib` zstd compress concatenated
  into one file both satisfy this.
- Records must keep their exact order and `seq` values, one JSON object per
  line, `\n` terminated, UTF-8, no added or dropped lines.
- Preserve the artifact's file mode (0600) and write via a temporary file in
  the same directory followed by an atomic rename.
- Backups go OUTSIDE the session directory (the store enumerates session
  directories by generation filename; keep its directory clean). One
  timestamped copy per transcript in the tool's own working directory.

## Steps

1. Build the tool where open question 4 of `PLAN-dream-transcript-fix.md` says
   (answer recorded in that file; the recommendation is
   `~/.dsh/experiments/dream-transcript-repair/`). Keep it out of this repo
   unless the recorded answer says otherwise.
2. Give it a `--dry-run` mode (default) and an `--apply` mode, plus
   `--self-test`: `--self-test` round-trips one untouched transcript,
   decompressed → rebuilt → decompressed, and asserts the plaintext is
   byte-identical and the rebuilt first frame decompresses to exactly one line.
   Run it and record the output.
3. Run `--dry-run` across all 21 `dream-*` transcripts and produce the report
   TASK-006 will be gated on, per transcript: path, record count, the `seq` of
   each record it would patch, and a PASS/WOULD-PATCH/SKIP verdict.
4. In the same report, run the validator replica over every transcript and
   state which ones currently FAIL it, and confirm the transcripts with no
   `user/message` at all are untouched SKIPs. The blueprint records 13 corrupt
   of 21 as of `0388fab`; the report is authoritative at run time and the tool
   patches what it flags, never a hardcoded count.

## Definition of Done

- `--self-test` passes (byte-identical round trip; single-line first frame).
- The dry-run report enumerates every `dream-*` transcript with a
  PASS/WOULD-PATCH/SKIP verdict, the seq of each record it would patch, and the
  record count, and it reports zero BLOCKED. No count is hardcoded in the tool
  or asserted from a remembered number: the report states what the validator
  flagged at run time (the blueprint expected 13 corrupt of 21 at blueprint
  time).
- No file under `~/.dsh/sessions/` was modified in this task (verify with
  `find ~/.dsh/sessions -path '*dream-*' -newer <marker>` printing nothing, and
  say so in the result).

## Dependencies

- The Root cause section of `PLAN-dream-transcript-fix.md`. Blocks TASK-006.

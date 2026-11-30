# PLAN-dream-transcript-fix

Make every finished `dream-*` session loadable again and keep new dream runs
loadable: the launch prompt must reach the host as an identified user message,
and the transcripts already on disk that carry an unidentified one must be
repaired.

## Objective

`memory_dream` `operation: "run"` sessions fail to open after a DeepSeek
Harness restart with
`stored session "dream-…" is corrupt: … failed validation: Error: session event
at seq <N> lacks an identified message (gateway/internal)`.
Root-cause it, fix the writer in this plugin, repair the transcripts already
corrupted on disk, and prove the fix on a live run.

## Root cause (verified against the installed harness 0.2.1-alpha.3)

- The validator `assertMessageEventShape` (`@deepseek-ai/dsh-session`
  `lib/types/index.js:255-262`, same code in the
  `@deepseek-ai/dsh-session-persistence-jsonl` worker) checks every
  `developer|system|user|assistant|tool` message event. For `user/message` the
  event payload *is* the message, and it must carry a non-empty string `id`,
  `role: "user"`, a `source.kind`, and an array `content`. The first missing
  check throws `"<subject> lacks an identified message"`.
- Cold load wraps that throw as
  `stored session "<id>" failed validation: …`
  (`@deepseek-ai/dsh-session-persistence/lib/index.js:194`,
  `SessionPersistenceCorruptionError`); `dsh-api-session-controller` surfaces it
  to the GUI as "Failed to load history". One bad record poisons the whole
  session.
- Transcript fact: in every corrupt `dream-*` transcript exactly one record is
  unidentified, and it is always the dream launch prompt, the first
  `user/message` (seq 8 in `dream-005e5b91…`, seq 9 or 10 where a
  runtime-context or relay record lands first). Its data is
  `{ "content": [...], "source": { "kind": "user" } }`: no `id`, no `role`.
  Every later `user/message` (runtime-context snapshot, agent-message relay,
  subagent-settled notice) carries both.
- Writer: `packages/service/src/dream.ts:1159` hands the launch text to
  `handle.agent.followup({ content: [...], source: { kind: "user" } })`.
  The host contract is `Agent.followup(message: UserMessage)`
  (`@deepseek-ai/dsh-agent/lib/types/runtime-types.d.ts:192`) and `UserMessage`
  extends `MessageBase`, which is `id` + `role` + `content` + `source`. The
  plugin's own mirror types the parameter `unknown`
  (`packages/service/src/dream-gateways.ts:123`), so the omission never
  type-checked. The host forwards the argument verbatim into the durable
  `user/message` event; it assigns no identity.
- In-harness idiom: every harness caller builds the message through
  `createUserMessage` from `@deepseek-ai/dsh-llm`, which sets
  `id: brandString(randomUUID())`, `role: "user"`, and freezes it
  (`dsh-headless/lib/index.js:340`, `dsh-command-goal/lib/index.js:100`,
  `dsh-tool-jobs`, `dsh-goal-round-driver`). This plugin is the only writer of
  an unidentified message in the profile.
- Age: introduced with the dreaming orchestrator in `3053b06` (TASK-035). The
  `agentOptions` / `meta.cwd` fixes (`6ebb4e7..c944e92`, `52ec26d`) addressed
  different dream-launch defects and left this one intact.
- Blast radius, `~/.dsh/sessions/` (re-measured at the TASK-002 commit
  `0388fab`): 13 of 21 `dream-*` transcripts are corrupt, each with exactly one
  unidentified `user/message` (11 under `--home-derek-.dsh-obsidian-mem-db--/`,
  2 under `_no-cwd/` from the pre-`meta.cwd` era). The 8 clean ones are all
  `_no-cwd` sessions that never admitted a launch message: zero `user/message`
  events. Repair scope is validator-driven, never this count.
- Repair-relevant persistence invariants: the reader requires the first zstd
  frame to decode to exactly one header line (`assertZstdHeaderFrame`,
  `@deepseek-ai/dsh-session-persistence-jsonl/lib/index.js:2298`); frames after
  the first are concatenated JSONL text and their boundaries carry no meaning
  (`readZstdPrefix`, same file, 2980-3010). Each frame carries its own XXH64
  content checksum. No sidecar seals the transcript: the
  `~/.dsh/storages/session_projcache/sessions/<id>.json` projection cache keys
  rows by `seq` and holds no digest or byte size of the log.

## Verification guidelines

- Run the repo gates named in AGENTS.md from the repo root and record the exact
  counts: `pnpm build`, `pnpm test`, `pnpm lint`, the NodeNext specifier grep,
  the host-boundary import grep (`grep -rn "import .*@deepseek-ai/dsh" packages/*/src`
  must print nothing), and `prek run --files` over the touched paths.
- A new launch-message pin must be proven to bite: temporarily drop the `id`
  (or the `role`) from the produced message, watch the pin fail, restore, and
  re-run. Record the failing assertion text in the task result.
- Repair verification is structural, run over every `dream-*` transcript after
  the patch, with the harness rule applied literally: for each message-typed
  event, the message object must carry a non-empty string `id`, the role the
  type implies, a non-empty `source.kind`, and an array `content`; the header
  record must still be the first frame of the log; the seq sequence must still
  be gapless; the decompressed line count must equal the pre-repair count.
- Runtime proof of the writer fix: restart the host (host packages load at
  startup), drive one real `memory_dream` `operation: "run"`, then decompress
  the newest `dream-*` transcript and confirm its first `user/message` carries
  `id` and `role: "user"`, and open that session in the GUI history view
  (http://127.0.0.1:3080) with no "Failed to load history" banner.
- The repair only touches data under `~/.dsh`; it never touches this repo's
  runtime behavior, so a repair mistake must be recoverable from the `.bak`
  copies the repair leaves behind.

## Decisions (questionnaire answers, 2026-11-29)

1. Identity mechanism: build the launch message locally with `randomUUID()`
   from `node:crypto` behind a typed mirror at the host boundary. No new
   dependency, and the repo gate that keeps `@deepseek-ai/dsh*` out of
   `packages/*/src` still prints nothing.
2. `source` of the launch prompt: switch from `{ kind: 'user' }` to the plugin
   notice form the recall injections use,
   `{ kind: 'plugin:obsidian-mem', form: 'notice', summary }`, with the summary
   bounded to the harness's 120-character notice bound. Consequence accepted
   and recorded: the 13 stored transcripts repaired in TASK-006 keep
   `source: { kind: 'user' }`, because the repair is identity-only. Stored
   dream launches therefore stay labelled as user turns while new launches
   render as plugin notices. Nothing in the validator cares either way, and no
   repair step may rewrite a stored `source`.
3. Repair scope: all 13 corrupt transcripts, in place, with backups kept
   outside the session directories.
4. Repair tool home: `~/.dsh/experiments/dream-transcript-repair/`, not this
   repo.
5. Verification depth: the full gates plus one live `memory_dream` run after a
   host restart, with the new transcript validated and opened in the GUI.

## Micro-tasks

### Phase 2: identified launch message (plugin writer)

 - [x] [TASK-001-launch-message-mirror](docs/PLAN-dream-transcript-fix-TASK-001-launch-message-mirror.md)
 - [x] [TASK-002-identified-launch-followup](docs/PLAN-dream-transcript-fix-TASK-002-identified-launch-followup.md)
 - [x] [TASK-003-launch-message-spec-pins](docs/PLAN-dream-transcript-fix-TASK-003-launch-message-spec-pins.md)
 - [x] [TASK-004-refactor-launch-identity](docs/PLAN-dream-transcript-fix-TASK-004-refactor-launch-identity.md)

### Phase 3: repair the transcripts already on disk

 - [x] [TASK-005-repair-script-dry-run](docs/PLAN-dream-transcript-fix-TASK-005-repair-script-dry-run.md)
 - [x] [TASK-006-apply-repair-and-validate](docs/PLAN-dream-transcript-fix-TASK-006-apply-repair-and-validate.md)

### Phase 4: gates and runtime proof

 - [x] [TASK-007-gate-sweep](docs/PLAN-dream-transcript-fix-TASK-007-gate-sweep.md)
 - [ ] [TASK-009-coverage-exception-comment](docs/PLAN-dream-transcript-fix-TASK-009-coverage-exception-comment.md)
 - [ ] [TASK-008-live-dream-runtime-proof](docs/PLAN-dream-transcript-fix-TASK-008-live-dream-runtime-proof.md)

## Task dependencies

- TASK-001 → TASK-002 (the mirror names the type the writer constructs).
- TASK-002 → TASK-003 (the pins assert what the writer now produces).
- TASK-001, TASK-002, TASK-003 → TASK-004 (the refactor pass reviews those commits).
- The Root cause section → TASK-005 (the script encodes the validator rule and
  the frame invariant read there).
- TASK-005 → TASK-006 (dry run report approved before any byte is rewritten).
- TASK-004, TASK-006 → TASK-007 (the sweep covers the final tree).
- TASK-007 → TASK-009 (the sweep's two config-comment findings are this task).
- TASK-009 → TASK-008 (the live run proves the final tree).

# PLAN-dream-log-ops

Objective: give `memory_dream` three dream-log operations so dreaming agents
can maintain the `DREAMS.md` diary through the plugin instead of getting
stuck on raw file `edit` calls. New `operation` values: `log_read` (reads the
dream log, used for auditing), `log_append` (appends `contents` to the log,
used by dreaming agents), `log_edit` (writes `contents` as the whole log;
requires a preceding `log_read`, the same read-before-write rule the `edit`
and `memory_write` tools enforce). New `contents` parameter applies only to
`log_edit` and `log_append` and carries the string to write or append.

## Verification guidelines

- Gates per AGENTS.md: `pnpm build`, `pnpm test`, `pnpm lint`,
  `prek run --files <paths>` before each commit. `packages/*/lib` is tracked;
  the build must leave the tree clean.
- NodeNext grep: `grep -rn "from '\.\{1,2\}/[^']*\.tsx\?'" packages/*/src`
  prints nothing.
- Host-side change: after shipping, ask the user to restart DSH, then run a
  `memory_dream` with `operation: "log_read"` / `"log_append"` to verify.

## Open questions

See the Questionnaire section below for the recorded answers.

- Q1: Should `DEFAULT_DREAM_PROMPT`'s diary ground rule (currently "Use the
  `read` and `edit` tools ONLY for this file") be retargeted to the new
  `memory_dream` log operations? Existing installs keep their seeded
  `dream-prompt.md` either way (seed-once).
- Q2: When the `DREAMS.md` log does not exist on disk yet, should `log_read`
  return empty contents (and arm the read guard for a later `log_edit`) or
  answer a dedicated error kind?

## Questionnaire (answers)

- Q1 (prompt): Yes. `DEFAULT_DREAM_PROMPT`'s diary rule is retargeted to
  `memory_dream` with `log_read` / `log_append` / `log_edit` instead of the
  raw `read`/`edit` tools. Seeded prompts stay untouched (seed-once).
- Q2 (missing log): `log_read` on a missing log answers the path with empty
  contents and arms the read guard, so a later `log_edit` creates the file.
  No dedicated error kind.
- Q3 (log path): the operations target the one resolved path
  `<first shared vault>/.obsidian-mem/metadata/DREAMS.md`. No path argument
  on the tool.

## Micro-tasks

### Phase 1: Service layer

 - [x] [TASK-001-dream-log-operations](docs/PLAN-dream-log-ops-TASK-001-dream-log-operations.md)
 - [x] [TASK-002-route-log-operations](docs/PLAN-dream-log-ops-TASK-002-route-log-operations.md)

### Phase 2: Tool layer

 - [x] [TASK-003-tool-schema-and-mapping](docs/PLAN-dream-log-ops-TASK-003-tool-schema-and-mapping.md)

### Phase 3: Tests

 - [x] [TASK-004-service-log-ops-specs](docs/PLAN-dream-log-ops-TASK-004-service-log-ops-specs.md)
 - [x] [TASK-005-tool-log-ops-specs](docs/PLAN-dream-log-ops-TASK-005-tool-log-ops-specs.md)

### Phase 4: Verification

 - [x] [TASK-006-gate-sweep](docs/PLAN-dream-log-ops-TASK-006-gate-sweep.md)

## Task dependencies

- TASK-002 depends on TASK-001 (routes the orchestrator methods and errors).
- TASK-003 depends on TASK-001 + TASK-002 (imports the widened unions/errors).
- TASK-004 depends on TASK-001 + TASK-002.
- TASK-005 depends on TASK-003.
- TASK-006 depends on all previous tasks.

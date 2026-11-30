# PLAN-recall-budget

Rebaseline the shipped global memory injection budget (`GLOBAL_MEMORY_TOKENS`,
`budgets.globalMemoryTokens`), currently 1500 tokens, to the measured average
end-to-end token usage of one development cycle taken from the DSH session
store, plus a buffer. Then review that number against the intent the budget was
built to serve and deliver a written list of additional steps that restore that
intent at the new scale.

## Objective

- The 1500-token ceiling is spent by the first turn-start recall flow of any
  real cycle, after which `packages/events/src/turnStart.ts` suppresses all
  fresh turn-start recall for every live session until a successful
  `memory_dream` run or a host restart zeroes the counter.
- Sizing must come from real DSH session data, not from a guess. The store
  holds 980 sessions (408 depth-0 roots, 572 subagents), and each session's
  provider-reported token totals are durable in
  `~/.dsh/storages/session_projcache/sessions/*.json` under the `tokenUsage`
  projection row.

## Verification guidelines

- Repo gates are the ones AGENTS.md names (`pnpm build`, `pnpm test`,
  `pnpm test:coverage`, `pnpm lint`, `prek run --files`); this plan adds no new
  gate and changes no threshold.
- `packages/*/lib` is tracked: every `packages/core/src` edit ships its re-emitted
  `packages/core/lib` emit in the same commit, and a second `pnpm build` must
  leave `git status --porcelain` empty.
- The number is a shipped default with six live readers (core constant,
  `DEFAULT_BUDGETS`, the turn-start gate, the audit budget report, the dream
  plan text, the client card meter). Verification is that all six report the
  same new figure and that no surface restates the old one.
- The measurement is reproducible: the probe script is kept outside the repo
  (under `~/.dsh/experiments/`), and the findings doc records the exact paths
  it read so a later run can re-derive the table.
- Host-side effect: the new default reaches the running process only after a
  host restart or a bundle toggle. The live session cannot restart its own
  host, so the live proof is an operator action and is recorded as such.

## Decisions (questionnaire answered 2026-11-29)

1. **Metric**: "It should match the average of what it actually measures:
   injected global memory context." The sizing basis is therefore the tokens
   the plugin itself injected as memory recall, charged with the plugin's own
   estimator (`approxTokens` = `ceil(chars / 4)`,
   `packages/core/src/constants.ts`) and read back from the durable
   `plugin:obsidian-mem` messages in the session logs. Provider billing tokens
   (the 13.5M/50.7M figures measured along the way) are the wrong unit: they
   count every context re-send of the session, not memory context.
2. **Sample**: one development cycle = a depth-0 root session plus the
   subagents it delegated, summed, because
   `SessionRegistry.totalRecallTokensUsed()` sums the same shape (every live
   session in the process). Completed, memory-active cycles only: the 21 cycles
   in `/home/derek/src/dsh-plugin-obsidian-mem` that finished and received at
   least one injection. Out of the population: the cycle in flight at run time
   (its total grows between two runs of the probe) and the 4 cycles that
   received nothing, 3 of which predate the plugin's first injection in this
   store (2026-11-12 10:57).
3. **Buffer**: +25%.
4. **Rounding**: 3 significant figures.
5. **Wording**: yes, correct the "per-session" drift in the constant comment
   and the README row in this plan.

**Resulting default**: `689,966 / 21 = 32,855.52` injected tokens per
memory-active completed development cycle, `× 1.25 = 41,069.405`, rounded to 3
significant figures = **41,100** tokens (15.7% of the 262,144 context window;
the outgoing 1,500 was 0.57%). The conservative alternative computed from every
completed cycle including the starved ones, `27,598.64 × 1.25`, rounds to
34,500 and is recorded but not shipped.

## Micro-tasks

### Phase 1 — Measurement and decision

 - [ ] [TASK-001-measure-session-usage](docs/PLAN-recall-budget-TASK-001-measure-session-usage.md)
 - [ ] [TASK-002-record-budget-decision](docs/PLAN-recall-budget-TASK-002-record-budget-decision.md)

### Phase 2 — Raise the shipped default

 - [ ] [TASK-003-raise-core-default](docs/PLAN-recall-budget-TASK-003-raise-core-default.md)
 - [ ] [TASK-004-repin-core-spec](docs/PLAN-recall-budget-TASK-004-repin-core-spec.md)
 - [ ] [TASK-005-sync-readme-knob](docs/PLAN-recall-budget-TASK-005-sync-readme-knob.md)
 - [ ] [TASK-006-sync-test-fixtures](docs/PLAN-recall-budget-TASK-006-sync-test-fixtures.md)

### Phase 3 — Review and gates

 - [ ] [TASK-007-refactor-risk-review](docs/PLAN-recall-budget-TASK-007-refactor-risk-review.md)
 - [ ] [TASK-008-full-gate-sweep](docs/PLAN-recall-budget-TASK-008-full-gate-sweep.md)

### Phase 4 — Design-intent review

 - [ ] [TASK-009-intent-review-and-next-steps](docs/PLAN-recall-budget-TASK-009-intent-review-and-next-steps.md)

## Task dependencies

- TASK-001 → TASK-002 (the decision cites the measured table).
- TASK-002 → TASK-003 (the constant takes the decided integer).
- TASK-003 → TASK-004, TASK-005, TASK-006 (all three mirror the new default).
- TASK-004, TASK-005, TASK-006 → TASK-007 → TASK-008.
- TASK-008 → TASK-009 (the review states what the shipped gates actually do at
  the new number, which requires the gate sweep to have passed).
- No task depends on a host restart; the live proof is an operator follow-up.

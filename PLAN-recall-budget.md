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
  holds roughly a thousand session logs under
  `~/.dsh/sessions/<flattened-cwd>/<session-id>/session.v4.jsonl.zstd`, each
  carrying its header (`cwd`, `delegationDepth`, `parentSession`) and every
  recall message the plugin injected. The projection cache under
  `~/.dsh/storages/session_projcache/sessions/*.json` holds provider-reported
  token totals and covers every log once ids are matched prefix-tolerantly
  (TASK-010 measured 987 of 987; an earlier one-sided join made it look like
  60%), but it is read for the rejected families only: provider billing counts
  every context re-send and occupancy counts the whole surface, so neither is
  the governed quantity no matter how complete the join is.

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
   and end-of-session context occupancy (exploratory pass: a cycle-tree mean in
   the tens of millions, occupancy in the tens of thousands; not reproducible
   against the projection cache, see TASK-010) are the wrong unit either way:
   the first counts every context re-send of the session, the second counts the
   whole surface, and neither is memory context.
2. **Sample**: one development cycle = a depth-0 root session plus the
   subagents it delegated, summed, because
   `SessionRegistry.totalRecallTokensUsed()` sums the same shape (every live
   session in the process). Completed, memory-active cycles only: the 21 cycles
   in `/home/derek/src/dsh-plugin-obsidian-mem` that finished and received at
   least one injection. Out of the population: the cycle in flight at run time
   (its total grows between two runs of the probe) and the 4 cycles the probe
   scores as receiving nothing, which split four ways rather than two: 2
   zero-turn stubs that never opened a turn (`session-cfeb926c` 2026-11-11
   23:09, `session-0446114d` 2026-11-29 15:37), 1 five-message single-turn
   cycle that predates the store's first `plugin:obsidian-mem` record at
   2026-11-12 07:45 (`session-d201a529`), and 1 five-message single-turn cycle
   after that anchor whose only turn died across five LLM retry cycles
   (`session-095eccb5` 2026-11-14 21:23). That last cycle is not injection-free
   at run time: five plugin notices survive inside `agent/inbox/spliced`
   records and never landed as `user/message` records, while the probe scores
   only the durable top-level `data.source.kind` form. Whether spliced-embedded
   injections count is TASK-010's to settle, and settling it can move that
   cycle into the population and change the 689,966 sum.
3. **Buffer**: +25%.
4. **Rounding**: 3 significant figures.
5. **Wording**: yes, correct the "per-session" drift in the constant comment
   and the README row in this plan.
6. **Charge policy, settled by TASK-010 (613aca0)**: the plugin charges every
   `injectNotice` at hand-off (`toolkit.ts:199-206` then
   `turnStart.ts:183-193`), whether or not a durable `user/message` ever lands,
   and the durable form plus the `agent/inbox/spliced` `data.inserted[]` form
   share one message id, so they are one injection logged twice. The faithful
   family is therefore the message-id union, charged once. TASK-001 scored the
   durable form only, which dropped the notices that never landed.

**Resulting default, corrected by TASK-010**: the faithful union basis is
`692,483 / 22 = 31,476.50` injected tokens per memory-active completed
development cycle, `× 1.25 = 39,345.625`, rounded to 3 significant figures =
**39,300** tokens (15.0% of the 262,144 context window; the outgoing 1,500 was
0.57%). The value shipped first, 41,100, came from the durable-only basis
`689,966 / 21 = 32,855.52` and is superseded: keeping it would leave a shipped
constant that no longer derives from the recorded basis, which is the drift this
plan exists to remove. The 4.4% distance is inside the estimator's own
uncertainty, so re-shipping the lower faithful figure carries no behavioral
risk. TASK-012 moves the value across the mirrors. The conservative alternative
computed from every completed cycle including the starved ones,
`27,598.64 × 1.25`, rounds to
34,500 and is recorded but not shipped.

## Micro-tasks

### Phase 1 — Measurement and decision

 - [x] [TASK-001-measure-session-usage](docs/PLAN-recall-budget-TASK-001-measure-session-usage.md)
 - [x] [TASK-002-record-budget-decision](docs/PLAN-recall-budget-TASK-002-record-budget-decision.md)
 - [x] [TASK-010-reproducible-rejected-basis](docs/PLAN-recall-budget-TASK-010-reproducible-rejected-basis.md)

### Phase 2 — Raise the shipped default

 - [x] [TASK-003-raise-core-default](docs/PLAN-recall-budget-TASK-003-raise-core-default.md)
 - [x] [TASK-011-close-interim-red](docs/PLAN-recall-budget-TASK-011-close-interim-red.md)
 - [x] [TASK-004-repin-core-spec](docs/PLAN-recall-budget-TASK-004-repin-core-spec.md)
 - [x] [TASK-005-sync-readme-knob](docs/PLAN-recall-budget-TASK-005-sync-readme-knob.md)
 - [x] [TASK-006-sync-test-fixtures](docs/PLAN-recall-budget-TASK-006-sync-test-fixtures.md)
 - [x] [TASK-012-reship-faithful-basis](docs/PLAN-recall-budget-TASK-012-reship-faithful-basis.md)

### Phase 3 — Review and gates

 - [ ] [TASK-007-refactor-risk-review](docs/PLAN-recall-budget-TASK-007-refactor-risk-review.md)
 - [ ] [TASK-008-full-gate-sweep](docs/PLAN-recall-budget-TASK-008-full-gate-sweep.md)

### Phase 4 — Design-intent review

 - [ ] [TASK-009-intent-review-and-next-steps](docs/PLAN-recall-budget-TASK-009-intent-review-and-next-steps.md)

## Task dependencies

- TASK-001 → TASK-002 (the decision cites the measured table).
- TASK-001, TASK-002 → TASK-010 (the rejected families are recomputed over the
  population TASK-002 fixes, with the id-join and exclusion rules stated).
- TASK-002 → TASK-003 (the constant takes the decided integer).
- TASK-003 → TASK-011 → TASK-004, TASK-005, TASK-006. TASK-003 left the suite
  red because two further artifacts restate the shipped default outside its
  file set (the settings-card placeholder copy plus its `dsh/client.js` emit,
  and the service default-config fixture); TASK-011 closes them and is the only
  task allowed to touch the client half.
- TASK-010, TASK-011 → TASK-007 → TASK-008 (the gate sweep needs a green suite).
- TASK-008 → TASK-009 (the review states what the shipped gates actually do at
  the new number, which requires the gate sweep to have passed).
- No task depends on a host restart; the live proof is an operator follow-up.

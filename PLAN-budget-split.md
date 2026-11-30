# PLAN-budget-split

Split the single `budgets.globalMemoryTokens` knob into two budgets, each with its
own meter, window, and consequence.

| | Budget A: spending cap | Budget B: turn-start memory |
| --- | --- | --- |
| Knob | `budgets.recallSpendTokens` (new) | `budgets.globalMemoryTokens` (keeps the name) |
| Counts | every recall injection on all four paths: turn-start, Read-tool intercept, Think-stream intercept, pinned `GLOBAL.md` | only what turn start injects: each vault's `GLOBAL.md` plus the turn-start recall package and guidance line |
| Default | 40,000 tokens (was 39,300; +1.8%, 15.3% of a 262,144 window) | 2,860 tokens (measured, findings §15; 1.1% of a 262,144 window; 20 of 23 cycles inside) |
| Window | unchanged: summed live counters since the last successful dream or host restart | one development cycle (a depth-0 root plus its subagents), reset when a new root session registers |
| Over limit | stop pasting on all four paths, trimming to what still fits rather than switching the channel off | never suppress; emit the compaction recommendation (audit `budget.over`, card meter, dream plan text) |

Provenance: `docs/research/recall-budget-sizing-findings.md` §14.3. The split
absorbs steps 1, 2, 4, 7, and 8. Step 3 becomes a decision inside Budget A's
over-limit branch (Q-TRIM). Steps 5 (envelope markup charge), 6 (upper bound
tied to the live context window), and 9 (moving `measure.py` plus
`wrapper_overhead.py` into the repo) stay independent and out of this plan.

## Acceptance checks

1. Raising Budget A visibly changes total injected tokens on all four paths
   (it does not do that today; only the 5.5% turn-start path consulted the gate).
2. Budget B firing never removes memory from a session.
3. Compacting `GLOBAL.md` lowers Budget B's reading within the next cycle; a
   successful dream run resets Budget A.
4. Both meters are readable on the card without running an audit.

## Verification guidelines

Run all repo gates from the repo root per AGENTS.md "Testing Instructions":
`pnpm build`, `pnpm test`, `pnpm test:coverage` (floors 85/85/78/85),
`pnpm lint`, the NodeNext import grep, and `prek run --files <paths>` before
each commit. Additional rules specific to this plan:

- `packages/*/lib` and `dsh/client.js` are tracked. Every task that edits
  `src` must run `pnpm build` and commit the re-emitted artifacts in the same
  commit; a task that leaves lib drift uncommitted breaks the next task.
- Test fixtures that restate a default must spread `DEFAULT_BUDGETS` and
  override only the knob under test (precedent: commits a837d99, 464e46a).
- The two core-spec witnesses stay bare literals, one per default
  (`constants.spec.ts`); never import the constant into its own witness.
- Budget B over-limit paths must assert the absence of suppression: injection
  tests that keep Budget A generous.
- Commit messages carry no external assistant attribution (prek commit-msg hook).
- For a single-file test run spell the filter as a bare positional:
  `pnpm exec vitest run <file>`; `pnpm test -- <file>` runs the whole tier.
- Any change to a shipped budget default also moves the card placeholder
  literal in `packages/client/src/sections/configuration.tsx` (pinned in
  `configuration.spec.ts` against `DEFAULT_BUDGETS`) and re-emits
  `dsh/client.js` (precedent: 51a1fd0, ae51d07).
- Any `CARD_SETTINGS_KEYS` addition force-lands a `CONFIG_FIELDS` row in
  `packages/client/src/sections/configuration.tsx` (paths pinned equal to
  the whitelist), the ui `testkit.ts` status/cardSettings fakes, and the
  `dsh/client.js` emit (precedent: 1127d7b).
- Sibling sessions may share this checkout and git index. Stage with explicit
  paths, commit with `git commit -- <explicit paths>`, and verify
  `git status --porcelain` shows only this task's paths staged before
  committing (precedent: swept foreign paths, 2026-11-13; a `.js.map` left
  unstaged after `git add`, 2026-11-14).

## Open questions (answers persisted below as they arrive)

- Q-SEED: how the measured turn-start-channel figure becomes Budget B's
  shipped default (TASK-001). Answer: mean x 1.25, three significant figures,
  the Budget A recipe applied to the measured per-cycle turn-start channel
  mean (approved 2026-11-29).
- Q-TRIM: the trim-to-fit shape in Budget A's over-limit branch on the three
  search-recall paths (TASK-007/008). Answer: drop whole blocks until it
  fits; pinned `GLOBAL.md` keeps its existing character-slice clamp; the
  guidance line is dropped (never memory) when it does not fit (approved
  2026-11-29).
- Q-CYCLE: which `agent/created` registrations reset the Budget B cycle window
  (TASK-006). Answer: any non-dream, non-subagent depth-0 registration,
  including resuming an old root session; dream-lineage and subagent
  registrations never reset it (approved 2026-11-29).
- Q-CARD: whether the card's audit-echo meter path is retired in favor of both
  meters reading live status numbers (TASK-012). Answer: retired; both meters
  read `status.budgetUsage` live indexes, the `lastBudget` prop and the
  pre-audit hint are deleted (approved 2026-11-29).

## Task dependencies

- TASK-001 -> TASK-002 (final Budget B default value)
- TASK-002 -> TASK-003, TASK-004 (constant names exist)
- TASK-003, TASK-004 -> TASK-005 (config knob + contract exist for the registry)
- TASK-005 -> TASK-006, TASK-007 (counters and resets exist)
- TASK-003, TASK-005 -> TASK-007 (turnStart reads `budgets.recallSpendTokens`)
- TASK-007 -> TASK-008 (shared gate helper/idiom lands first)
- TASK-005, TASK-003 -> TASK-009 (view slice + knob for the service indexes)
- TASK-009 -> TASK-010, TASK-011, TASK-012 (index semantics fixed first)
- TASK-010, TASK-011, TASK-012 -> TASK-013 (docs record shipped wording)
- TASK-013 -> TASK-014 -> TASK-015 (refactor, then whole-range gate sweep)

## Tasks

### Phase 1: Measure, constants, config, contract

 - [x] [TASK-001-measure-seed-confirm](docs/PLAN-budget-split-TASK-001-measure-seed-confirm.md)
 - [x] [TASK-002-constants-two-budgets](docs/PLAN-budget-split-TASK-002-constants-two-budgets.md)
 - [x] [TASK-003-config-knob](docs/PLAN-budget-split-TASK-003-config-knob.md)
 - [x] [TASK-004-core-budget-contract](docs/PLAN-budget-split-TASK-004-core-budget-contract.md)

### Phase 2: Events (counters, windows, gates)

 - [ ] [TASK-005-registry-two-counters](docs/PLAN-budget-split-TASK-005-registry-two-counters.md)
 - [ ] [TASK-006-cycle-reset-hook](docs/PLAN-budget-split-TASK-006-cycle-reset-hook.md)
 - [ ] [TASK-007-turnstart-gate-rewrite](docs/PLAN-budget-split-TASK-007-turnstart-gate-rewrite.md)
 - [ ] [TASK-008-intercept-spend-gate](docs/PLAN-budget-split-TASK-008-intercept-spend-gate.md)

### Phase 3: Service and report surfaces

 - [ ] [TASK-009-service-budget-views](docs/PLAN-budget-split-TASK-009-service-budget-views.md)
 - [ ] [TASK-010-audit-dream-wording](docs/PLAN-budget-split-TASK-010-audit-dream-wording.md)
 - [ ] [TASK-011-tools-renderer-wording](docs/PLAN-budget-split-TASK-011-tools-renderer-wording.md)

### Phase 4: Card and docs

 - [ ] [TASK-012-card-two-meters](docs/PLAN-budget-split-TASK-012-card-two-meters.md)
 - [ ] [TASK-013-readme-findings](docs/PLAN-budget-split-TASK-013-readme-findings.md)

### Phase 5: Refactor and sweep

 - [ ] [TASK-014-refactor-sweep](docs/PLAN-budget-split-TASK-014-refactor-sweep.md)
 - [ ] [TASK-015-gate-sweep](docs/PLAN-budget-split-TASK-015-gate-sweep.md)

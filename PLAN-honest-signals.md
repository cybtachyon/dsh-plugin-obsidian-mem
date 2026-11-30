# PLAN-honest-signals

Objective: make every signal this plugin emits tell the truth. Fixes the LLM
pass config path (the `apiKeyEnv: ''` sentinel is dropped by `buildIndexer` and
the 15 s timeout undercuts the measured 23.8 s endpoint p50), churn attribution
(commits credit every touched path, so read bumps masquerade as re-authoring),
two knobs that lie (`git.churnThresholdPercent` gates nothing; `git.churnWindowCommits`
0.5 truncs to 0 silently), two write-time advisory warnings, the recurring
budget-default re-authoring in the card, the vault-side note debt the dream
diary carries, the dream-run reach decision, and the two semantic lies (read
dirt that never commits, AGENTS.md sentences that drifted from the code).

## Verification guidelines

Not a restatement of AGENTS.md; those gates (build, test, coverage floors,
isolated lint, prek, commit-msg hook) still apply per task.

- Gates run from the repo root, sequenced build -> test -> coverage -> lint ->
  prek. Run `pnpm lint` only after any coverage job finishes (known concurrency
  artifact, recorded in the vault).
- `lib` is tracked: stage the emit with every src change, never `git add -A`.
- Host-side behavior (`packages/{service,ui,tools,events}/lib`) is verified
  against the live host only after a restart; never restart the host from
  inside a task that this session depends on. Live measurements run through a
  scripted Node harness against the built `lib` or through the GUI routes.
- Acceptance is the nine Done-when clauses from the user report, mapped in
  TASK-023.
- Vault-side tasks operate through the `memory_*` tools on the shared vault at
  `/home/derek/.dsh/obsidian-mem`; they commit nothing in this repo.

## Open questions (answers persisted below after the questionnaire)

1. Q1 churn window: raise `DEFAULT_CHURN_WINDOW_COMMITS` (8) to what value?
2. Q2 churn carve-out: how do `dream` and the initial-commit subjects count
   after path credit goes subject-based (credit, denominator, or both excluded)?
3. Q3 LLM timeout: config knob `llm.timeoutMs` or a raised named constant
   (measured p50 23,799 ms)?
4. Q4 `git.churnThresholdPercent`: make it enforce (wire `churnStressors` into
   the audit) or fix the copy and delete the dead `churnStressors`?
5. Q5 budget defaults: payload defaults slice on `GET /obsidian-mem/settings`
   or a node-free core defaults module the client imports?
6. Q6 read-bump dirt: give read bumps their own labeled commit, or exempt
   bump-only dirt from the audit's clean reading?
7. Q7 dream reach: accept link sweeps / external-repo merge checks / archive
   relocation as session tasks and record the decision, or build a narrow
   read-only git fact for arbitrary repo paths?
8. Q8 retag targets: which scope type do the two live `type: feedback` notes
   (GLOBAL.md, typescript declarative best practices) take?

## Answers (2026-11-30 questionnaire; all eight confirmed)

1. Q1: `DEFAULT_CHURN_WINDOW_COMMITS` 8 -> **40** (diary run-3 item 1 figure).
2. Q2: **Denominator counts all commits; credit only named writes.**
   `dream` and initial commits keep window slots but name no path, so they
   never inflate a note's churn; no log-time exclusion, no over-fetch.
3. Q3: **Named config knob `llm.timeoutMs`, default 45000**, wired through
   config validation, `CARD_SETTINGS_KEYS`, the card, `buildIndexer`, and
   `LlmRefinerOptions`.
4. Q4: **Fix the copy; delete dead `churnStressors`.** The percent stays
   dream-prompt advisory guidance; the card tooltip and core doc stop
   claiming an enforced gate.
5. Q5: **Payload defaults slice** on `GET /obsidian-mem/settings`,
   interpolated into the seven placeholders; digits stay out of the tracked
   `dsh/client.js`.
6. Q6: **Read bumps get their own labeled commit `read_stats <relPath>`** on
   the vault serial lane; subject-based churn ignores the subject; no
   `--max-count` over-fetch.
7. Q7: **Accept as session tasks; record the boundary.** No git-fact feature.
8. Q8: **GLOBAL.md -> `global`; typescript-declarative-best-practices.md ->
   `reference`.**

## Task index

### Phase A: LLM pass config path
 - [x] [TASK-001-llm-apikey-sentinel](docs/PLAN-honest-signals-TASK-001-llm-apikey-sentinel.md)
 - [x] [TASK-002-llm-timeout-knob](docs/PLAN-honest-signals-TASK-002-llm-timeout-knob.md)
 - [x] [TASK-003-llm-reindex-verify](docs/PLAN-honest-signals-TASK-003-llm-reindex-verify.md)
 - [x] [TASK-004-refactor-phase-a](docs/PLAN-honest-signals-TASK-004-refactor-phase-a.md)

### Phase B+C: churn attribution, window, lying knobs
 - [x] [TASK-005-churn-subject-credit](docs/PLAN-honest-signals-TASK-005-churn-subject-credit.md)
 - [x] [TASK-006-churn-window-raise](docs/PLAN-honest-signals-TASK-006-churn-window-raise.md)
 - [x] [TASK-007-churn-threshold-truth](docs/PLAN-honest-signals-TASK-007-churn-threshold-truth.md)
 - [x] [TASK-008-churn-window-validation](docs/PLAN-honest-signals-TASK-008-churn-window-validation.md)
 - [ ] [TASK-009-refactor-phase-bc](docs/PLAN-honest-signals-TASK-009-refactor-phase-bc.md)

### Phase D: write-time warnings and link resolution
 - [ ] [TASK-010-type-scope-warning](docs/PLAN-honest-signals-TASK-010-type-scope-warning.md)
 - [ ] [TASK-011-link-form-warning](docs/PLAN-honest-signals-TASK-011-link-form-warning.md)
 - [ ] [TASK-012-service-warnings-channel](docs/PLAN-honest-signals-TASK-012-service-warnings-channel.md)
 - [ ] [TASK-013-audit-link-resolution](docs/PLAN-honest-signals-TASK-013-audit-link-resolution.md)
 - [ ] [TASK-014-refactor-phase-d](docs/PLAN-honest-signals-TASK-014-refactor-phase-d.md)

### Phase E: budget defaults stop being re-authored
 - [ ] [TASK-015-defaults-slice](docs/PLAN-honest-signals-TASK-015-defaults-slice.md)
 - [ ] [TASK-016-note-default-split](docs/PLAN-honest-signals-TASK-016-note-default-split.md)

### Phase F: vault session
 - [x] [TASK-017-vault-retag-zh](docs/PLAN-honest-signals-TASK-017-vault-retag-zh.md)
 - [x] [TASK-018-diary-marks](docs/PLAN-honest-signals-TASK-018-diary-marks.md)

### Phase G: decisions and semantics
 - [x] [TASK-019-dream-reach-decision](docs/PLAN-honest-signals-TASK-019-dream-reach-decision.md)
 - [ ] [TASK-020-read-bump-dirt](docs/PLAN-honest-signals-TASK-020-read-bump-dirt.md)
 - [ ] [TASK-021-agents-md-drift](docs/PLAN-honest-signals-TASK-021-agents-md-drift.md)
 - [ ] [TASK-022-refactor-phase-g](docs/PLAN-honest-signals-TASK-022-refactor-phase-g.md)

### Final
 - [ ] [TASK-023-gate-sweep](docs/PLAN-honest-signals-TASK-023-gate-sweep.md)

## Task dependencies

- TASK-002 depends on TASK-001 (same config path; the timeout knob rides the
  sentinel's resolved llm group).
- TASK-003 depends on TASK-001 + TASK-002 (it measures the fixed pass).
- TASK-005 before TASK-006 (user: fix attribution, then raise the window).
- TASK-005 before TASK-020 (subject-based credit must be in place before bump
  commits can ride the lane without polluting churn).
- TASK-010 and TASK-011 before TASK-012 (predicates exist, then the service
  channel carries them).
- TASK-015 before TASK-016 (the split note documents the new derivation, not
  the old manual copy).
- TASK-020 and TASK-021 before TASK-022; TASK-022 before TASK-023.
- Phases B+C, D, E are independent of each other and of Phase A.

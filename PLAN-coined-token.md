# PLAN-coined-token: coined-token recall investigation

Objective: pin, by measurement, why a machine-coined alphanumeric token
(28-char stamps like `membench<stamp>w1`) placed in a note's title, body,
and filename never surfaces through `hybridSearch` while a rare coined
word does; then independently evaluate two candidate fixes — (a) wake-gate
softening (prefer-gated or token-shaped bypass) and (b) admitting
high-entropy alphanumerics into `wake_keywords` — each measured against
the existing tuning floors (DENSE_SEARCH_RADIUS 0.78, SPARSE_SEARCH_RADIUS
4.75, FUSED_SCORE_FLOOR 1/62) with NO retune in this plan. Any retune is
an explicitly deferred follow-up with its own dispatch-parity baseline
replay.

## Verification guidelines

Repo gates per AGENTS.md Testing Instructions: `pnpm build`, `pnpm test`,
`pnpm lint`, `prek run --files <paths>` before each commit. Live-tier
runs use `RUN_LIVE=1` and must never touch the developer's live
`~/.dsh` state (scratch tmp home/dbPath, per the async-write-bench
pattern). Tuning constants are imported from
`packages/service/lib/search.js`, never restated in benches or eval
scripts (TASK-008 export rule). `docs/research/` prose is the evidence
home; findings land in `docs/research/coined-token-recall-findings.md`.

## Open questions

- [x] Q1 Scope: does this plan END with the winning fix landed in
  production code, or is it findings-only with the fix as a follow-up?
- [x] Q2 Measurement corpus depth: scratch-corpus battery only, or also
  a read-only production-collection replay for the gate-shape candidate?
- [x] Q3 Seam placement: prototype dispatch variants inside the live
  bench (production search.ts untouched until the verdict), or a shipped
  test seam in search.ts from the start?

## Questionnaire answers (2026-11-14)

- A1: **Land the winner if it clears current floors.** TASK-009 lands a
  candidate in production only when it surfaces the token at the
  unchanged 0.78 / 4.75 / 1/62 knobs on the measured corpora; otherwise
  that candidate stays findings-only. A shipped gate-SHAPE change still
  carries the settled rule: its production dispatch-parity knob re-sweep
  is a separate follow-up, never part of this plan.
- A2: **Full re-index A/B on the production corpus.** Both candidates are
  additionally measured against a faithful replay of the production
  corpus: the notes are copied (read-only source, relative paths
  preserved) into a scratch replay vault, indexed into a scratch
  milvus-lite dbPath (baseline extraction vs extraction+candidate (b),
  two collections), and the 17 labeled queries from
  `scripts/eval/queries-labels.mjs` are replayed read-only through a
  `scripts/eval` harness pointed at the replay server
  (`MEMLITE_JSON` seam). The LIVE production vault and the LIVE
  production collection are NEVER registered, written, or re-indexed.
- A3: **Duplicated dispatch in the live bench.** Production `search.ts`
  stays byte-identical until the verdict; the bench mirrors
  `dispatchRoutes` with its exported helpers (scripts/eval
  deliberate-copy precedent, d2b43d9).

## Task index

### Phase 1 — minimal live reproduction and stage pinning

- [ ] [TASK-001-scratch-repro-scaffold](docs/PLAN-coined-token-TASK-001-scratch-repro-scaffold.md)
- [ ] [TASK-002-instrument-dispatch-stages](docs/PLAN-coined-token-TASK-002-instrument-dispatch-stages.md)
- [ ] [TASK-003-pin-failure-stage](docs/PLAN-coined-token-TASK-003-pin-failure-stage.md)

### Phase 2 — candidate (a): wake-gate softening

- [ ] [TASK-004-prototype-gate-variants](docs/PLAN-coined-token-TASK-004-prototype-gate-variants.md)
- [ ] [TASK-005-measure-gate-variants](docs/PLAN-coined-token-TASK-005-measure-gate-variants.md)

### Phase 3 — candidate (b): high-entropy wake keywords

- [ ] [TASK-006-prototype-token-extraction](docs/PLAN-coined-token-TASK-006-prototype-token-extraction.md)
- [ ] [TASK-007-measure-token-extraction](docs/PLAN-coined-token-TASK-007-measure-token-extraction.md)

### Refactor

- [ ] [TASK-008-refactor-review](docs/PLAN-coined-token-TASK-008-refactor-review.md)

### Phase 4 — verdict and whole-repo verification

- [ ] [TASK-009-verdict-and-landing](docs/PLAN-coined-token-TASK-009-verdict-and-landing.md)
- [ ] [TASK-010-verification](docs/PLAN-coined-token-TASK-010-verification.md)

## Task dependencies

- TASK-001 → TASK-002 → TASK-003
- TASK-003 → TASK-004 → TASK-005 (candidate (a), independent of (b))
- TASK-003 → TASK-006 → TASK-007 (candidate (b), independent of (a))
- {TASK-005, TASK-007} → TASK-008 → TASK-009 → TASK-010

## Results

(filled by TASK-010)

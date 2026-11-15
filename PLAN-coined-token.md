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

- [x] [TASK-001-scratch-repro-scaffold](docs/PLAN-coined-token-TASK-001-scratch-repro-scaffold.md)
- [x] [TASK-002-instrument-dispatch-stages](docs/PLAN-coined-token-TASK-002-instrument-dispatch-stages.md)
- [x] [TASK-002b-scale-corpus-to-repro](docs/PLAN-coined-token-TASK-002b-scale-corpus-to-repro.md)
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

- TASK-001 → TASK-002 → TASK-002b → TASK-003
- TASK-003 → TASK-004 → TASK-005 (candidate (a), independent of (b))
- TASK-003 → TASK-006 → TASK-007 (candidate (b), independent of (a))
- {TASK-005, TASK-007} → TASK-008 → TASK-009 → TASK-010
- The production-parity replay corpus built by TASK-003 is the shared
  measurement venue for TASK-005 and TASK-007 (their production A/B
  Parts); it is torn down only at TASK-010.

## Inserted-task log

- TASK-002b COMPLETE (2026-11-14, live battery, one RUN_LIVE invocation per
  size): scaling the scratch corpus still does NOT reproduce the failure at
  either plan size. 150 distractors + 2 probes (152 state entries, 533
  collection rows) and 300 + 2 (302 entries, 1058 rows) both put the token on
  the production page at rank 1 on its dense leg alone (banded dense 0.843524
  and 0.854870 against the 0.78 radius), and the coined-word control surfaces
  identically. The corpus-scale half of the hypothesis DID land: the ungated
  sparse score grows with the corpus (1.01 two-note, 8.568 at 533 rows, 9.800
  at 1058) and clears the 4.75 floor, while the gated score sits at 0.191760
  at every size. So the wake gate floored the sparse leg for BOTH probes with
  term shape irrelevant, and what keeps the token alive is the dense route.
  The rewritten house-shape probe bodies measured dense 0.84 to 0.85 against a
  distractor field at 0.82 to 0.83, which kills the body-length dilution
  hypothesis at this scale. Consequence for Phase 2 and Phase 3: candidates
  (a) and (b) both act on a route that is already dead for the positive
  control too, so on this corpus neither can explain a token-only failure; the
  token-versus-word difference lives on the dense leg, or in a corpus shape the
  scratch corpus still lacks.
- TASK-002b (2026-11-14, from TASK-002 findings): the 2-note scratch
  corpus does NOT reproduce the failure (token surfaces via dense rank 1
  at 0.827; sparse dies for BOTH probes at 0.41 gated / 0.97-1.01
  ungated vs the 4.75 floor, because a tiny corpus gives a unique term
  no BM25 IDF mass). The token-vs-word divergence is corpus-scale
  dependent: the gate's filtered-subset BM25 rescore can only bite once
  the ungated leg would clear 4.75 on full-corpus IDF. The scratch vault
  must gain distractor scale before any stage can be pinned.
- TASK-002 also CORRECTED the brief's premise: the letter-led stamp
  already reaches stored wake_keywords via the file-slug path
  (core/triggers.ts fileNameWords), so the wake gate is not blind to the
  token. Candidate (b)'s scope narrows to tokens that appear only in
  body prose (not in title/filename).

## Results

(filled by TASK-010)

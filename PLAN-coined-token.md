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
- [x] [TASK-003-pin-failure-stage](docs/PLAN-coined-token-TASK-003-pin-failure-stage.md)

### Phase 2 — candidate (a): wake-gate softening

- [x] [TASK-004-prototype-gate-variants](docs/PLAN-coined-token-TASK-004-prototype-gate-variants.md)
- [x] [TASK-005-measure-gate-variants](docs/PLAN-coined-token-TASK-005-measure-gate-variants.md)

### Phase 3 — candidate (b): high-entropy wake keywords

- [x] [TASK-006-prototype-token-extraction](docs/PLAN-coined-token-TASK-006-prototype-token-extraction.md)
- [x] [TASK-007-measure-token-extraction](docs/PLAN-coined-token-TASK-007-measure-token-extraction.md)

### Refactor

- [x] [TASK-008-refactor-review](docs/PLAN-coined-token-TASK-008-refactor-review.md)

### Phase 4 — verdict and whole-repo verification

- [x] [TASK-009-verdict-and-landing](docs/PLAN-coined-token-TASK-009-verdict-and-landing.md)
- [x] [TASK-010-verification](docs/PLAN-coined-token-TASK-010-verification.md)

## Task dependencies

- TASK-001 → TASK-002 → TASK-002b → TASK-003
- TASK-003 → TASK-004 → TASK-005 (candidate (a), independent of (b))
- TASK-003 → TASK-006 → TASK-007 (candidate (b), independent of (a))
- {TASK-005, TASK-007} → TASK-008 → TASK-009 → TASK-010
- The production-parity replay corpus built by TASK-003 is the shared
  measurement venue for TASK-005 and TASK-007 (their production A/B
  Parts); it is torn down only at TASK-010.

## Inserted-task log

- TASK-009 COMPLETE (2026-11-15, no live tier: offline gates only,
  TASK-010 owns post-landing live verification): the A1 verdict executed.
  LANDED token-bypass in `packages/service/src/search.ts`:
  `SPARSE_WAKE_BYPASS_MIN_TOKEN_LENGTH` 16 + `isTokenShapedWakeQuery`
  (non-empty usable gate-token list, every token letter-led lowercase
  alphanumeric >= 16 carrying a digit), wired at the ONE gate merge point
  `sparseWakeGateExpr` (clause OMITTED for fully token-shaped queries,
  mixed queries keep the gate, dense route untouched, zero knob changes);
  module header gained the omission line; dated evidence note on the
  constant cites §8(a) + §4 and restates the dispatch-parity re-sweep
  rule. Copy convergence (the TASK-008 DEFER-TO-TASK-009 item): the
  shipped predicate is now imported by `scripts/eval/recall-eval.mjs`
  (lib/search.js seam, local `TOKEN_SHAPE_MIN_LENGTH`/`tokenShaped`
  deleted; `--gate-variant production` MEANS post-landing production,
  noted in the module docblock, USAGE, and README) and by the live bench
  (local copy deleted, mode names kept, dated header landing note:
  recorded `production`-mode tables describe pre-landing production).
  Live pins updated to the new shipped behavior for token-shaped
  production captures (scratch + replay instrumented clause pins, the
  TASK-007 scratch clause pins, and the §8(b) admission evidence moved
  onto explicit gated measurement searches via exported
  `buildFilterExpr`); word/prose pins untouched. Candidate (b) STAYS
  findings-only: core harvest + TriggerInput flag + indexer forwarding
  kept as the pinned default-OFF §8(b) fixture, doc comments state the
  measured null and the never-wire-without-re-measuring rule. Unit tests:
  search.spec.ts +11 (predicate 15/16/no-digit/digit-led/mixed/empty/
  canonical-lowercase bounds; gate-expr bypass omission, mixed retention,
  fail-open/disabled unchanged; dispatchRoutes sparse and exact-file
  legs omit the clause). Findings §8(a) carries the Landing / Not landed
  (b, prefer-gated, ungated-score with reasons) / Follow-ups (i-iii)
  block. Gates: build 264 artifacts tree clean (service + core lib
  carriers same-commit), offline 1133 passed 2 skipped, lint green,
  testscheck tsc clean on the live file + spec (deleted after), prek
  green.
- TASK-007 RESULT (2026-11-15, one RUN_LIVE invocation, 14 passed, in-file
  VITEST_EXIT=0, stamp 1794732460021): candidate (b) measured live, both
  corpora, tables and verdict in findings §8(b). THE DECISION PROBE:
  `rotation/nightly-rotation-handoff-log.md`, token in body prose only,
  neutral filename and title, plain-fs write, rode the seed lane. Seam
  taken: option (a), a default-OFF `harvestTokenKeywords` option on the
  service `VaultIndexerOptions` (inherited by `IndexerManagerOptions`),
  forwarded to `extractTriggers` only when true; `buildIndexer` never
  sets it (grep proof); option (b) alone was impossible (no existing
  option reached `extractTriggers`); twins driven from the test via a
  second `IndexerManager` on own milvus-lite children; two offline
  membership pins. Scratch: 162-entry byte twin re-indexed harvest ON
  (162 entries 555 rows parity); wake membership OFF 22 keys no token,
  ON 25 keys token in all 3 carrying chunks; gate clause present both,
  admission delta exactly +1 (the body note) on the token query, +0 word,
  +0 collision; admitted gated score 0.045422 vs floor 4.75, PRE-GATE
  ungated 4.214138 also under the floor (a ~500-char body chunk loses
  BM25 length normalization); bench 2x2 all four cells: sparse absent,
  surface YES only via the dense rank-1 draw, identical harvest OFF vs
  ON. Replay dual re-index (Questionnaire A2): BASELINE 184 entries 285
  rows harvest OFF vs TREATMENT byte twin harvest ON, parity pinned;
  wake stats mean 6.9333 to 6.9509, max 32/32, at-cap 0/0, vocabulary
  744 to 746, the +2 exactly TASK-006's named incidental tokens
  (lowercase canonicalization noted), removals 0; four eval cells
  (harvest OFF/ON x production/token-bypass) identical labeled
  aggregates (13/22, forb 6, 0.085, P@k 0.296, returned 71; moved
  queries 2 of 17, the same twin-instance swap noise in both pairs);
  body-token 2x2: Y@2 prod / Y@3 bypass, identical harvest OFF and ON,
  attribution: dense rank 2 (0.8515) carries it, production sparse
  survivors zero, bypass survivors 5 (4.88 to 7.29) none of them the
  body chunk. VERDICT for (b): alone cannot surface a body-only token at
  production dispatch (gated 0.045 vs 4.75, row never reaches fusion,
  pages identical); composed with token-bypass buys nothing over bypass
  alone (bypass never consults the gate, bypass cells byte-identical);
  costs nothing on natural traffic (aggregates identical, vocabulary +2
  of 744 both incidental, no capacity movement, zero collision cost).
  Treatment dirs torn down in-file, baseline venue survives for TASK-010.
  Gates: build 264 artifacts tree clean with `packages/service/lib/
  indexer.*` carriers same-commit, offline tests 1122 passed 2 skipped
  (indexer spec 40 to 42), lint green, testscheck type-clean (deleted
  after), prek green.
- TASK-006 COMPLETE (2026-11-15, prototype + offline replay, no live tier):
  candidate (b) prototyped in `packages/core/src/triggers.ts` as
  `harvestTokenCandidates` (maximal `[\p{L}\p{N}]` runs, lowercased,
  letter-led, 16..64 chars, carrying a digit; stricter-than-legality rules
  live in the harvest path only, `isUsableKeyword` untouched and still the
  ONE gate every candidate passes) plus the `TriggerInput` flag
  `harvestTokenKeywords` (default OFF; grep-verified no `packages/*/src`
  reference outside `triggers.ts`, shipped extraction byte-identical,
  pinned by an OFF byte-identity test; the shape's three deliberate copies
  await TASK-009's single-home decision). Order decision: harvested tokens
  append AFTER the Han runs, the death-first slot at the 96 capacity
  (pinned by a capacity-order test). Offline replay (read-only in-process
  pass over `/home/derek/.dsh/obsidian-mem`, indexer-identical enumeration,
  heuristic tier only; 181 discovered, 145 indexed, 36 archived, 273
  chunks): zero-wake 0/0, mean wake 6.9670 to 6.9744, max 32/32, chunks at
  the 96 cap 0/0, distinct wake vocabulary 729 to 731, 2 chunks gained a
  harvested token. HEADLINE for candidate (b)'s practical value: the real
  corpus barely contains the population. 51,534 alnum runs, 445
  occurrences (310 distinct) at 16+ chars, exactly TWO shaped:
  `test18590756event` (Drupal kernel-test table prefix) and
  `vNc486yldckda21h` (Storybook CSS-modules hash), both incidental
  machine-minted strings; 308 letter-led no-digit; zero 16..64 hex-like
  runs (the vault cites 7-char short SHAs, under the floor). Candidate (b)
  costs nothing and buys nothing on this vault's natural traffic; only the
  synthetic body-only-token probe (TASK-007's venue) can show an effect.
  All numbers in findings §8(b). Gates: build 264 artifacts tree clean
  with core lib carriers same-commit, offline tests green (triggers spec
  39), lint green, prek green.
- TASK-005 RESULT (2026-11-15, one RUN_LIVE invocation, 12 passed, in-file
  VITEST_EXIT=0, stamp 1794730202835): candidate (a) measured at unchanged
  knobs; both tables and the per-variant verdicts land in
  `docs/research/coined-token-recall-findings.md` §8(a). The eval harness grew
  `--gate-variant production|prefer-gated|token-bypass|prefer-gated-ungated-score`
  and repeatable SYNTHETIC `--probe id::query::expected-rel` rows (outside the
  labeled aggregates, never in the committed label file; default runs stay
  byte-identical); the ungated legs carry NO expr key at all (the TASK-002b
  hazard honored in the eval's own dispatch copy; its tokenShaped is a local
  deliberate copy of the bench predicate). The bench grew the Part 1 scratch
  battery (nine planted notes on the seed lane: 2 token carriers, 2 word
  carriers, 4 collision notes, 1 wake-vocabulary control; committed label lists;
  wake-shape contracts pinned from stored wake_keywords; carrier probe terms
  must ride FILENAMES because wake extraction feeds filename slugs and H2+
  headers only, never the H1 line, measured the hard way by the first run).
  Measured (scratch 551 rows; replay 183 entries 281 rows, this stamp's replay
  draw placed the token production-fused rank 2 AT the 0.016129 floor, so the
  venue drew a SURFACE this time, section 1's stochastic-process note): replay
  A/B same-session, production 13/22 forb 6 P@k 0.296 returned 71;
  prefer-gated 13/22 forb 6 P@k 0.236 returned 89, 11 moved queries;
  token-bypass byte-identical on the labeled set (COVERAGE 0 of 17 labeled
  queries fire the predicate, 0 moved queries; token probe lifted fused rank
  2 to 1, 0.016129 to 0.032258); prefer-gated-ungated-score 13/22 forb 6 P@k
  0.217 returned 92, 13 moved queries, the only variant losing a relevant row
  (21 to 20: dream-plan-runs-actually and machinae-combat-systems each lose a
  duplicate relevant row, lywa forbidden set rotates at net zero). Scratch
  battery: prefer-gated zero-delta for wake-keyed terms (2/3 planted, collision
  forbidden 1 unchanged from production); the score-provenance and bypass
  shapes lift planted recall 2/3 to 3/3 for token AND word (term-agnostic,
  score-scale target confirmed); collision forbidden 1 to 2 under merged legs.
  Verdicts in the findings doc: prefer-gated no win measurable; token-bypass
  zero effect on natural-language traffic, its whole effect on token-shaped
  queries; ungated-score strongest rescue, real labeled cost. The findings doc's
  §1 note and §4 verdict were amended first per the parent adjudication: the
  TASK-003 rank-16 line is one draw of a stochastic process (dense ranks 16, 5,
  8, 2, 4, 5, 2 across seven stamps), the mechanism is the PAIR gated-leg
  inertness plus the 1/62 silent dense-rank-2 cutoff. Standing rule restated in
  §8(a): any shipped gate-shape change still owes its own production
  dispatch-parity knob re-sweep (deferred follow-up; no knob touched). Gates:
  live single-file RUN_LIVE 12 passed VITEST_EXIT=0 in-file; pnpm build tree
  clean; offline tier green; pnpm lint green; live file type-clean through the
  throwaway tsconfig.testscheck recipe (deleted after); prek green.
  Part C fidelity re-measured this session: missed-label sets now DIFFER
  (baseline 7 vs replay 9 missed), two further queries drifted from the aging
  2026-11-13 committed baseline; same-session A/B unaffected; a label refresh
  is parent work.
- TASK-004 COMPLETE (2026-11-15, live bench, one RUN_LIVE invocation, 9
  passed): the gate-softening variants run as a duplicated dispatch inside
  `packages/service/tests/integration/coined-token-recall.live.test.ts`
  (production `search.ts` byte-identical per Questionnaire A3). Modes:
  `production`, `prefer-gated`, `prefer-gated-ungated-score` (added on parent
  adjudication mid-task: the gated-first merged order floored on the UNGATED
  score), `token-bypass`. One dense capture per query is shared by all four
  (never re-dispatched; pinned identical), fusion runs through `fuseRrfMirror`,
  a deliberate measurement mirror of the module-private `fuseRrf` pinned row for
  row against `hybridSearch`'s own production page in production mode, and
  token-bypass rides the bench-local `tokenShaped` predicate (letter-led
  alphanumeric >= 16 characters carrying a digit; its landing home is TASK-009's
  decision). Measured on the scratch venue (152 entries, 533 rows): the
  spec'd `prefer-gated` merge is a ZERO DELTA for the wake-keyed probes, both
  sparse legs answering with the same 4 chunks, so nothing appends and every
  shared row keeps its gated -score 0.19 (fused 0.016393 dense-only, page 2
  rows) while the prose control does exercise the merge (12 gated plus 1
  ungated-only = 13 candidates, page unchanged); `prefer-gated-ungated-score`
  and `token-bypass` each feed 4 sparse rows at -score 8.540029 / 6.676158 /
  5.753356 / 4.865455 (the same four values to six decimals in every
  invocation: a unique term's BM25 score is term-shape agnostic) and lift the
  token to fused 0.032522 at rank 1 on a 4-row page. The
  dumps also pin the mechanism: with the sparse leg floored, FUSED_SCORE_FLOOR
  leaves only dense ranks 1 and 2 standing (rank 3 = 1/63 = 0.015873 <
  0.016129), so the fused floor behaves as a dense-rank-2 cutoff. That
  sharpens TASK-003's "ONE stage: the dense dispatch window" sentence: five
  further replay-venue invocations with fresh tokens put the token's
  corpus-wide dense rank at 5, 8, 2, 4 and 5 of 278 (surfaced NO, NO, YES, NO,
  NO), while the gated sparse number repeated to six decimals (0.191370) and
  the pre-gate one moved only with the token's own text (8.263155, 8.284202),
  so the page-level absence is run-knife-edge and the sparse finding is the
  stable half. TASK-005 measures the replay venue through the same `runGateVariants`
  entry point, and TASK-007's corpus is where a plain `prefer-gated` merge can
  still append rows (a BODY-ONLY term the gate never admits).
- TASK-003 COMPLETE (2026-11-15, live battery plus recall-eval, one RUN_LIVE
  invocation): REPRODUCED at production parity, and the stage is pinned. The
  replay venue (byte copy of the live vault: find-count 193 at snapshot, 180
  eligible notes copied, 2 probes planted, 182 state entries, 278 rows) is the
  first venue where the shipped stack demonstrably drops the TASK-009-style
  token note: production page ABSENT, while the word control (fresh
  `quibblesnort`; scratch `zomblethorn` is verifiably present in one live note
  so the replay word differs) surfaces at fused rank 1. The one stage: the
  dense route's 12-row dispatch window. The token's dense score 0.840491 clears
  the 0.78 radius but ranks 16 of 278, so it never enters fusion (one stage
  earlier than the anticipated "dense rank >= 3 floored by 1/62" alternative);
  the 15 outranking chunks are ordinary vault prose, and on the synthetic
  scratch corpus (field at 0.82 to 0.83) that competition does not exist,
  which is why TASK-002b could not reproduce. The sparse-route inertness held
  at parity too (gated 0.191370 / 0.192432 vs pre-gate 8.263155 / 8.276816
  against the 4.75 floor), so candidate (a) stands independent of the
  dense-placement finding. Part C fidelity vs the committed 2026-11-13 winner:
  15 of 17 queries identical missed-label sets, the 2 DIFFs are stale label
  paths (the notes were renamed `dsh-plugin-obsidian-mem-*` to `obsidian-mem-*`
  after the baseline and the replay returns them at rank 1), so the venue is
  certified as the A2 measurement venue; aggregates 13/22 labelHits, forbidden
  6, P@k 0.296 on 278 rows vs 15/22, 7, 0.375 on 213 rows, the delta being the
  2 renames plus corpus growth. Venue survives at
  /tmp/plan-coined-token/replay-vault-1794726428525 (+db, +home, +eval json)
  for TASK-005/007; removal is TASK-010's. Full tables and the verdict
  sentence: docs/research/coined-token-recall-findings.md.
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

### TASK-009 verdict and landing (2026-11-15, parent-adjudicated landing decisions)

A1 answered "land the winner if it clears current floors"; §8(a) says token-bypass clears them (0/17 labeled coverage, byte-identical natural-language pages, token knife-edge rescued on both routes). Executed decisions:

- **A, landed:** candidate (a) token-bypass in `packages/service/src/search.ts`. Shipped shape exactly as measured: while the gate is enabled, `sparseWakeGateExpr` omits the clause for a query whose usable gate tokens are non-empty and every one token-shaped; mixed queries keep the gate; dense route untouched; NO tuning knob changed (radii/floors/topK/oversample byte-identical). Single landing home: exported `isTokenShapedWakeQuery` + `SPARSE_WAKE_BYPASS_MIN_TOKEN_LENGTH` (16) with a dated evidence note citing §8(a)/§4 and the standing rule that any future gate-SHAPE or knob change owes its own production dispatch-parity re-sweep. Wired at the ONE merge point so `dispatchRoutes` gets it by construction; the `enabled` parameter test-driving pattern kept.
- **A, copy convergence (the DEFER-TO-TASK-009 item):** `scripts/eval/recall-eval.mjs` imports the predicate from `packages/service/lib/search.js` (local copy deleted; `--gate-variant production` now MEANS post-landing production, per the "the eval harness replays the production page" rule; README row + module docblock + USAGE updated). The live bench imports it from `../../src/search.ts` (local `tokenShaped` deleted; bench mode names kept). The core harvest keeps its own index-side copy by design (core imports nothing from service); its docblock records the resolution.
- **B, held:** candidate (b) STAYS findings-only; core `harvestTokenCandidates` + `TriggerInput.harvestTokenKeywords` + the indexer forwarding remain as the pinned default-OFF §8(b) measurement fixture (grep proof unchanged: no shipped config path sets it), doc comments state the measured null and the never-wire-without-re-measuring rule.
- **C, bench honesty:** dated header landing note added (post-landing `production` mode captures the new shipped shape; TASK-004/005-era tables describe pre-landing production; `token-bypass` mode stays as the prototype mirror). Historical tables not rewritten. Live pins that asserted the old production behavior for token-shaped queries updated to the new shipped behavior (scratch + replay instrumented clause pins; TASK-007 scratch clause pins; the §8(b) admission evidence re-based on explicit gated measurement searches); word/prose pins untouched in behavior.
- **D, tests:** search.spec.ts predicate bounds (15/16, digitless, digit-led, mixed list, empty list, canonical-lowercase) + gate-expr shapes (prose/word keep; single token-shaped query drops the clause; mixed keeps; fail-open and disabled shapes unchanged; dispatchRoutes sparse + exact-file legs omit the clause). Core triggers.spec.ts untouched.
- **E, prose:** findings §8(a) gained the dated Landing line ("this commit"; the sha lands via TASK-010), the Not-landed list (b; prefer-gated; prefer-gated-ungated-score, each with its one-line reason), and follow-ups (i) the dispatch-parity re-sweep prerequisite, (ii) the stale renamed label paths + aging 2026-11-13 Part C baseline, (iii) the README knob-default prose freshness debt.

### TASK-008 refactor adjudications (2026-11-15)

Review target: the files touched by the seven commits 08bb707..dae595c (the live bench, core triggers.ts, service indexer.ts, the two specs, scripts/eval recall-eval.mjs + README, the findings doc). All eight smell classes adjudicated below. One behavior-neutral cleanup committed, live bench file only (no src edited, no lib carriers move); the throwaway tsconfig.testscheck tsc on the live file, `pnpm build` tree clean, offline `pnpm test` 1122 passed 2 skipped, `pnpm lint` green, prek green. No live run: the offline tier plus the type-check cover a behavior-neutral refactor.

- **Multiple Sources of Truth: RESOLVED.** Restatement hunt over the four code files answers zero shipped-knob restatements (0.78 / 4.75 / 1/62 / 60 / 6 / 2 are import-only; the README prose tables carry the current shipped values). In-file the eval-knob CLI wiring now assembles at ONE site (`spawnRecallEvalCell`), and the settle-poll pace and eval-spawn budgets each gained one named constant. Reviewed-and-recorded, not a smell: core `ALNUM_RUN` shares the `[\p{L}\p{N}]` class with the `INLINE_PATH`/`EMPHASIS_SPAN` boundary guards and the `wordPresent` split, but those are boundary lookarounds and a splitter, not the run tokenizer (different roles, the docblock records the shared logic, and the harvest's fate is TASK-009's anyway).
- **Duplicate Code: RESOLVED in-file; measurement mirrors WAIVED per precedent; token shape DEFERRED to TASK-009.** The three near-identical recall-eval spawn blocks (Part C fidelity, TASK-005 four-variant loop, TASK-007 2x2 loop) converge on `spawnRecallEvalCell` (same flags in the same order, env seam, stdout/stderr echo, exit-status pin; per-site labels preserved). WAIVED per the d2b43d9 deliberate-keeps precedent: the bench's `fuseRrfMirror`/`flooredPageMirror`/`sparseFloorSurvivors` copies of production fusion/floor code, the bench's duplicated dispatch (Questionnaire A3), and scripts/eval's independent dispatch copies; they are byte-diffable measurement mirrors. DEFER-TO-TASK-009 (record, do not converge): the three token-shape predicate copies (core harvest path, bench `tokenShaped`, eval `tokenShaped`); TASK-009 picks the single landing home and decides the fate of the (b) experimental code (harvest + TriggerInput flag + indexer option forwarding + tests), likely REVERT since (b) measured null, and the shape's survivor placement is part of that landing. WAIVED as venue-parallel scripts: the two twin-reindex launcher blocks and the two settle loops are self-contained evidence chains whose pins, log labels, and teardown assignments are venue-specific; converging them would thread venue state through returns to dedupe ~20 lines.
- **Bloaters: WAIVED (in-file organization judged honest; extraction weighed and declined).** The bench grew to ~4000 lines because one live harness state machine serves two venues; the organization is honest: section banners per TASK, module-level shared helpers (instrumentRun/instrumentProbe/runGateVariants/copyNotesTree/wakeStatsOf/fidelity helpers, now spawnRecallEvalCell), one describe per venue, and a header that IS the reproduction protocol. The large it() bodies are sequential measurement scripts whose printed tables are the artifacts; splitting them scatters the evidence chain, and a shared helper FILE was declined for single-file provenance (venue closure state: service, launcher handles, settle arithmetic). The spawn-shape convergence above removes the file's largest literal duplication instead.
- **Data Clumps: WAIVED (no clump travel; naming already carries the pairing).** The venue triples (vault/db/home dirs) are constructed once per venue (mkdtemp lets in the scratch beforeAll; REPLAY_*/REPLAY_TREAT_* module constants in the replay venue), consumed at the service constructor and the teardown loop, and never travel as arguments through multiple functions; seed helpers take the single directory they touch. `(embedder, client, address)`: benchEmbedder is a module constant, address is read once per pass and immediately yields the client, and every helper takes a named-field options object (parameter-object pattern), not positional companions. A record wrapper would be a slim wrapper class against the style rule.
- **Shotgun Edits: WAIVED (each commit is one logical change).** Reviewing `git log --name-only -7`: every multi-file touch is one coherent unit plus its required companions (src + its lib carriers + the tier's spec + findings/plan prose, the lib-is-tracked convention). The bench file recurring across five commits is task-by-task bench growth, i.e. iteration, not one change smeared sideways.
- **Feature Envy: WAIVED.** No production method leans on a foreign class: the core harvest manipulates its own section text, and the indexer seam is the three named forwarding lines it was measured for. The bench's `withExpr`/`unbandedDense`/`corpusWide` "envy" production `SearchRouteDispatch` records by design: the bench must not add methods to shipped types, so test-tier adapters are the correct home (same deliberate-copy domain).
- **Magic Numbers: RESOLVED.** Every repeated literal the seven diffs introduced in the bench is now named: `EVAL_SPAWN_MAX_BUFFER_BYTES` + `EVAL_SPAWN_TIMEOUT_MS` (the 3x spawn options), `SETTLE_POLL_INTERVAL_MS` (4x settle pace), `EVAL_A_B_IT_BUDGET_MS` (the two four-spawn it() budgets), `REPLAY_MIN_NOTES_FLOOR` (the two venue sanity floors). Already named at introduction: `TOKEN_SHAPE_MIN_LENGTH` (bench, eval), `TOKEN_KEYWORD_MIN_LENGTH`/`TOKEN_KEYWORD_MAX_LENGTH`/`HAS_DIGIT` (core), `DISTRACTOR_COUNT`/`DISTRACTOR_SEED`, `REPLAY_ROUTE_WIDTH_CAP`, the budget constants. WAIVED singletons: per-test vitest budgets that appear once and take their context from the test title and call shape (house precedent: async-write-bench's inline `}, 60_000)`; this file already composes `READY_WAIT_MS + SETTLE_BUDGET_MS` where composition is the point); synthetic-corpus content literals (isoDay month/day spreads, the generator's prime stride) are data, not behavior knobs; the spec-tier 15/16/64/65 bounds are the pinned values themselves.
- **Overengineering: WAIVED (helpers earn their keep).** Call-site counts answer >= 2 for every bench helper checked (setDelta 6, formatOptionalScore 13, batteryTokenRels/batteryWordRels 4, withExpr 3, positiveIntFromEnv/unbandedDense/corpusWide/h1TitleOf/dataShape 2); no classes and no single-line indirections exist in the touched files. The eval harness's `sparseLeg` helper is itself TASK-005's dedupe of its two prior inline search blocks. The core harvest plus the (b) seam are measured experimental code pending TASK-009's ship-or-revert, not speculative scaffolding.

### TASK-010 verification (2026-11-15, post-landing; live stamp 1794735113915)

The plan's final gate pass. Every number below is MEASURED in this task; the
live numbers are POST-LANDING (commit `3eec052`) and are quoted as their own
labeled lines, never diff-compared against the TASK-004/005/007-era recorded
tables, which the bench header names as pre-landing production.

Offline gates (all fresh in this task, tree clean throughout):

- `pnpm build` BUILD_EXIT=0: `wrote dsh/client.js (59263 bytes)`,
  `verify-emit: 264 tsc artifacts intact across 6 packages; 3 prompt carriers
  byte-exact`; `git status --porcelain` after the build: 0 lines (tree clean).
- `pnpm test` TEST_EXIT=0: `Test Files  54 passed | 1 skipped (55)`,
  `Tests  1133 passed | 2 skipped (1135)` (the live file stays uncollected
  offline).
- `pnpm test:coverage` COV_EXIT=0 (thresholds met), `All files` totals against
  the vitest.config.ts floors (lines 85 / functions 85 / branches 78 /
  statements 85): Stmts 94.72, Branch 88.27, Funcs 93.03, Lines 94.92.
- `pnpm lint` LINT_EXIT=0 (`eslint .`, silent).
- AGENTS.md import-specifier grep `grep -rn "from '\.\{1,2\}/[^']*\.tsx\?'"
  packages/*/src`: printed nothing (exit 1, no match).
- `prek run --files` PREK_EXIT=0 over the 23 non-lib paths `git log --name-only
  82f7065..HEAD` shows the plan touched (10 TASK docs, the findings doc, the
  committed replay artifact, PLAN-coined-token.md, core `src/triggers.ts` +
  `tests/triggers.spec.ts`, service `src/indexer.ts` + `src/search.ts` +
  `tests/indexer.spec.ts` + `tests/search.spec.ts` + the live bench,
  `scripts/eval/recall-eval.mjs` + `scripts/eval/README.md`): trailing
  whitespace Passed, end-of-file-fixer Passed, added-large-files Passed,
  jactionlint Skipped (no workflow files staged). The 12 `packages/*/lib`
  carriers (core `triggers.*`, service `indexer.*`, service `search.*`) were
  committed with their src in the task commits, per the lib-is-tracked rule.

Live verification — ONE invocation, no failure, no pin fix needed:
`RUN_LIVE=1 pnpm exec vitest run
packages/service/tests/integration/coined-token-recall.live.test.ts` →
`Test Files  1 passed (1)`, `Tests  14 passed (14)` (8 scratch + 6 replay),
Duration 147.75s; `VITEST_EXIT=0` captured in the run log file
(`/tmp/live_task010_run1.log`), not from a job-stream claim. Venues this
stamp: scratch 150 distractors + 2 probes + 9 battery notes + 1 body-only note
= 162 entries 555 rows; replay 181 copied + 3 planted = 184 entries 287 rows.

Post-landing watch-list verdicts:

- (a) PASS, instrumented SUMMARY token rows are now the bypassed answer.
  Scratch token: `sparse gated raw -6.918981 at rank 1 vs pre-gate raw
  -6.918981` (identical: the production sparse leg IS the ungated answer, at
  the ungated scale, floor 4.75 PASS; pre-landing this row sat near 0.19 and
  FLOORED) with its production capture expr printed
  `gated sparse expr (verbatim)  <none>` while the word capture kept
  `ARRAY_CONTAINS_ANY(wake_keywords, ["zomblethorn"])`. Replay token: `-7.304930`
  gated == `-7.304930` pre-gate, PASS ≥ 4.75, while the replay word stayed
  gated (`-0.192432` FLOORED vs pre-gate `-8.341566`). Scale note: this stamp
  measured 6.92 (scratch) / 7.30 (replay), the same ungated scale as the
  recorded 8.2-to-9.8 family (BM25 magnitude moves with corpus and token text).
  Production page equals the token-bypass page in both venues: scratch
  `token production 1 11 4 gated 1 1 0.032266 4 YES` == `token token-bypass 1
  11 4 gated 1 1 0.032266 4 YES`; replay `token production 1 7 5 gated 1 1
  0.032522 2 YES` == the `token-bypass` row; word and prose rows are identical
  across production and token-bypass too (the bypass is shape-scoped).
- (b) PASS, TASK-007 scratch 2x2 pairs now IDENTICAL (both bypass). Body-token
  query rows: `OFF production - 5 0.015385 4 NO` == `OFF token-bypass - 5
  0.015385 4 NO` and `ON production - 5 0.015385 4 NO` == `ON token-bypass - 5
  0.015385 4 NO`. The replay eval 2x2 agrees: all four cells (harvest
  off/on × production/token-bypass) read `13/22 6 0.085 0.282 71` with
  `token-probe Y@1` in every cell (harvest-off-production included),
  body-token-probe `N` in every cell, and moved labeled queries `production
  pair 3, token-bypass pair 3` (the same three queries, twin-instance swap
  noise).
- (c) PASS, TASK-005 replay A/B production row rides the bypass for the token
  and leaves labeled traffic untouched. Token probe in the production row:
  `probe token-probe: surfaced YES fused-page-rank=1`, its page rows flagged
  `both` routes, and the production-row artifact records
  `routeCandidates.sparse` = 5 rows at the ungated scale (top `-7.304930`).
  Dispatch-shape grep over that artifact's own query texts through the shipped
  merge point: `sparseWakeGateExpr(base, <token probe>, true)` carries NO
  `ARRAY_CONTAINS_ANY(wake_keywords` clause, `sparseWakeGateExpr(base,
  <labeled query>, true)` carries it, and the shipped predicate fires on 0 of
  the 17 labeled query texts (matching the token-bypass artifact echo
  `tokenBypassCoverage {"queries":17,"firing":0,"firingQueryIds":[]}`).
  Labeled aggregates sit at the session baseline: production row
  `queries=17 returned=71 relevant=20 acceptable=24 forbidden=6
  precision@k=0.282 forbidden-rate=0.085 recall-of-labeled=13/22`, equal to
  this session's Part C row (the pin asserting it passed), and same-session
  production-vs-token-bypass artifacts are identical on 17/17 labeled
  sparse-candidate lists and 17/17 returned pages; `moved queries vs
  production: token-bypass = 0` (prefer-gated 11, prefer-gated-ungated-score
  13, both dispatch shapes unchanged from TASK-005's rulings).
- (d) PASS, the TASK-009 explicit gated measurement searches ran live for the
  first time (`searchWith` over `buildFilterExpr({wakeKeywords:
  sparseWakeFilterTokens(sparseQueryTokens(RUN_TOKEN))})`):
  `OFF gated rank - (no membership) vs ON gated rank 8 raw -0.045422 (client
  floor -score >= 4.75)` — the harvest-OFF gated search EXCLUDES the body-only
  note (rank null, pinned), the harvest-ON gated search ADMITS it (rank 8,
  pinned non-null, then floored against 4.75). Membership and admission agree:
  `OFF array 22 keys` without the token vs `ON array 25 keys` carrying it in
  all 3 chunks, admission deltas `token-query +1
  [rotation/nightly-rotation-handoff-log.md]`, `word-query +0`,
  `collision-query +0`.
- (e) PASS, Part C fidelity printed against the committed 2026-11-13 baseline:
  `missed-label sets DIFFER (baseline total missed 7, replay total missed 9)`,
  the two DIFF rows still the stale renamed label paths
  (`lib-tracked-build-contract`, `typecheck-test-trees`), corpus rows `replay
  287 vs baseline 213`. No token-shaped labeled query fired: the coverage echo
  is `0 of 17 [none]` and a read-only pass over the 17
  `scripts/eval/queries-labels.mjs` query texts finds 0 token-shaped queries
  (all natural language). Aging baseline: findings §8(a) follow-up (ii).
- (f) PASS, recorded tables are not diff-compared and post-landing numbers are
  their own labeled lines. The bench's dated landing note states the recorded
  production-mode tables describe pre-landing production; a grep of the bench
  finds no pin comparing this run to any recorded literal (`0.032522`,
  `8.540029`, `0.296`, `4.214138`, `0.045422`, `0.191370` appear nowhere in
  the code), and the only cross-run comparison the harness makes is Part C's
  labeled-query fidelity print against the committed 2026-11-13 artifact. The
  numbers in this block carry this run's stamp 1794735113915.

Scratch cleanup (plan-owned artifacts only), verified:

- Removed `/tmp/plan-coined-token/` (67 entries: 11 replay-db venue stamps,
  the replay vault/home/treatment dirs, and every replay-eval artifact),
  `/tmp/mem-cbtok-db-4odPFM`, `-home-Ca9H8r`, `-vault-ekCg7x`,
  `-treat-db-6WEDkr`, `-treat-db-oIxhAf`, `-treat-db-XMlmRb`,
  `/tmp/task006-replay/`, `/tmp/cbtok-task004/`. After the removal
  `ls -d` on all four targets: `No such file or directory` (each).
- Nothing outside /tmp was touched:
  `git -C /home/derek/src/machinae-game status --porcelain` shows 11 lines
  both before and after, exactly the pre-existing
  ` D dsh-bench/async-write-bench-*` deletions, unchanged. The live vault is
  not a git-tracked workspace of this plan; the only post-session-start
  writes under `/home/derek/.dsh/obsidian-mem` are other host sessions'
  `obsidian-mem: memory_write` commits (5e147be 01:28:01, 00473cb 01:27:20),
  and the bench never registers that vault or its dbPath (scratch tmp homes
  and tmp dbPaths throughout).
- The committed replay eval artifact
  `docs/research/eval-coined-token-replay-split-d078-s475-k60-m016129-wakegate.json`
  stays as evidence (80083 bytes).
- Loose plan-era run logs outside the named cleanup scope were left in place:
  `/tmp/cbtok-150.log`, `/tmp/cbtok-300.log`, `/tmp/cbtok-smoke-3.log`,
  `/tmp/cbtok-task002.log`, `/tmp/cbtok-task002-final.log`,
  `/tmp/cbtok-task002-run2.log`.

Pre-existing issues recorded (none caused by the landing, none fixed here):

- Positive-control drift: this stamp the scratch WORD control surfaced NO at
  production dispatch (`word outcome: production page 2 rows | surfaced NO`,
  dense rank 3, fused 0.015873 under the 0.016129 floor). That is the §4
  dense-rank-2 cutoff landing on the control for one draw; no pin covers the
  control's surface and TASK-002b-era draws surfaced it.
- Teardown noise unchanged from pre-landing: 2 ×
  `[coined-token-harvest] milvus-lite child ... exited unexpectedly
  (code=null signal=SIGKILL); index offline until respawn (attempt 1)`, the
  same count in the pre-landing TASK-007 run log.
- Bench print-label staleness (cosmetic, from `3eec052`): the per-mode header
  derives `| wake clause kept` from the bench mode's own gate decision, so the
  `mode production` line for a token-shaped query reads "kept" while its
  observed leg line reads `expr=<none>` (the shipped dispatch already dropped
  the clause). The expr text and every pin are correct; only the header word
  lags.
- Part C baseline aging (recorded as findings §8(a) follow-up (ii)): missed
  label sets differ 7 vs 9 with the 2 stale renamed label paths; a label
  refresh is parent work.

Plan summary: token-bypass shipped at `3eec052` with 0/17 labeled-traffic
change (this run: 17/17 labeled pages identical same-session, 0 moved queries);
candidate (b) measured null, kept as the pinned default-OFF §8(b) fixture;
findings doc = docs/research/coined-token-recall-findings.md.

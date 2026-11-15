# Coined-token recall: production-parity replay findings (PLAN-coined-token TASK-003)

Question under investigation (Branch A of PLAN-coined-token): a machine-coined
high-entropy token note (TASK-009 bench style, `cbtok` + base36(ms) + hex(ms) +
reversed base36(ms)) never surfaced from search on the production vault, while a
rare coined English word behaved normally. Which shipped stage kills the token?

Everything here is measured, not reasoned: one `RUN_LIVE=1 pnpm exec vitest run
packages/service/tests/integration/coined-token-recall.live.test.ts` invocation,
8 passed, at RUN stamp 1794726428525 (2026-11-15T07:07Z, 2026-11-14 23:07 PST).
Knobs are never restated in the test: dense radius/range/ef, the 4.75 sparse
floor, the 1/62 fused floor, topK 6, oversample 2, and the wake-gate switch are
imported from `packages/service/src/search.ts`.

Venues:

- Scratch venue (TASK-001/002/002b, commits a41a7fb, b85459e, ab0976a): mkdtemp
  vault, 150 seeded synthetic distractor notes + 2 probe notes, tmp home and db,
  `git.enabled: false`.
- Replay venue (this task): a byte copy of the live vault
  `/home/derek/.dsh/obsidian-mem` (READ-ONLY source, never touched) into
  `/tmp/plan-coined-token/replay-vault-1794726428525`, with the two probe notes
  planted before the service starts. The production milvus-lite on port 42201 is
  never attached; the replay service spawns its own lite instance on the copy's
  own dbPath.

## 1. Reproduction history, negative results included

| Date | Venue | Corpus | Token dense banded | Token sparse gated vs pre-gate | Token production page | Word control | Reproduced |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-14 (b85459e) | scratch, 2 notes | 2 rows | 0.826933 rank 1, PASS | 0.410974 vs 1.012731, both FLOORED at 4.75 | SURFACED rank 1 (fused 0.016393) | surfaced, same path | NO |
| 2026-11-14 (ab0976a) | scratch, 150 distractors + 2 | 152 entries, 533 rows | 0.843524 rank 1, PASS | 0.191760 vs 8.567857 | SURFACED rank 1 | surfaced (0.854481) | NO |
| 2026-11-14 (ab0976a) | scratch, 300 distractors + 2 | 302 entries, 1058 rows | 0.854870 rank 1, PASS | 0.191760 vs 9.800315 | SURFACED rank 1 | surfaced (0.854481) | NO |
| 2026-11-14 (this run) | scratch rerun, 150 + 2 | 152 entries, 533 rows | 0.843496 rank 1, PASS | 0.191272 vs 8.540029 | SURFACED rank 1 | surfaced (0.859192) | NO |
| 2026-11-15 (this run) | REPLAY of the live vault | 182 entries, 278 rows | ABSENT from the 12-row window; unbanded 0.840491 at rank 16 | 0.191370 vs 8.263155 | ABSENT, 2 rows, not surfaced | SURVIVED, dense rank 1 (0.860324), page rank 1 | YES |

Two dead hypotheses are recorded here as history. Body-length dilution died with
the house-shape rewrite (ab0976a: probe bodies measured dense 0.84 to 0.85
against a distractor field at 0.82 to 0.83). The wake gate being blind to
title/filename tokens died with the file-slug wake_keywords path (985be25 and
the stored `wake_keywords` dumps: the gate is not blind; see section 6).

NOTE on the replay row (amended by TASK-005 per the TASK-004 evidence): the
rank 16 in the last row is ONE DRAW of a stochastic process, not the site of a
deterministic cut. Six RUN_LIVE invocations on the same recipe (the row above
plus five TASK-004 re-runs, each a fresh stamped token, copy, and re-index of
the live vault) put the token's corpus-wide dense rank at 16, 5, 8, 2, 4, and 5
of 278; it surfaced on the production page ONLY in the rank-2 draw (surfaced
NO, NO, YES, NO, NO across the five TASK-004 stamps, NO in the TASK-003
stamp). Meanwhile the gated sparse number repeated to six decimals across
every invocation (0.191370) and the pre-gate number moved only with the
token's own text (8.263155, 8.284202). The stable half is the sparse-route
finding of section 5; the page-level absence is per-run HNSW-graph and corpus
drift moving a knife-edge rank. Section 4 carries the restated verdict.

The scratch corpus never reproduced the failure at any size. The replay of the
production vault did reproduce it, and it is the first reproduction of the
TASK-009 observation in the harness.

## 2. Replay venue (Part A)

Build recipe, encoded in the test's second describe so TASK-005/007 reuse it
rather than rebuild it:

1. `find /home/derek/.dsh/obsidian-mem -name '*.md' -not -path '*/.obsidian-mem/*' -not -path '*/.git/*' | wc -l` at snapshot time: 193 files (the live vault is concurrently edited by other host sessions; the run names its snapshot instead of pretending the source is static).
2. Copy pass with plain fs (`readdirSync` recursive + `copyFileSync`) into `replay-vault-<stamp>`, preserving relative paths, filtered by `isReplayEligible`: `.md` names with no dot segment and not `isReservedNonIndexed`. 180 files copied; the 13 excluded files are 2 `*_history.md` sidecars, `.INTENTS.md`, and 10 `.trash/*.md` notes, all files the indexer's own walk never indexes, so copied count equals expected settle count by construction.
3. Plant two probe notes (plain fs, before the service exists, so the startup full scan indexes them): the fresh run token `cbtokmwhhrz3h1a1de07ff6dh3zrhhwm` and a fresh coined word. The replay word is `quibblesnort`, not the scratch `zomblethorn`, because `zomblethorn` verifiably appears in one live vault note (a probe-token guidance note); `quibblesnort` appears nowhere. The test asserts neither probe term appears in any copied note.
4. `new ObsidianMemService` with tmp home, `milvus.dbPath` under the plan root, `vaults: [{ path: replay-vault, mode: 'shared' }]`, `git: { enabled: false }`, the warm `benchEmbedder`, and a captured `MilvusLauncher`.
5. Settle: poll the sidecar state file to 182 entries (180 copied + 2 planted). Expected 182, settled 182, 278 chunks, `missing []`, `unexpected []`, at +20.3 s.

The venue directories survive afterAll on purpose (TASK-005/007 ride them; only
TASK-010 removes `/tmp/plan-coined-token/`): vault
`/tmp/plan-coined-token/replay-vault-1794726428525` (182 entries, 278 rows), db
`/tmp/plan-coined-token/replay-db-1794726428525` (holds the live `obsidian_mem`
collection; a launcher pointed at the same dbPath reopens it), home
`/tmp/plan-coined-token/replay-home-1794726428525`, eval artifact
`/tmp/plan-coined-token/replay-eval-1794726428525.json`. The stamped triple is
rebuilt per run; the newest stamp is the venue. The scratch venue and the
replay venue are separate milvus-lite instances run sequentially by vitest
describe order, never concurrently, so the two collections cannot cross-contaminate.

## 3. Part B: the six-view battery on the replay corpus

Both probes, same battery as TASK-002 (recording proxy over the shipped
`hybridSearch`; views 1, 5, 6 are as dispatched; views 2 and 4 widen only the
candidate width, bounded at `min(rows, 1000)`, non-binding at 278 rows; row
dumps capped at the head plus the probe row). SUMMARY tables verbatim.

Scratch venue (152 entries, 533 rows), this run:

```text
    probe  stage                                    rank      raw score  verdict
    token  dense banded (production)                1     0.843496  PASS 0.843496 > radius 0.78
    token  dense unbanded (band dropped)            1     0.843496  PASS 0.843496 > radius 0.78
    token  sparse gated (production)                1    -0.191272  FLOORED -score 0.191272 < floor 4.75
    token  sparse pre-gate (gate dropped)           1    -8.540029  PASS -score 8.540029 >= floor 4.75
    token  fused unfloored (hybridSearch)           1     0.016393  PASS 0.016393 >= floor 0.016129
    token  production page (hybridSearch)           1     0.016393  RETURNED to the caller
    token  stored wake_keywords                     -            -  CONTAINS the probe term (26 stored)
    word   dense banded (production)                1     0.859192  PASS 0.859192 > radius 0.78
    word   dense unbanded (band dropped)            1     0.859192  PASS 0.859192 > radius 0.78
    word   sparse gated (production)                1    -0.192337  FLOORED -score 0.192337 < floor 4.75
    word   sparse pre-gate (gate dropped)           1    -8.567931  PASS -score 8.567931 >= floor 4.75
    word   fused unfloored (hybridSearch)           1     0.016393  PASS 0.016393 >= floor 0.016129
    word   production page (hybridSearch)           1     0.016393  RETURNED to the caller
    word   stored wake_keywords                     -            -  CONTAINS the probe term (26 stored)
```

Replay venue (182 entries, 278 rows), the reproduction:

```text
    probe  stage                                    rank      raw score  verdict
    token  dense banded (production)                -            -  ABSENT at this stage
    token  dense unbanded (band dropped)           16     0.840491  PASS 0.840491 > radius 0.78
    token  sparse gated (production)                1    -0.191370  FLOORED -score 0.191370 < floor 4.75
    token  sparse pre-gate (gate dropped)           1    -8.263155  PASS -score 8.263155 >= floor 4.75
    token  fused unfloored (hybridSearch)           -            -  ABSENT at this stage
    token  production page (hybridSearch)           -            -  ABSENT at this stage
    token  stored wake_keywords                     -            -  CONTAINS the probe term (26 stored)
    word   dense banded (production)                1     0.860324  PASS 0.860324 > radius 0.78
    word   dense unbanded (band dropped)            1     0.860324  PASS 0.860324 > radius 0.78
    word   sparse gated (production)                1    -0.192432  FLOORED -score 0.192432 < floor 4.75
    word   sparse pre-gate (gate dropped)           1    -8.276816  PASS -score 8.276816 >= floor 4.75
    word   fused unfloored (hybridSearch)           1     0.016393  PASS 0.016393 >= floor 0.016129
    word   production page (hybridSearch)           1     0.016393  RETURNED to the caller
    word   stored wake_keywords                     -            -  CONTAINS the probe term (26 stored)
```

Outcome lines verbatim from the log:

```text
[coined-token-replay] token outcome: production page 2 rows | surfaced NO | dense raw 0.840491 at rank 16 (radius 0.78 exclusive) | sparse gated raw -0.191370 at rank 1 vs pre-gate raw -8.263155 at rank 1 (floor -score >= 4.75) | stored wake_keywords CONTAINS the probe term (26 stored)
[coined-token-replay] word outcome: production page 2 rows | surfaced YES | dense raw 0.860324 at rank 1 (radius 0.78 exclusive) | sparse gated raw -0.192432 at rank 1 vs pre-gate raw -8.276816 at rank 1 (floor -score >= 4.75) | stored wake_keywords CONTAINS the probe term (26 stored)
```

## 4. Verdict: the mechanism pair where the token dies

Restated at TASK-005 on the TASK-004 six-invocation evidence. The original
TASK-003 sentence ("the ONE stage is the dense dispatch window") over-stated
the precision of the cut: the replay re-invocations show the token's
corpus-wide dense rank MOVES per venue rebuild (16, 5, 8, 2, 4, 5 of 278;
surfaced only at rank 2). What kills the token is the PAIR:

(i) The gated sparse leg is inert for rare terms (section 5): the gate's
filtered-subset BM25 rescore pins a unique term's relevancy near 0.19 against
the 4.75 client floor, term-agnostic at every measured corpus. The candidate
routes therefore collapse to one: recall of a unique-term note reduces to its
single-route dense contribution.

(ii) With the sparse leg floored, FUSED_SCORE_FLOOR 1/(k+2) = 1/62 admits only
single-route dense ranks 1 and 2 (rank 3 contributes 1/63 = 0.015873, under
the 0.016129 floor), so the fused floor acts as a silent dense-rank-2 cutoff.
Where the dense route ranks the note THIS run decides the outcome: beyond the
12-row dispatch window it never reaches fusion (the TASK-003 rank-16 draw,
recorded here as the first reproduction of the TASK-009 observation, one draw
of a stochastic process); inside the window at rank 3..12 it is fused and then
silently floored; at ranks 1..2 it survives (the TASK-004 stamps' rank-2 draw,
surfaced YES). Per-run HNSW-graph and corpus drift moves the rank, which makes
the miss stochastic rather than deterministic.

The original one-draw observation stands as recorded: at that invocation the
probe chunk scored 0.840491, comfortably clearing the 0.78 radius, but ranked
16th among the replay collection's 278 chunks, so the shipped dense request
(`SEARCH_DEFAULT_TOP_K` 6 times `CANDIDATE_OVERSAMPLE` 2) never admitted it.
The chunks that outranked it are ordinary vault prose whose e5-small geometry
sits closer to the token query than the probe note itself. The word control,
identical note shape, landed dense rank 1 and surfaced at fused rank 1 on the
same corpus in every stamp, so the token-versus-word divergence is real at
production parity and it is a dense placement effect, not a scoring failure.

Measured together, the two TASK-003-anticipated shapes ("excluded from the
12-row window" and "dense rank >= 3 inside the window floored by 1/62") are
both live: they are the two halves of one mechanism pair, and which half a run
lands in is per-invocation drift, not term geometry.

Honest scope of the token-versus-word claim: n equals 1 per side, and the
token's placement is a distribution, not a point. Across the six stamps the
word control sat at dense rank 1 every time while six fresh high-entropy
tokens drew ranks 2 to 16 and never rank 1, so on this corpus the drift is
consistent with high entropy placing below the pronounceable word without
reaching a fixed rank; whether high entropy systematically predicts worse
dense placement, or these draws are just unlucky, stays out of reach of one
instrumented pair and is not claimed here. Phase 2 (candidate (a)) and Phase 3
(candidate (b)) therefore proceed on the corpus-scale-invariant shipped-behavior
finding of section 5, which needs no token-versus-word divergence at all. What
the replay venue adds for TASK-005/007 is the first venue where the shipped
stack demonstrably fails the TASK-009-style note, so any candidate (a)/(b)
evaluation can now show an end-to-end before/after, not just sparse-leg
intermediate scores.

## 5. Shipped-behavior finding: the gated BM25 route is inert for unique terms

The finding that landed at every measured scale, term-agnostic, restated with
the replay numbers. With `SPARSE_WAKE_GATE_ENABLED` on, a unique term that sits
in the stored `wake_keywords` (the gate lets its rows through, both stored
dumps contain the probe term, 26 stored) is rescored inside the gate-filtered
subset, where the full-corpus IDF mass collapses:

| Corpus | Gated -score (token / word) | Pre-gate -score (token / word) | Floor |
| --- | --- | --- | --- |
| 2 rows (b85459e) | 0.410974 / (word same path) | 1.012731 / 0.968670 | 4.75 |
| 533 rows (ab0976a) | 0.191760 / 0.192827 | 8.567857 / 8.595943 | 4.75 |
| 1058 rows (ab0976a) | 0.191760 / 0.192827 | 9.800315 / 9.832383 | 4.75 |
| 278 rows replay (this run) | 0.191370 / 0.192432 | 8.263155 / 8.276816 | 4.75 |

The gated score is pinned near 0.19 regardless of corpus size or term shape;
the ungated score grows with corpus IDF mass and clears the 4.75 floor at every
corpus of realistic size. The shipped BM25 route therefore contributes nothing
for unique-term queries at production scale; everything rides the dense leg.
That is the candidate (a) target, and it stands on its own without any
token-versus-word divergence. It is mechanism (i) of the section 4 pair;
mechanism (ii), the fused floor acting as a silent dense-rank-2 cutoff once
the sparse leg is floored, is measured in the TASK-004 gate-variant dumps
(fusion: rank 3 contributes 1/63 = 0.015873 under the 0.016129 floor).

## 6. Premise corrections

- The wake gate is NOT blind to title/filename tokens: the file-slug path stores
  them in `wake_keywords` (both probe dumps hold the exact term) and the gate
  clause quotes the query verbatim (`ARRAY_CONTAINS_ANY(wake_keywords,
  ["cbtok..."])`). Candidate (b) is scope-limited to body-only high-entropy
  tokens.
- The 64-char wake_keywords element cap bounds candidate (b): the 39-char
  `cbtok` token fits, but the cap plus the `titleToFilename` slugging means any
  (b) evaluation must measure both the stored array and the query-side token
  extraction, not one or the other.
- Body-length dilution of the dense score is dead as a hypothesis (section 1).
- The scratch synthetic corpus cannot stress the dense route: its distractor
  field scores 0.82 to 0.83, below any probe note, so the probe never loses a
  window slot no matter the size. Real vault prose clusters at 0.84 to 0.85
  against these queries. This is why scaling distractors (TASK-002b) could not
  reproduce and the live vault replay could.

## 7. Part C: fidelity of the replay against the committed production winner

Harness: `scripts/eval/recall-eval.mjs` (new `--vault-path` flag; default
production behavior byte-identical, proven by the config block below differing
only in `vaultPath` plus the full-precision echo of `String(FUSED_SCORE_FLOOR)`
against the baseline's rounded `0.016129`, a difference no RRF grid value falls
inside). Invoked from the live test via
`MEMLITE_JSON=/tmp/plan-coined-token/replay-db-1794726428525/.memlite.json`
against the replay service's own lite instance, never the production port 42201:

```text
node scripts/eval/recall-eval.mjs --mode split-rrf --wake-gate \
  --dense-radius 0.78 --dense-range 1 --sparse-radius 4.75 \
  --min-score 0.016129032258064516 --vault-path /tmp/plan-coined-token/replay-vault-1794726428525 \
  --out /tmp/plan-coined-token/replay-eval-1794726428525.json
```

Artifact committed as
`docs/research/eval-coined-token-replay-split-d078-s475-k60-m016129-wakegate.json`.
Baseline: `docs/research/eval-split-strip-on-d078-s475-k60-m016129-wakegate.json`
(39d7f33, 2026-11-13).

| Field | Baseline (2026-11-13) | Replay (2026-11-15) |
| --- | --- | --- |
| Server rows | 213 | 278 |
| returned | 64 | 71 |
| relevant / acceptable / forbidden | 24 / 23 / 7 | 21 / 24 / 6 |
| labelHits | 15/22 | 13/22 |
| P@k | 0.375 | 0.296 |
| forbidden rate | 0.109 | 0.085 |
| denseRadius / sparseRadius / rrfK / minScore | 0.78 / 4.75 / 60 / 0.016129 | same (minScore echoed full precision) |
| topK / oversample / denseEf / wakeGate / keepStopwords | 6 / 2 / 64 / true / false | same |

The corpus drifted since the baseline snapshot: the collection grew 213 to 278
rows (other host sessions keep landing notes in the live vault). The fidelity
bar is the missed-label sets; 15 of 17 queries are identical missed sets. The
2 differing queries are explained, and both are label staleness, not retrieval
behavior:

- `lib-tracked-build-contract`: labels cite `dsh-plugin-obsidian-mem-lib-is-tracked-post-clean-build-contract.md`; the live vault renamed the note to `obsidian-mem-lib-is-tracked-post-clean-build-contract.md` (frontmatter created 2026-11-12, updated 2026-11-14). The replay page returns the renamed note at rank 1 with the identical fused score 0.032787 the baseline recorded. The path-equality label match simply cannot see it.
- `typecheck-test-trees`: same rename pattern (`dsh-plugin-obsidian-mem-type-checking-the-test-trees-with-a-throwaway-tsconfig.md` to `obsidian-mem-type-checking-the-test-trees-with-a-throwaway-tsconfig.md`). The replay page returns it at rank 1, score 0.031545.

Judged against the Part C bar: same queries, same labels, same knob config,
same relative page content wherever file paths did not change; 15/17 identical
missed sets and the 2 diffs fully attributed to two post-baseline vault-side
renames that no search stage had any part in. The replay venue is certified as
Questionnaire A2's measurement venue. Aggregate deltas (labelHits 15 to 13, P@k
0.375 to 0.296, forbidden 7 to 6) are those same 2 rename losses plus the
row-count drift; they are not behavior drift. Consequence for TASK-005/007: any
future eval run against this vault must either refresh the two stale
`queries-labels.json` paths or keep treating those two queries as path-stale.

## 8. Candidate evaluations

### (a) wake-gate dispatch variants — measured by TASK-005 (2026-11-15)

One `RUN_LIVE=1 pnpm exec vitest run packages/service/tests/integration/coined-token-recall.live.test.ts`
invocation, 12 passed, in-file `VITEST_EXIT=0`, RUN stamp 1794730202835
(2026-11-15T08:10Z, 2026-11-15 00:10 PST). Token
`cbtokmwhk0vdf1a1de4196d3fdv0khwm`, scratch word `zomblethorn`, replay word
`quibblesnort`. Scratch corpus 150 distractors + 2 probes + 9 battery notes
(551 rows); replay venue 181 copied notes + 2 probes = 183 entries, 281 rows
(find-count 194 at snapshot; the live vault keeps drifting, see the Part C
note below). All knobs are the shipped imports (0.78 / 4.75 / 1/62 / topK 6 /
oversample 2); none restated.

Reproduction status of THIS stamp's replay draw, stated first because it
conditions every probe cell below: this is the seventh stamped rebuild of the
section 1 note's stochastic process and the token note's production dense rank
drew 2 here. The production page carried the probe at fused rank 2 with score
exactly the 0.016129 floor, so this venue did not reproduce the absence for
this invocation; the variant comparison therefore decides candidate (a) on the
labeled corpus, the coverage number, and the row-level costs, and the probes
report per-variant lift rather than rescue-from-absence.

#### Part 1: scratch battery (committed label lists in the live test)

Nine planted notes on the distractor seed lane: two token carriers, two word
carriers (probe terms carried in FILENAME because wake extraction feeds
wake_keywords from filename slugs and H2+ headers, not the H1 line), four
collision notes (BM25 vocabulary in body prose only, never wake-keyed), one
wake-vocabulary control. Wake-shape contracts pinned in-test (stored
wake_keywords read back: collision notes store none of the query terms,
carriers store their probe term). Corpus: 551 rows. Pages are the
runGateVariants final pages (topK 6).

| case | mode | page | planted-found | forbidden-rows | primary-found |
| --- | --- | --- | --- | --- | --- |
| token-query | production | 2 | 2/3 | 0 | YES |
| token-query | prefer-gated | 2 | 2/3 | 0 | YES |
| token-query | prefer-gated-ungated-score | 4 | 3/3 | 0 | YES |
| token-query | token-bypass | 4 | 3/3 | 0 | YES |
| word-query | production | 2 | 2/3 | 0 | NO |
| word-query | prefer-gated | 2 | 2/3 | 0 | NO |
| word-query | prefer-gated-ungated-score | 6 | 3/3 | 0 | YES |
| word-query | token-bypass | 2 | 2/3 | 0 | NO |
| collision-query | production | 2 | n/a (no designed answer) | 1 | n/a |
| collision-query | prefer-gated | 3 | n/a | 2 | n/a |
| collision-query | prefer-gated-ungated-score | 3 | n/a | 2 | n/a |
| collision-query | token-bypass | 2 | n/a | 1 | n/a |

Readings. Prefer-gated is again a ZERO DELTA for wake-keyed terms (the TASK-004
mechanism: gate row set and term row set coincide, nothing appends), for token
and word alike. Only the two score-provenance/shape changes lift planted recall
2/3 to 3/3, and they do it for the WORD too, confirming the target is the gated
score scale, not token shape. The collision row proves the gate's protective
job at scratch scale: the production gated leg admits zero collision rows and
only a dense-route collision row survives; the merged-leg variants feed the
ungated collision matches and one more forbidden row lands on the page.
Token-bypass equals production for the word and collision queries because its
predicate does not fire (bypass pins: token TRUE, word FALSE, collision FALSE),
and lifts the token page exactly as the ungated-score modes do.

#### Part 2: replay-corpus per-variant A/B (Questionnaire A2, same session)

Bench side first: `runGateVariants` over the two Part B probe captures on the
replay collection (production mirrors hybridSearch's own page row for row,
pinned):

| case | mode | legs | cands | fed | floor | sparse rank | fused rank | fused score | page | surfaced |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| token | production | 1 | 4 | 0 | gated | - | 2 | 0.016129 | 2 | YES |
| token | prefer-gated | 2 | 4 | 0 | gated | - | 2 | 0.016129 | 2 | YES |
| token | prefer-gated-ungated-score | 2 | 4 | 4 | ungated | 1 | 1 | 0.032258 | 3 | YES |
| token | token-bypass | 1 | 4 | 4 | gated | 1 | 1 | 0.032258 | 3 | YES (gate dropped) |
| word | production | 1 | 4 | 0 | gated | - | 1 | 0.016393 | 2 | YES |
| word | prefer-gated | 2 | 4 | 0 | gated | - | 1 | 0.016393 | 2 | YES |
| word | prefer-gated-ungated-score | 2 | 4 | 4 | ungated | 1 | 1 | 0.032787 | 3 | YES |
| word | token-bypass | 1 | 4 | 0 | gated | - | 1 | 0.016393 | 2 | YES |

Eval side: four spawned runs of the extended `scripts/eval/recall-eval.mjs`
against the same live replay server (`MEMLITE_JSON=<replay db>/.memlite.json`),
identical shipped knobs, the 17 labeled queries, and this run's token and replay
word as SYNTHETIC `--probe` rows (artifact `probes` array only; the committed
label file untouched). One command per variant:

```text
node scripts/eval/recall-eval.mjs --mode split-rrf --wake-gate --gate-variant <VARIANT> \
  --dense-radius 0.78 --dense-range 1 --sparse-radius 4.75 \
  --min-score 0.016129032258064516 --vault-path /tmp/plan-coined-token/replay-vault-1794730202835 \
  --probe token-probe::cbtokmwhk0vdf1a1de4196d3fdv0khwm::coined-token-recall-probe-cbtokmwhk0vdf1a1de4196d3fdv0khwm.md \
  --probe word-probe::quibblesnort::coined-word-recall-probe-quibblesnort.md \
  --out /tmp/plan-coined-token/replay-eval-1794730202835-<VARIANT>.json
```

The production row reproduced this session's Part C artifact aggregates
exactly (pinned). Every non-production row compares ONLY to it:

| variant | recall-of-labeled | forbidden (total) | forbidden-rate | P@k | returned rows | token probe | word probe | moved queries vs production |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| production | 13/22 | 6 | 0.085 | 0.296 | 71 | YES, fused page rank 2 | YES, rank 1 | baseline |
| prefer-gated | 13/22 | 6 (0) | 0.067 | 0.236 | 89 (+18) | YES, rank 2 (0) | YES, rank 1 (0) | 11 |
| token-bypass | 13/22 | 6 (0) | 0.085 | 0.296 | 71 (0) | YES, rank 1 (+1 place) | YES, rank 1 (0) | 0 |
| prefer-gated-ungated-score | 13/22 | 6 (0) | 0.065 | 0.217 | 92 (+21) | YES, rank 1 (+1 place) | YES, rank 1 (0) | 13 |

token-bypass COVERAGE on the labeled set: the bypass predicate fired on 0 of
17 labeled queries. Implication stated plainly: token-bypass changes nothing
for typical natural-language traffic (its whole effect is on token-shaped
queries), and correspondingly zero labeled rows moved, zero forbidden rows
entered or left, and the probe query that IS token-shaped improved from the
0.016129 knife-edge rank 2 to a both-routes rank 1.

prefer-gated-ungated-score's aggregate delta is candidate (a)'s real cost,
quoted at row level (13 moved queries; labelHits stay 13/22 and forbidden stays
6, but): `dream-plan-runs-actually` lost one of its three relevant
`obsidian-mem-dream-run-agentoptions-...` rows (3 R rows to 2), and
`machinae-combat-systems` lost one of its two relevant
`typescript-simulation-style` rows (the aggregate relevant-row count drops 21
to 20, the only variant that loses one); `milvus-irrelevant-context` gained a
duplicate relevant row; the forbidden SET rotated on two queries at net zero
(`lywa-glossary-synonyms` gained forbidden
`guestwise/group-relationship-query-limitation.md`, `guestwise-ticket-type-form`
lost forbidden `lywa/lywa-php-lint-tooling.md`) while 21 neutral/acceptable
rows of dilution pushed P@k 0.296 to 0.217. `prefer-gated` shows the same
shape at smaller magnitude (11 moved, +18 rows, the same forbidden rotation).

#### Per-variant verdicts (measured at the shipped knobs, this evidence set)

- **prefer-gated** (the spec'd shape): surfaces nothing new for wake-keyed
  terms in either venue (zero probe delta), pays +18 replay rows of dilution
  (P@k −0.060) and +1 scratch collision row, rotates the forbidden set at net
  zero. No demonstrated end-to-end win; a measured cost. NOT a shipping
  candidate on this evidence.
- **token-bypass**: at parity on every labeled metric (byte-identical pages,
  0 of 17 queries even fire the predicate); its lift is confined to
  token-shaped queries, where it moves the token off the dense-rank-2
  knife-edge to a both-routes fused rank 1 in both venues (0.016129 to
  0.032258 on replay). Zero forbidden risk on measured natural-language
  traffic precisely because it never fires there. The narrow shape does what
  it claims; whether token-shaped queries are traffic worth serving is the
  TASK-009 product question, not a measurement question.
- **prefer-gated-ungated-score**: the strongest rescue (token AND word to rank
  1 in both venues; the only variant lifting scratch planted recall 2/3 to 3/3
  on both carrier pairs, because the rescue is on the score scale and
  term-agnostic), and the most expensive: largest dilution (+21 rows, P@k
  0.217), the only relevant-row loss (21 to 20), scratch collision forbidden
  doubled. Changing score provenance for EVERY gated dispatch is a real,
  measurable labeled cost.
- **Scratch-versus-replay contradiction check**: none in direction. The one
  scale difference worth naming: on scratch the merged-leg variants ADD a
  forbidden collision row (1 to 2), while on the replay corpus they ROTATE the
  forbidden set at net zero. Same mechanism (ungated sparse re-admits
  collision-shape rows), different corpus density outcome. And the section 1
  amendment's stochasticity is now measured directly: this stamp's production
  row surfaced the token this venue had killed in TASK-003.
- **Standing rule (unchanged by any of the above)**: any shipped gate-SHAPE
  change still owes its own production dispatch-parity knob re-sweep as a
  separate follow-up. No knob was touched here; this table is measured at
  unchanged 0.78 / 4.75 / 1/62.

Part C fidelity re-measured in this invocation against the committed
2026-11-13 baseline: missed-label sets now DIFFER (baseline total missed 7,
replay 9; 15-of-17 era over): two further queries drifted as the live vault
kept moving after the baseline snapshot. This does not touch the A/B above
(all comparisons are same-session same-server), but the committed baseline is
aging: a label refresh belongs to the parent, not to this task.

#### Landing (2026-11-15, TASK-009, Questionnaire A1: "land the winner if it clears current floors")

**token-bypass LANDED in production** (`packages/service/src/search.ts`,
this commit; the sha is recorded by TASK-010's Results): while
`SPARSE_WAKE_GATE_ENABLED`, `sparseWakeGateExpr` OMITS the gate clause for
a query whose usable gate tokens
(`sparseWakeFilterTokens(sparseQueryTokens(query))`) are non-empty and
EVERY one token-shaped (`isTokenShapedWakeQuery`, length floor
`SPARSE_WAKE_BYPASS_MIN_TOKEN_LENGTH` 16; mixed queries keep the gate, the
dense route is untouched). This is the measured shape exactly: 0 of 17
labeled queries fire the predicate (zero natural-language cost), and the
fire shape rescues the token off the §4 mechanism pair, replay fused rank
2 at the 0.016129 knife-edge to both-routes rank 1 at 0.032258 with the
ungated sparse leg scoring 8.2 to 9.8 against the 4.75 floor where the
gated leg sits near 0.19. NO knob moved: 0.78 / 4.75 / 1/62 / topK 6 /
oversample 2 are byte-identical, and the standing rule stands untouched:
any future gate-SHAPE or knob change owes its own production
dispatch-parity re-sweep. Single landing home for the shape: the live
bench and `scripts/eval/recall-eval.mjs` import `isTokenShapedWakeQuery`
(the TASK-008 DEFER-TO-TASK-009 copies converged; the eval's
`--gate-variant production` row now means post-landing production).

**Not landed:** candidate **(b)** token-shape wake harvest, measured null
(§8(b) verdict): the default-OFF seam (core `harvestTokenKeywords` + the
service `VaultIndexerOptions` forwarding) stays as the §8(b) measurement
fixture only, never wired into shipped configuration without
re-measuring. **prefer-gated**, the spec'd shape: no end-to-end win
measurable, a real cost (+18 replay rows of dilution, P@k 0.296 to 0.236,
one more scratch collision row). **prefer-gated-ungated-score**: the
strongest rescue, and the only variant that LOSES a relevant labeled row
(21 to 20) at P@k 0.217; changing score provenance for every gated
dispatch is a measured labeled cost.

**Follow-ups:** (i) any future gate-SHAPE or knob change owes its own
production dispatch-parity knob re-sweep before merge (the standing rule;
this landing changed the gate shape only, no knob); (ii) the two stale
renamed label paths in `scripts/eval/queries-labels.mjs` (section 7) and
the aging 2026-11-13 Part C baseline (the section-8(a) Part C note; a
label refresh is parent work); (iii) `scripts/eval/README.md` knob-default
prose freshness debt (its tables restate the shipped values in prose and
must be re-checked whenever search.ts moves a constant).

### (b) token-shape wake harvest — prototype landed, offline replay measured (TASK-006, 2026-11-15); TASK-007 adds the live measurement under this block

Prototype (this commit, `feat(core):` EXPERIMENT): `packages/core/src/triggers.ts`
gains `harvestTokenCandidates(text)` and an opt-in `TriggerInput` field
`harvestTokenKeywords` (default OFF; the service indexer never sets it,
grep-verified: no `packages/*/src` reference outside `triggers.ts`).
Harvest shape: maximal `[\p{L}\p{N}]` runs (the same token logic as the
`wordPresent`/`INLINE_PATH` identifier guards), lowercased, letter-led,
16..64 chars, carrying a digit; stricter-than-legality rules live in the
harvest path only, every candidate still passes `isUsableKeyword`, the ONE
legality gate. The three deliberate copies of the shape (this core one,
bench-local `tokenShaped` in
`packages/service/tests/integration/coined-token-recall.live.test.ts`, and
`scripts/eval/recall-eval.mjs`) await TASK-009's single-home decision.
Order decision, documented in the `extractWakeKeywords` docblock: harvested
tokens append LAST, after the Han runs, so append-then-capColumn gives them
the death-first slot at the 96 capacity; no author or Han source is ever
evicted by the harvest. Tests: predicate accept/reject (letter-led, digit,
15/16/64/65, glued-vs-punctuation boundaries), body-only-token fixture,
OFF-flag byte-identity (same input, shipped output), capacity-order
(Han run survives the cap slot, token dies).

Offline replay (read-only in-process pass over `/home/derek/.dsh/obsidian-mem`
with throwaway `/tmp/task006-replay/replay.mjs`, heuristic tier only, no
LLM, no embedder, no Milvus, no sidecar touches; indexer-identical
enumeration: walk minus dot-dirs/dotfiles/reserved names, archived notes
skipped, `chunkMarkdown` on the raw file text, 128-chunk slice, `note.raw`
as `noteMeta`). Snapshot: 181 discovered, 145 indexed files (36 archived),
273 chunks (the live vault keeps drifting; TASK-005's snapshot found 194).

| metric (273 chunks) | harvest OFF | harvest ON |
| --- | --- | --- |
| chunks with 0 wake keywords | 0 | 0 |
| wake-array size mean / max | 6.9670 / 32 | 6.9744 / 32 |
| chunks at the 96 capacity | 0 | 0 |
| distinct wake vocabulary | 729 | 731 |
| chunks with >=1 harvest candidate (predicate) | n/a | 2 |
| chunks whose wake array gained a token (after legality, dedupe, cap) | n/a | 2 |

Headline, stated plainly: the real corpus almost does not contain the
candidate (b) population. Across 51,534 maximal `[\p{L}\p{N}]` runs in the
replayed chunk texts (a second read-only pass), 445 occurrences (310
distinct) are 16+ chars, and only TWO distinct runs carry the token shape:
`test18590756event` (a Drupal kernel-test table prefix, inside backticks in
`drupal/kernel-test-minted-field-schema.md`) and `vNc486yldckda21h` (a
Storybook CSS-modules class hash in `guestwise/theme-playwright-harness.md`)
. Neither is a coined token anyone meant to recall; both are incidental
machine-minted strings. The rest of the 16+ population is 308 letter-led
runs WITHOUT a digit (identifiers, long compounds), 0 digit-led runs with
digits, and 0 hex-like 16..64-char runs: the vault's commit references are
7-char short SHAs, below the 16 floor, so the expected commit-hash-like
population does not exist in this corpus at all. Consequences: ON costs
nothing measurable (wake vocabulary +2 of 729, no zero-wake or capacity
movement, max array 32 against a 96 cap so capacity interference is
structurally absent here), and ON buys nothing on natural traffic either,
because a harvested token helps only when the query is or contains that
token (§4 verdict scope: body-prose-only tokens; the file-slug path already
carries title/filename tokens). Candidate (b)'s practical value on THIS
vault is therefore ~zero; its only case worth measuring is the synthetic
body-only-token note, which is exactly TASK-007's live venue probe.

Gates for this task: `pnpm build` verify-emit 264 artifacts, tree clean
with the `packages/core/lib/triggers.*` carriers committed in the same
commit; offline `pnpm test` green (core triggers spec 39 passed inside);
`pnpm lint` green; `prek run --files` green. No live-tier run (TASK-007
owns it). Live vault untouched: reads only.

#### TASK-007 live measurement (2026-11-15): the 2x2, per-corpus wake stats, the labeled A/B, collision cost, and the verdict for (b)

Venue: ONE `RUN_LIVE=1` invocation of the live file, 14 passed (8 scratch
+ 6 replay), in-file `VITEST_EXIT=0`, stamp 1794732460021 (log
`/tmp/plan-coined-token/task007-live-1794732460021.log`; the immediately
preceding stamp 1794732290159 failed on one of THIS task's own too-strict
pins, `body-only probe indexed to exactly 1 chunk`, wrong because every
house-shape planted note chunk-splits at its headings into 4 section
chunks, the token and word probes included; every measurement had already
passed there; the rerun is the recorded one). Token
`cbtokmwhld9q11a1de640b791q9dlhwm`, scratch word `zomblethorn`, replay
word `quibblesnort`. The body-only note is
`rotation/nightly-rotation-handoff-log.md`: plain-fs write, neutral title
"Nightly rotation handoff log", the token in body prose only (3 of its 4
chunks), path term-free and word-free (shape pinned); it rode the seed
lane, its entry counted in the settle arithmetic.

The seam taken is option (a): a default-OFF `harvestTokenKeywords` option
on the service `VaultIndexerOptions` (inherited by `IndexerManagerOptions`
through the `Omit<...> & {vaults}` shape), forwarded to `extractTriggers`
in `VaultIndexer.buildRows` only when true; `buildIndexer` (service.ts)
never sets it, grep proof: `grep -rn harvestTokenKeywords packages/*/src`
answers only `packages/core/src/triggers.ts` and the service `indexer.ts`
itself; two offline pins in `packages/service/tests/indexer.spec.ts`
(ON: the body-only token IS in the stored `wake_keywords` array; default:
it is NOT). Option (b) alone was impossible: no existing option reached
`extractTriggers`. The live twins still drive a second `IndexerManager`
from the test (no `start()`, `reindexAll()` awaited as the whole drive,
own milvus-lite child), a wiring that only became legal because of the
option.

Scratch Part 1 (162 notes: 150 distractors + 2 probes + 9 battery + 1
body-only, 555 rows per collection): OFF control = the venue's own
service (shipped extraction); ON = a byte twin of the settled vault
re-indexed through the seam on its own child (`/tmp/mem-cbtok-treat-db-*`
+ vault + home, torn down in-file). Parity pinned: 162 entries, 555 rows
on both sides.

- Wake membership of the body-only row: OFF array 22 keys, no token; ON
  array 25 keys, the token present in all 3 chunks carrying it.
- Gate clause present for the token query on BOTH collections (the token
  is a legal query token; the OFF note simply has no membership), pinned
  from the merged `ARRAY_CONTAINS_ANY` expr.
- Gated admission: OFF absent from the gated row set; ON rank 8, raw
  `-score` 0.045422 against the 4.75 client floor. The admission-only
  rescue is ~100x short of the floor, deeper than the 0.191370 constant
  measured for the filename-carrying note (bigger gated subset).
- New number worth pinning: the SAME row's PRE-GATE ungated BM25 is
  4.214138, also under 4.75. A ~500-char body chunk loses the BM25
  length-normalization race to the short token-carrier chunks; dropping
  the gate does not hand the sparse route to a body-only token either.
- Dense this draw: rank 1, 0.852746, band PASS (scratch draws float: the
  failed stamp had the same note fused rank 3 at 0.015873, unsurfaced,
  harvest irrelevant there too).
- The bench 2x2 (body-token query; pages mirror-pinned against shipped
  `hybridSearch` per collection; sparse rank = position among
  floor-surviving fed rows):

| harvest | dispatch | sparse rank | fused rank | fused score | page | surfaced |
| --- | --- | --- | --- | --- | --- | --- |
| OFF | production | - | 1 | 0.016393 | 2 | YES |
| OFF | token-bypass | - | 4 | 0.016393 | 5 | YES |
| ON | production | - | 1 | 0.016393 | 2 | YES |
| ON | token-bypass | - | 4 | 0.016393 | 5 | YES |

  Every cell's sparse rank is absent: the row NEVER feeds fusion via the
  sparse route in any of the four shapes. Every YES rides the dense
  route's single-route `1/61` contribution. Harvest ON changed no page:
  surfaced-equality pinned ON == OFF at production dispatch.
- Gate admission deltas (ON minus OFF, production gated leg, by
  source_path): token-query +1 (exactly the body-only note), word-query
  +0, collision-query +0. Collision cost on the gate: none; and the
  harvest-ON twin's full committed battery table (planted-found,
  forbidden appearances 1/2/2/1 across the collision query's four modes)
  is byte-identical to the harvest-OFF venue's.
- The probe question, answered with numbers: can (b) ALONE surface a
  body-only token at production dispatch under the current floors? No.
  The admitted gated score 0.045422 against floor 4.75 keeps the row out
  of fusion (scratch; replay shows zero sparse survivors), the ON and OFF
  production pages are identical, and the surface this venue's draw
  showed came from the dense rank-1 draw alone, identical with harvest
  OFF.

Replay Part 2 (dual re-index, Questionnaire A2, one invocation, ONE notes
snapshot): 181 copied + 3 planted = 184 entries / 285 rows. BASELINE =
the venue's own service collection (harvest OFF); TREATMENT = a byte twin
re-indexed through the seam on its own child (`/tmp/plan-coined-token/
replay-treatment-db-1794732460921`, +9.2s; treatment dirs torn down, the
baseline venue dirs survive for TASK-010). The `harvest-off-production`
and `harvest-off-token-bypass` cells reproduce this session's TASK-005
production and token-bypass artifacts' aggregates exactly, a venue-
consistency check. Stored wake-array stats over every row of each
collection (capacity 96, element cap 64):

| collection | rows | zero-wake | mean | max | at-cap | distinct vocabulary |
| --- | --- | --- | --- | --- | --- | --- |
| BASELINE (harvest OFF) | 285 | 0 | 6.9333 | 32 | 0 | 744 |
| TREATMENT (harvest ON) | 285 | 0 | 6.9509 | 32 | 0 | 746 |

  Vocabulary additions are exactly the two TASK-006-named incidental
  tokens `[test18590756event, vnc486yldckda21h]` (the second stored
  lowercased, `vNc486yldckda21h` canonicalized by the legality gate; the
  test's case-sensitive name match printed "1 of 2", a print artifact),
  removals 0 (pinned). TASK-006's offline prediction, vocabulary +~2 of
  729 with no capacity movement, stands confirmed live: +2 of 744, mean
  +0.0176, max and zero-wake and at-cap unmoved. `RUN_TOKEN` adds no
  vocabulary to the twin: the baseline already carries it through the
  file-slug path (the planted probe filename), which is exactly the §4
  scope note (the harvest's population is body-only tokens).

The four eval cells (same session, per-collection `--vault-path`, shipped
knobs 0.78 / 4.75 / 1/62 / topK 6 / oversample 2, 17 labeled queries plus
3 synthetic probes riding outside the labeled aggregates):

| cell | recall-of-labeled | forbidden | forbRate | P@k | returned | token-probe | word-probe | body-token-probe |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| harvest-off-production | 13/22 | 6 | 0.085 | 0.296 | 71 | Y@1 | Y@1 | Y@2 |
| harvest-off-token-bypass | 13/22 | 6 | 0.085 | 0.296 | 71 | Y@1 | Y@1 | Y@3 |
| harvest-on-production | 13/22 | 6 | 0.085 | 0.296 | 71 | Y@1 | Y@1 | Y@2 |
| harvest-on-token-bypass | 13/22 | 6 | 0.085 | 0.296 | 71 | Y@1 | Y@1 | Y@3 |

The 2x2 for the body-only token, eval dispatch: harvest-off Y@2 (prod) /
Y@3 (bypass), harvest-on Y@2 (prod) / Y@3 (bypass). Harvest delta on the
labeled aggregates: zero at both dispatch shapes; moved labeled queries:
2 of 17 at the production pair and the SAME 2 at the token-bypass pair
(`milvus-irrelevant-context`, `machinae-save-restore`, both pure
in-page row-rank swaps between the two independent lite instances:
twin-instance noise, not harvest, since both pairs moved identically).
Route attribution from the artifacts' `routeCandidates`: the body chunk
is dense rank 2 this draw (0.8515, behind the token-probe note's 0.8542)
and that is the whole story in every cell; production cells show ZERO
sparse survivors (the gated subset rescores under 4.75 on both
collections; in TREATMENT the row is gate-ADMITTED, membership plus gate
clause pinned, and still floors out, the §4 mechanism pair seen directly
on the harvested row); bypass cells show 5 sparse survivors spanning
4.88 to 7.29, all token-probe-carrier chunks, the body chunk among them
in none (its ungated 4.214-class score, scratch-measured, sits under the
floor). The `Y` is the dense route in all four cells, harvest or no
harvest, gate or no gate.

Verdict for (b), stated plainly: **(b) alone cannot surface a body-only
token at production dispatch under the current knobs.** Harvest
membership buys gate ADMISSION and nothing after it: the admitted row's
gated score collapses (0.045 measured; zero survivors at replay parity)
against the 4.75 floor, so the row never reaches fusion and the ON and
OFF production pages are identical. **(b) composed with token-bypass
buys nothing over bypass alone:** bypass drops the gate so the harvested
membership is never consulted (the bypass cells are byte-identical
harvest OFF vs ON), and the note's own ungated BM25 sits under the floor
too, so bypass carries the body-only token on the dense route regardless
of the harvest. **(b) costs nothing on natural traffic:** labeled
aggregates identical at both dispatch shapes (13/22, 6, 0.085, 0.296,
71), wake vocabulary +2 of 744 (both incidental machine strings, exactly
TASK-006's offline prediction), mean array 6.9333 to 6.9509, no
zero-wake or capacity movement, collision cost zero (no planted query
gained any admission beyond the body-only note; scratch battery tables
byte-identical). The wake array is not where a body-only token dies: the
gated rescore and the two floors are, which is the §4 mechanism pair
again, now measured on the harvested row itself.

Gates for this task: `pnpm build` verify-emit 264 artifacts, tree clean
with the `packages/service/lib/indexer.*` carriers committed in the same
commit; offline `pnpm test` green (1122 passed 2 skipped, service indexer
spec 40 to 42); `pnpm lint` green; the live file type-clean through the
throwaway `tsconfig.testscheck` recipe (deleted after); `prek run
--files` green; live run in-file `VITEST_EXIT=0`, 14 passed, two
milvus-lite children at their own dbPaths, production port 42201
untouched; treatment scratch dirs (`/tmp/mem-cbtok-treat-*`,
`/tmp/plan-coined-token/replay-treatment-*`) torn down in-file, baseline
venue dirs survive for TASK-010. Live vault untouched: reads only.


## 9. Gate record (this task)

- Live gate: `RUN_LIVE=1 pnpm exec vitest run packages/service/tests/integration/coined-token-recall.live.test.ts`: 8 passed (5 scratch + 3 replay), both milvus-lite instances sequential, production port 42201 untouched.
- Offline tier: 1113 passed, 2 skipped (live file uncollected).
- `pnpm build`: 264 artifacts verified, tree clean.
- `pnpm lint`: green. Live file type-checked through the throwaway `tsconfig.testscheck.json` recipe (deleted after).
- `prek run --files` on every changed path: green.
- Source vault untouched (read-only rule); probe terms verified absent from all 180 copied notes; venue dirs survive under `/tmp/plan-coined-token/` for TASK-005/007, removal owned by TASK-010.

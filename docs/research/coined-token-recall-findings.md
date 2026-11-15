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

## 4. Verdict: the one stage where the token dies

At production parity the token dies at the dense route's 12-row dispatch
window: the probe chunk scores 0.840491, which clears the 0.78 radius
comfortably, but ranks 16th among the replay collection's 278 chunks, and the
shipped dense request (`SEARCH_DEFAULT_TOP_K` 6 times `CANDIDATE_OVERSAMPLE` 2)
admits only the top 12, so the token never reaches RRF fusion; the fused floor
and the wake gate never get to floor it because it is already absent. The 15
chunks that outrank it are ordinary vault prose whose e5-small geometry sits
closer to the token query than the probe note itself does. The word control,
identical note shape, lands dense rank 1 on the same corpus and surfaces at
fused rank 1, so the divergence is real at production parity and it is a dense
placement effect, not a scoring failure.

This is the measured shape of the alternative attribution the TASK-003 body
anticipated ("dense rank >= 3 inside the 12-row window floored by 1/62"), one
stage earlier: the token is not even floored at fused rank 3 or later, it is
excluded from fusion entirely at rank 16 of 278.

Honest scope of the token-versus-word claim: n equals 1 per side. That these
two particular queries land at rank 16 and rank 1 is embedding geometry of the
queries themselves against this corpus. Whether high entropy systematically
predicts worse dense placement than a pronounceable rare word, or these two
queries are just unlucky and lucky placements, is out of reach for one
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
token-versus-word divergence.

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

TASK-005 (candidate (a), wake-gate variants on the replay venue): placeholder.
Measured values land here. The venue gives (a) something section 5 never could:
a corpus where the shipped stack demonstrably drops the TASK-009-style token
note, so a softened gate can be evaluated end to end (does the note resurface
on the production page), not just by sparse-leg scores. Note the TASK-005
hazard already written into its body: the ungated-variant expr-delete
(spread-trap) mechanics from TASK-002, `withExpr` must delete the `expr` key.

TASK-007 (candidate (b), token extraction into wake_keywords on the replay
venue): placeholder. Measured values land here. Section 6 scopes (b) to
body-only tokens: the file-slug path already carries title and filename tokens.

## 9. Gate record (this task)

- Live gate: `RUN_LIVE=1 pnpm exec vitest run packages/service/tests/integration/coined-token-recall.live.test.ts`: 8 passed (5 scratch + 3 replay), both milvus-lite instances sequential, production port 42201 untouched.
- Offline tier: 1113 passed, 2 skipped (live file uncollected).
- `pnpm build`: 264 artifacts verified, tree clean.
- `pnpm lint`: green. Live file type-checked through the throwaway `tsconfig.testscheck.json` recipe (deleted after).
- `prek run --files` on every changed path: green.
- Source vault untouched (read-only rule); probe terms verified absent from all 180 copied notes; venue dirs survive under `/tmp/plan-coined-token/` for TASK-005/007, removal owned by TASK-010.

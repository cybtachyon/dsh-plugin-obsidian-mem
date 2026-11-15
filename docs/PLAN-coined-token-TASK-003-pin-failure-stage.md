# TASK-003: production-parity replay corpus + failure-stage pinning

Rewritten from TASK-002b findings (see PLAN Inserted-task log): the
failure does NOT reproduce on the synthetic scratch corpus at 150 or 300
distractors (token surfaces at fused rank 1 on its dense leg every
time). TASK-002b issue 3: a synthetic corpus cannot stress the dense
radius (e5-small int8 compresses random-token-vs-prose cosines into
0.82-0.85) and the token-vs-word divergence, if real, must be squeezed
where dense ranks and the 12-row candidate window (topK 6 x oversample
2) actually compete — the production-parity replay (Questionnaire A2).
This task builds that venue and pins the stage there.

## Part A — build the replay corpus (durable artifact for TASK-005/007)

- Copy `/home/derek/.dsh/obsidian-mem` markdown notes into a scratch
  replay vault (fs copy, skip `.obsidian-mem/` and `.git/`, relative
  paths preserved so `scripts/eval/queries-labels.mjs` labels resolve).
  The LIVE vault is a read-only source: never registered, never written.
- Plant TWO fresh probe notes in the replay copy BEFORE indexing (plain
  fs writes, full scan indexes them): one carrying a fresh run token
  (TASK-001 shape), one a fresh coined word; both bench-house shape
  (term in title, filename, body, Why/How-to-apply lines).
- Index through the real stack into a fresh scratch milvus-lite dbPath
  (git disabled via the config knob if present, per TASK-002b); settle
  on the sidecar state file (entries == files) and report the collection
  row count.
- Persist the build recipe in the test file (or a small durable script
  under docs/research/probes/ if the test file grows unwieldy) with an
  env-gate so later tasks reuse it; scratch dirs may live under
  `/tmp/plan-coined-token/` for the plan's lifetime (documented, torn
  down at TASK-010).

## Part B — the instrumented battery on the replay corpus

Rerun the TASK-002 six-view battery (token + word probes) against the
replay collection; print the SUMMARY stage table. Cap the unbanded
views' width sensibly at production scale (TASK-002b issue 4).

## Part C — replay-fidelity check

Point `scripts/eval/recall-eval.mjs` (MEMLITE_JSON seam or an explicit
flag) at the replay server and replay the 17 labeled queries at shipped
knobs (split-rrf --wake-gate, 0.78/4.75/1/62). Compare against the
committed production-parity winner artifact
(`eval-split-strip-on-d078-s475-k60-m016129-wakegate.json`): labels
recovered 15/22, forbidden 7, P@k 0.375. A close match (same missed-label
set; small deltas are fine at this size) certifies the replay as the
A2 measurement venue; a wide miss means the build is unfaithful — stop
and diagnose before pinning anything.

## Part D — findings doc

Create `docs/research/coined-token-recall-findings.md` (house style):
- Reproduction history: the 2-note negative control (TASK-002), the
  150/300-distractor non-reproductions (TASK-002b), the replay corpus
  build, replay-fidelity numbers (Part C).
- The corpus-scale caveat (floor magnitude is corpus-statistics
  dependent; synthetic corpora lose the sparse route and cannot stress
  the dense radius).
- The measured SHIPPED-BEHAVIOR finding so far, stated plainly: with the
  wake gate ON, the BM25 leg answers ~0.19 relevance for unique-term
  queries at every measured scale (vs 8.6-9.8 ungated, floor 4.75) —
  term-agnostic, so the rare-term sparse route is inert for tokens AND
  coined words. This is the candidate (a) target and it stands on its
  own without any token-vs-word divergence.
- The premise corrections: the wake gate is NOT blind to
  title/filename tokens (file-slug path stores them; gate clause quotes
  them verbatim); candidate (b) is therefore scope-limited to body-only
  tokens; the 64-char element cap bounds it.
- The replay stage tables (Part B) and the verdict: the ONE stage where
  the token dies on the replay corpus, if any. If the token survives
  everywhere at production parity too, record that verdict explicitly —
  then the TASK-009 bench's never-surfaced observation is attributed to
  a documented alternative (dense rank >= 3 inside the 12-row window
  floored by 1/62, or the probe/query shape) and Phase 2/3 proceed on
  the sparse-route-inertness finding, which needs no divergence.
- "Candidate evaluations" placeholders for TASK-005/007.

Definition of Done: replay corpus built and fidelity-checked; Part B
tables quoted; findings doc committed (`docs(research):`) with the
verdict sentence naming the stage (or the explicit no-failure-at-
parity verdict); replay recipe committed; plan checkbox + Inserted-task
-log updated.

Depends on: TASK-002b.

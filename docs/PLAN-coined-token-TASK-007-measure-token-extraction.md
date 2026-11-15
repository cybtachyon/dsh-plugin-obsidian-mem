# TASK-007: measure candidate (b) — scratch battery + dual re-index A/B

## Part 1: scratch battery (live test, harvest flag ON)

The live test tier imports `../src/...ts` directly, so it sees the
TASK-006 prototype without a build:

- THE DECISION PROBE (TASK-004 finding): a BODY-ONLY token note — the
  token appears ONLY in body prose, never in title or filename, so the
  file-slug path cannot carry it. Candidate (b)'s entire value rests on
  whether the harvest lands it in stored wake_keywords and the token
  then clears the gate predicate AND the client floor. (For a
  title/filename token the harvest adds nothing: TASK-002 measured the
  file-slug path already stores it.)
- With (b) ON on the body-only note: does the token appear in stored
  wake_keywords, does the token query clear the gate predicate, what is
  the measured gated BM25 score vs the 4.75 client floor (log the
  filtered-subset rescore effect — the TASK-004/003 measured pattern is
  the gated leg collapsing to ~0.19 for exactly such a one-row wake
  subset; state explicitly whether (b) can EVER surface a body-only
  token at production dispatch + current floors, given that collapse),
  does it clear the fused floor.
- Report collision cost on the same battery: do harvest-admitted tokens
  let forbidden-shape rows through any query (the wake gate is an
  intersection, so a polluted wake list widens reach).

## Part 2: production-corpus dual re-index A/B (Questionnaire A2)

Candidate (b) changes INDEXED wake_keywords, so it needs two replay
collections over the SAME replay notes:

- Collection BASELINE: the TASK-003 replay vault indexed with shipped
  extraction (already built; rebuild identical if drift is suspected).
- Collection TREATMENT: the same replay notes re-indexed into a second
  scratch milvus-lite dbPath with the harvest flag ON (via the
  experimental seam exposed in TASK-006; the test/build tier may drive
  the indexer with the prototype import).
- Replay the 17 labeled queries through the eval harness against BOTH
  (point MEMLITE_JSON/vault path per collection, same session): report
  recall-of-labeled, forbidden total/rate, P@k deltas, plus the
  coined-token probe query and the stored wake-array size stats per
  collection (capacity-96 saturation counts).
- The wake-vocabulary bloat numbers from TASK-006's offline replay must
  be cross-checked against the TREATMENT collection's stored arrays.

Append the tables + verdict for (b) to
`docs/research/coined-token-recall-findings.md` §Candidate evaluations,
including the interaction note stated against the PINNED stages
(TASK-003): at parity the token's dense rank sits outside the 12-row
window and the gated sparse collapses to ~0.19 for one-row wake subsets.
(b) only feeds the gate; if a body-only token, once harvested, still
dies the ~0.19 gated collapse plus the dense-window miss, say so and
state whether (b) alone can EVER surface a body-only token at production
dispatch + current floors (answer with numbers, not assertion).

Definition of Done: both corpora measured, tables + verdict in the
findings doc, scratch treatment dirs torn down (the TASK-003 baseline
venue stays; removal owned by TASK-010), committed.

Depends on: TASK-006 (uses the TASK-003 replay corpus); independent of
Phase 2.

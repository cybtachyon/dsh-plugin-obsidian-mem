# TASK-007: measure candidate (b) — scratch battery + dual re-index A/B

## Part 1: scratch battery (live test, harvest flag ON)

The live test tier imports `../src/...ts` directly, so it sees the
TASK-006 prototype without a build:

- Re-run the scratch corpus battery: does the token now appear in the
  stored `wake_keywords`, does the token query clear the gate predicate,
  what is the measured gated BM25 score vs the 4.75 client floor (log
  the filtered-subset rescore effect — one-row gated subsets can collapse
  BM25 IDF, the settled milvus-lite 3.2.2 finding), does it clear the
  fused floor.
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
including the interaction note: (b) only feeds the gate; if TASK-003
pinned the kill at the client BM25 floor rather than the gate predicate,
say so and state whether (b) alone can ever surface the token.

Definition of Done: both corpora measured, tables + verdict in the
findings doc, scratch dirs torn down (no live-state residue), committed.

Depends on: TASK-006 (uses the TASK-005 replay collection); independent
of Phase 2.

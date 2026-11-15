# TASK-003: pin the failure stage in a findings doc

Create `docs/research/coined-token-recall-findings.md` (house style:
dated, evidence-backed, commit-sha references) with:

- The repro environment (scratch vault, knobs, model, milvus-lite
  version).
- A stage table per probe (token vs coined word): stored wake_keywords
  membership → gate predicate pass/fail → present in pre-gate raw sparse
  (with raw BM25 score) → clears the 4.75 client floor → present in the
  gated raw sparse → clears the 0.78 dense radius (with dense score) →
  present post-fusion → clears the 1/62 fused floor. Every cell carries
  the measured number, not an inference.
- The verdict sentence: the ONE stage where the token dies (and whether
  it differs from the stage the background brief assumed; note explicitly
  if the letter-led stamp already reaches `wake_keywords` via the
  file-slug path, moving the kill to the gated-BM25 IDF rescore/floor
  instead of the gate predicate).
- Keep the doc open (a "Candidate evaluations" section placeholder) for
  TASK-005/007 additions.

Definition of Done: doc committed (`docs(research):`) with the stage
table filled from the TASK-002 run output.

Depends on: TASK-002.

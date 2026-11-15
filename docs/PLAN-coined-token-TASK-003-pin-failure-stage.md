# TASK-003: pin the failure stage in a findings doc

Create `docs/research/coined-token-recall-findings.md` (house style:
dated, evidence-backed, commit-sha references) from the TASK-002b
scaled-corpus battery run (fall back to the TASK-002 2-note run ONLY to
document the negative control):

- The repro environment (scratch vault, corpus shape and counts from the
  TASK-002b header, knobs, model, milvus-lite version, single-file
  RUN_LIVE invocation).
- A stage table per probe (token vs coined word): stored wake_keywords
  membership → gate predicate pass/fail (the gate clause verbatim; the
  token IS stored via the file-slug path, correct the background brief's
  premise explicitly) → present in pre-gate raw sparse with the raw
  score → clears the 4.75 client floor → present in the gated raw sparse
  with the raw score (log the filtered-subset rescore delta pre-gate →
  gated) → present in the dense band (score vs 0.78; note whether the
  house-shape length diluted it) → present post-fusion → clears the 1/62
  fused floor → production page outcome. Every cell carries the measured
  number.
- The corpus-scale caveat (TASK-002 finding 1): the absolute BM25 floor
  is corpus-statistics dependent; a tiny corpus kills the sparse route
  for every probe and proves nothing about the gate. State the corpus
  scale at which the table was measured.
- The verdict sentence: the ONE stage where the token dies on the
  faithful corpus (candidate mechanisms to adjudicate explicitly: dense
  dilution under 0.78 for long notes; gate-induced filtered-subset BM25
  IDF collapse under 4.75; only then gate-predicate blindness, which
  TASK-002 already measured as FALSE for title/filename tokens).
- Scope note for Phase 3: candidate (b) is only relevant for tokens
  present in body prose only (the file-slug path already admits
  title/filename tokens; the 64-char element cap bounds it).
- Keep the doc open ("Candidate evaluations" placeholders) for
  TASK-005/007.

Definition of Done: doc committed (`docs(research):`) with the stage
table filled from the scaled-corpus run, verdict stated, premise
correction recorded.

Depends on: TASK-002b.

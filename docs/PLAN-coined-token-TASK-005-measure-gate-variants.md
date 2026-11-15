# TASK-005: measure candidate (a) — scratch battery + replay-corpus A/B

Measured at UNCHANGED shipped knobs imported from `lib/search.js`
(Questionnaire A1: no candidate ships here unless it clears these).
The replay corpus and replay-fidelity baseline come from TASK-003
(shared venue; rebuild only if the recipe drifted).

## Part 1: scratch battery (in the live test corpus)

- ~8 planted notes: 2 relevant-token notes (token probe), 2 relevant-word
  notes, 4 collision notes sharing BM25 vocabulary with the queries but
  deliberately lacking the wake tokens (the forbidden-shape rows the gate
  was shipped to kill), plus 1 note with a populated but unrelated wake
  vocabulary.
- A committed label list in the test file (query → expected paths /
  forbidden paths).
- Per mode (production / prefer-gated / token-bypass /
  prefer-gated-ungated-score, all four from the TASK-004 bench):
  token-query found/not-found, recall-of-planted, forbidden
  appearances, result counts. Scratch-venue expectation from TASK-004's
  measured note: prefer-gated is a zero-delta for wake-keyed terms (the
  gate predicate's row set and the term's row set coincide once the term
  is stored wake_keywords; harm is score provenance, not admission) —
  prefer-gated-ungated-score is the shape that tests the score-
  provenance rescue.

## Part 2: replay-corpus production-parity A/B (Questionnaire A2)

Candidate (a) changes only the DISPATCH SHAPE, so it replays over the
ONE baseline TASK-003 replay collection without re-indexing. THE
DECISION VENUE: the reproduction lives here (token absent from the
production page; dense rank 16 of 278 outside the 12-row window), so
Part 2 decides candidate (a), not Part 1.

- Extend `scripts/eval/recall-eval.mjs` with
  `--gate-variant production|prefer-gated|token-bypass|prefer-gated-ungated-score`
  in the split-rrf sparse dispatch (eval scripts keep their own dispatch
  copies by settled design; honor the TASK-002b hazard: an ungated
  variant must DELETE `expr` from a copied request, a conditional spread
  cannot drop it). The `--vault-path` override already exists
  (TASK-003); reuse it. Existing `--wake-gate`/knob behavior untouched.
- Replay the 17 labeled queries per variant against the replay server
  (same session, same collection), plus the two probe queries (fresh
  token, coined word) aimed at the TASK-003 planted notes as an appended
  SYNTHETIC row (never into the committed label file). Expect zero delta
  on the probes for plain prefer-gated (TASK-004 finding); a zero delta
  on the 17 labeled queries for token-bypass is the COST question
  (token-shaped queries barely occur among labeled queries, so measure
  which real-query classes the bypass would touch at all and report that
  coverage explicitly).
- Compare per variant against the shipped-shape baseline row (TASK-003
  Part C): recall-of-labeled, forbidden total/rate, P@k, and the probe
  outcomes. The decision-relevant questions: does token-bypass SURFACE
  the token at parity (its ungated sparse is rank 1 / 8.26) and does
  dropping the gate for token-shaped queries let any labeled row back IN
  as forbidden noise (the collision rows the gate shipped to kill)?
  Does prefer-gated-ungated-score surface the token AND hold the
  forbidden rate (it changes score provenance for every gated dispatch,
  so its labeled-query cost is the open question)?

Append both tables + per-variant verdicts to
`docs/research/coined-token-recall-findings.md` §Candidate evaluations
(a). Record explicitly: dispatch-parity re-sweep remains a shipping
prerequisite (deferred follow-up), and note any variant whose behavior
on the replay corpus contradicts the scratch battery.

Definition of Done: both tables in the findings doc; eval-script
extension committed (lint + `pnpm test` green; eval scripts are not
under vitest — run them, quote output); committed.

Depends on: TASK-004; consumes the TASK-003 replay corpus.

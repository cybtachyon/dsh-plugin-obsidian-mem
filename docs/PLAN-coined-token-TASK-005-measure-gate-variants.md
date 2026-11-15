# TASK-005: measure candidate (a) — scratch battery + production replay

Measured at UNCHANGED shipped knobs imported from `lib/search.js`
(Questionnaire A1: no candidate ships here unless it clears these).

## Part 1: scratch battery (in the live test corpus)

- ~8 planted notes: 2 relevant-token notes (token probe), 2 relevant-word
  notes, 4 collision notes sharing BM25 vocabulary with the queries but
  deliberately lacking the wake tokens (the forbidden-shape rows the gate
  was shipped to kill), plus 1 note with a populated but unrelated wake
  vocabulary.
- A committed label list in the test file (query → expected paths /
  forbidden paths).
- Per mode report: token-query found/not-found, recall-of-planted,
  forbidden appearances, result counts.

## Part 2: production-corpus replay (Questionnaire A2)

Candidate (a) changes only the DISPATCH SHAPE, so it replays over one
baseline replay collection without re-indexing:

- Build the replay collection ONCE in this task (TASK-007 reuses it):
  copy `/home/derek/.dsh/obsidian-mem` markdown notes (read-only source;
  skip `.obsidian-mem/`, `.git/`) into a scratch replay vault preserving
  relative paths; run the real indexer stack over that copy into a fresh
  scratch milvus-lite dbPath (warm model cache); never register or write
  the LIVE vault or the LIVE collection.
- Point a `scripts/eval` harness at the replay server via
  `MEMLITE_JSON` (or an explicit flag): extend `recall-eval.mjs` with a
  `--gate-variant production|prefer-gated|token-bypass` knob in the
  split-rrf dispatch (the eval scripts keep their own dispatch copies by
  settled design) plus a `--vault-path` override so labels resolve
  against the replay vault. Keep the existing
  `--wake-gate`/knob behavior untouched.
- Replay the 17 labeled queries per variant (same session, same
  collection): recall-of-labeled, forbidden total/rate, P@k, plus the
  token-probe row (one coined-token query aimed at a labeled row carrying
  an id-shaped string; if none carries one, append one synthetic query
  row to the run, not to the committed label file).
- Compare against the production-parity baseline row (gate ON at
  4.75/1/62, the shipped shape).

Append both tables + per-variant verdicts to
`docs/research/coined-token-recall-findings.md` §Candidate evaluations
(a). Record explicitly: dispatch-parity re-sweep remains a shipping
prerequisite (deferred follow-up), and note any variant whose behavior on
the replay corpus contradicts the scratch battery.

Definition of Done: both tables in the findings doc, verdict stated per
variant, eval-script extension committed with unit-safe changes (lint +
`pnpm test` green; the eval scripts are not under vitest — run them and
quote output), committed.

Depends on: TASK-004.

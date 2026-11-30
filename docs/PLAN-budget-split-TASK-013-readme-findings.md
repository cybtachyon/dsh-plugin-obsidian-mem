# TASK-013: readme-findings

Document both knobs and record what the split did to findings §14.3.

## Files

- `README.md`
- `docs/research/recall-budget-sizing-findings.md`
- `AGENTS.md`

## Change spec

1. `README.md` Configuration table:
   - Update the `budgets.globalMemoryTokens` row: default = the final
     TASK-001 figure; notes: token budget for the memory a turn start
     injects in one development cycle (pinned `GLOBAL.md` files, the recall
     package, the guidance line); over budget it raises the compaction
     recommendation and never suppresses recall; a new root session starts a
     fresh cycle (and every root registration zeroes the summed counter, so
     with several live roots the meter reads "since the last root
     registration"; 09287ba).
   - Add the `budgets.recallSpendTokens` row: default `40000`; notes: token
     ceiling for all recall injected across every live session (all four
     paths); over it, injections trim to what still fits; a successful
     `memory_dream` run or a host restart zeroes the counters.
2. Findings doc: add `## 16. Budget split (2026-11-30)`: document the
   shipped boundary change (83a9d4c): pre-split, usage exactly at the cap
   still got fresh search recall (the strictly-over flip); now headroom 0
   injects no memory at all, and the strictly-over comparison survives only
   in `isOverGlobalBudget` for the report surfaces. §14.3 steps 1, 2,
   4, 7, and 8 are absorbed by the split (name where each lives: the gate on
   all paths, the per-cycle window, the remedy naming its reset, the
   no-audit meters, the split counters); step 3 was decided inside Budget
   A's over-limit branch (record the shipped trim rule); steps 5 (envelope
   markup charge), 6 (upper bound tied to the live context window), and 9
   (move `measure.py` and `wrapper_overhead.py` into the repo) stay open and
   independent.
3. `AGENTS.md`: the core bullet "The one global memory budget rule" becomes
   the two-budget rule (spend cap `budgets.recallSpendTokens` enforced on
   all four paths; turn-start cycle meter
   `budgets.globalMemoryTokens`, report-only; both share
   `isOverGlobalBudget` and the remedy fragments); the events bullet
   mentioning "the global per-session recall budget" names both windows.

## Definition of Done

- One table row per knob, defaults match the shipped constants; the
  findings §16 records the absorbed and surviving steps; AGENTS.md names
  both budgets; committed with `git commit -- README.md
  docs/research/recall-budget-sizing-findings.md AGENTS.md`.

## Depends

TASK-010, TASK-011, TASK-012 (shipped wording and defaults exist).

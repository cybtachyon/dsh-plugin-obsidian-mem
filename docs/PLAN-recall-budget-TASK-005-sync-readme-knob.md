# TASK-005 — Sync the README knob row

Parent: [PLAN-recall-budget](../PLAN-recall-budget.md)

Depends on: TASK-003.

## Work

1. Update the `budgets.globalMemoryTokens` row in the README knob table
   (currently `1500`) to the new default.
2. Tighten the Notes cell so it names the window the ceiling covers (recall
   injected across live sessions since the last successful dream or host
   restart) instead of implying one session only, and so it stays one
   sentence in the table's existing voice.
3. Check no other README cell restates the old figure
   (`grep -n "1500" README.md`).

## Definition of Done

- The knob table shows the new default and the window wording.
- `grep -n "1500" README.md` prints nothing budget-related.
- `prek run --files README.md PLAN-recall-budget.md` exits 0.
- Committed as docs only (no `src`, no `lib`).

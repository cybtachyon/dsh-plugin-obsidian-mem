# TASK-009 — Design-intent review and the next steps

Parent: [PLAN-recall-budget](../PLAN-recall-budget.md)

Depends on: TASK-008.

## Work

Write the review the request asks for, in a `## Intent review` section of
`docs/research/recall-budget-sizing-findings.md`, then deliver its summary in
the handoff message. It must cover:

1. **What the budget was built to do.** Read the code as shipped and state the
   mechanism precisely: `isOverGlobalBudget` (strictly-over), the live-only
   `turnRecallTokensUsed` counters summed by `SessionRegistry`, the reset on a
   successful dream run or host restart, which recall paths the gate stops
   (turn-start) and which it does not (Read-tool and Think-stream intercepts),
   and the four surfaces that report the same number.
2. **What the new number changes.** Express the new default against each
   quantity the mechanism actually moves: the per-turn-start cap
   (`RECALL_TURN_START_TOKENS` 1200), the measured end-of-session context
   occupancy, the 262,144-token context window, and the measured recall demand
   of a cycle. State plainly which of the budget's two jobs it now serves and
   which it no longer performs.
3. **Additional steps to realize the original design intent.** Concrete,
   implementable options, each with the file or knob it would touch, for
   example: sizing as a fraction of the live context window instead of an
   absolute constant; a per-session ceiling next to the process-global one;
   making the intercept recalls read the gate they currently ignore; charging
   injected characters with the same estimator the chunker uses; replacing the
   stop-everything gate with ranked eviction; resetting the window per dream
   checkpoint; surfacing the ratio, not the raw sum, on the card.
   Order them by how much of the intent each restores per unit of churn, and
   mark which ones are already covered by an existing knob.
4. **Open defects found on the way.** Record any drift discovered between the
   code and its comments or docs (for example the "per-session" wording) as a
   separate list of follow-ups, not silently fixed here.

## Definition of Done

- The section exists in the findings doc, cites files by path, and names no
  number that TASK-001 did not measure.
- Every proposed step is specific enough to become a task file in a later plan
  (file + change + observable effect).
- The handoff message summarizes the review and lists the steps.

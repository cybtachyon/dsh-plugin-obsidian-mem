# TASK-002 — Record the budget decision and its arithmetic

Parent: [PLAN-recall-budget](../PLAN-recall-budget.md)

Depends on: TASK-001, plus the Step 4 questionnaire answers
(sizing metric, sample scope, buffer, rounding).

## Work

1. Transcribe the answered questionnaire into the
   `## Decisions` section of `docs/research/recall-budget-sizing-findings.md`:
   the chosen metric, the chosen sample scope, the buffer percentage, the
   rounding rule, and who chose them.
2. State the arithmetic in one line, for example
   `<average tokens> × <buffer factor> = <new default>`, and add the
   derived per-window context share at the new default
   (`new default / 262,144` context window) so a reader can see the ratio.
3. Note explicitly that the counter the budget gates
   (`SessionRegistry.totalRecallTokensUsed()`) accumulates recall injected
   across every live session since the last successful dream or host restart,
   and that the new default is sized against that window.

## Definition of Done

- The findings doc names exactly one integer as the new default and shows the
  multiplication that produced it.
- No other number in the doc is described as a candidate default.
- Committed alone (docs only).

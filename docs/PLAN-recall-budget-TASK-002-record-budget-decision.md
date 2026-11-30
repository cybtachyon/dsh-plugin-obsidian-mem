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
4. Carry the two corrections TASK-001 reported back into the blueprint's own
   record so the plan and the doc agree:
   - the four zero-injection cycles split two who predate the store's first
     `plugin:obsidian-mem` record (2026-11-12 07:45, written in subagent
     `b6cbc265-dde3-4dfb-a6ce-e03704a23cbc`) and two who are five-message
     single-turn cycles whose turn-start recall never produced a message;
   - the store's population counts are a snapshot, not a constant: the blueprint
     said 980 sessions and the run counted 981 logs (408 depth-0 roots, 573
     subagents). State every population count with its run date, and never cite
     a bare total session count as a fact without one.

## Definition of Done

- The findings doc names exactly one integer as the new default and shows the
  multiplication that produced it.
- No other number in the doc is described as a candidate default.
- The plan's Decisions section and the findings doc's Decisions section agree
  on the population, the exclusions, and the arithmetic.
- Committed alone (docs only).

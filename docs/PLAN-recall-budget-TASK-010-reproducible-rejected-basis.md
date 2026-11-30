# TASK-010 — Make every figure in the sizing doc reproducible

Parent: [PLAN-recall-budget](../PLAN-recall-budget.md)

Depends on: TASK-001, TASK-002. Blocks: TASK-008.

Inserted after TASK-001 by the parent agent on 2026-11-29, from the pre-existing
issues TASK-001 reported.

## Why this task exists

`docs/research/recall-budget-sizing-findings.md` records two rejected sizing
families, provider billing tokens and end-of-session context occupancy, with
figures carried over from the blueprint's exploratory pass (dev-cycle tree mean
50,665,627 and mean occupancy 88,497). Those figures do not re-derive from any
population the probe defines, because the exploratory pass joined session logs
to projection-cache rows with a prefix-tolerant id match (the cache keys many
rows by the bare UUID while the log header id carries the `session-` prefix) and
averaged over all 26 cycles rather than the 21 memory-active ones. A findings
doc that labels a number REJECTED must still be able to produce it.

The probe also excludes only the newest root session from its populations. The
children of that in-flight cycle stay in the per-session subagent populations, so
a later run that catches an injection inside those children prints drifting
subagent statistics.

## Work

1. Settle the spliced-embedded injection policy before recomputing anything.
   The plugin charges every `injectNotice` call the moment it hands the message
   to the agent, whether or not that message later lands as a durable
   `user/message`. The probe currently scores only durable top-level
   `data.source.kind` records, so an injection that survives only inside an
   `agent/inbox/spliced` record's `data.inserted[]` list contributes to no sum.
   Known instance: `session-095eccb5-6007-409e-8164-dc71b5126f31`
   (2026-11-14 21:23) carries five such notices and is scored as a
   zero-injection cycle.
   - Measure the whole store for this shape and report its size: record count,
     charged tokens, and how many cycles change population when they are
     counted.
   - Report both families side by side: the durable-message charge (the number
     TASK-001 shipped) and the charge including spliced-embedded notices.
   - State which one sizes the budget and why. The faithful choice is the one
     matching what the running plugin charges, and the doc must say so in one
     sentence rather than leaving two sums adjacent and unlabeled.
2. In `/home/derek/.dsh/experiments/recall-budget-sizing/measure.py`:
   - Exclude the in-flight root's descendants from every population, not just
     the root itself.
   - Add the two rejected families, computed over the identical
     memory-active completed-cycle population: per-tree sum of
     `tokenUsage.val.totals` (all four buckets) and per-tree sum of
     `contextPressure.val.surfaceTokens`, joined through a prefix-tolerant id
     match between the log header id and the projection-cache filename. Report
     the join coverage (how many roots and children matched) next to each
     figure so the reader sees what the mean is built from.
3. Run the probe twice and prove byte-identical output, as TASK-001 did.
4. Update `docs/research/recall-budget-sizing-findings.md`:
   - Replace the two carried-over REJECTED figures with the reproducible ones,
     keeping the REJECTED label and the reason the family is the wrong unit.
   - State the join coverage honestly, including that the projection cache does
     not hold a row per session.
   - Record the spliced-embedded policy, its measured size, and whether the
     shipped 41,100 stands or moves. If it moves, say so and hand the new figure
     to the parent agent instead of editing a shipped constant.
   - Amend the note about the live-cycle exclusion to say the descendants are
     now excluded too, and mark the §2 narration of the superseded "3 of which
     predate" parenthetical as corrected by commit 5041789.

## Definition of Done

- Two consecutive probe runs are byte-identical and the proof is recorded in the
  doc (timestamps plus a comparison command and its result).
- Every number in the doc is either transcribed from a probe run or explicitly
  labelled as a historical exploratory figure with its non-reproducibility
  stated; no figure is left that a reader cannot regenerate.
- The spliced-embedded question has a written answer with its measured size, and
  the doc states which sum sizes the budget.
- Docs-only repo change plus the out-of-repo probe edit; no `src`, no `lib`.

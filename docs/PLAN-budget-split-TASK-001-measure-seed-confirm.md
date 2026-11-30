# TASK-001: measure-seed-confirm

Replace the derived 3,000 seed for Budget B (`budgets.globalMemoryTokens`)
with a measured figure before the default ships.

## Objective

The 3,000 seed is arithmetic, not measurement: the turn-start channel plus
pinned global memory is 8.0% of the 787,095-token store-wide charge
(`docs/research/recall-budget-sizing-findings.md` §6: turn-start recall 43,135
+ pinned global memory 19,826 = 62,961 = 8.0%; the guidance line adds 2,201),
and 8.0% of the 31,476.50 cycle mean times a 1.25 buffer is 3,147. One added
printout measures that channel per cycle directly and replaces the estimate.

## Files

- `~/.dsh/experiments/recall-budget-sizing/measure.py` (the probe stays
  outside the repo; moving it in is findings §14.3 step 9, out of scope).
- `docs/research/recall-budget-sizing-findings.md` (add one section).

## Change spec

1. Add one printout to `measure.py`: for each completed memory-active
   development cycle (same cycle tree definition the §3 table uses), sum the
   tokens of injections on the Budget B channel, matched by message summary:
   `obsidian-mem: turn-start recall`, `obsidian-mem: pinned global memory`,
   and `obsidian-mem: memory_search guidance`. Print the population table in
   the existing style: n, sum, mean, median, p90, max, plus the channel's
   share of the store-wide charge.
2. Run it twice; the two runs must be byte-identical (repo precedent, §1).
3. Sanity-check the channel totals against §6 (43,135 + 19,826 + 2,201 =
   65,162 over 787,095 = 8.28%); report the delta as log drift since the §1
   run.
4. Compute the final Budget B default from the measured per-cycle figure
   using the Q-SEED recipe recorded below (recommended: mean x 1.25, three
   significant figures, the same recipe that sized Budget A in §11).
5. Record everything as a new section `## 15. Budget split seed confirmation`
   in the findings doc: the script line, both run outputs, the arithmetic,
   and the chosen default. Commit the findings-doc change; the script edit
   lives outside the repo (no commit).

## Definition of Done

- Printout present in `measure.py`; two byte-identical runs captured.
- `## 15` section committed with the final Budget B default named.
- The final default carried forward to TASK-002 (state it in the commit body
  or the plan file).

## Answer (Q-SEED)

Mean x 1.25, three significant figures: apply the Budget A sizing recipe
(§11) to the measured per-cycle turn-start channel mean (approved
2026-11-29).

## Depends

None.

# DSH session-store recall sizing basis and budget decision (PLAN-recall-budget TASK-001 measurement, TASK-002 decision)

Measured quantity: the memory-recall context this plugin injected into DSH
development cycles, charged with the plugin's own estimator. `approxTokens` is
`Math.ceil(text.length / APPROX_CHARS_PER_TOKEN)` with
`APPROX_CHARS_PER_TOKEN = 4` (`packages/core/src/constants.ts:337-341`), and
`injectNotice` returns `blocks.reduce((total, block) => total + approxTokens(block), 0)`
(`packages/events/src/toolkit.ts:199-206`). That charged sum is what
`SessionRegistry.totalRecallTokensUsed()` (`packages/events/src/sessions.ts:511`)
accumulates and what `packages/events/src/turnStart.ts:158` compares against the
`GLOBAL_MEMORY_TOKENS` ceiling (`packages/core/src/constants.ts:277`) through
`isOverGlobalBudget`. The gate sums the counter across every live session in the
process, so the unit measured here is one development cycle: a `delegationDepth`
0 root session plus the subagents whose header `parentSession` names it.

§1 through §10 record the measurement. §11 records the TASK-002 decision the
measurement carries: the answered questionnaire, the arithmetic line, and the
one new default, 41,100 tokens.

## 1. Sources, script, and reproduction

Read-only sources, both outside the repo:

- `~/.dsh/sessions/<flattened-cwd>/<session-id>/session.v4.jsonl.zstd`: the
  append-only session log. Its first record is the header carrying `id`, `cwd`,
  `delegationDepth`, `origin`, and `parentSession`. Every injection is a message
  record whose `data.source.kind` is `plugin:obsidian-mem`; its
  `data.content` text blocks carry the charged text and `data.source.summary`
  names the recall path that produced it.
- `~/.dsh/storages/session_projcache/sessions/<session-id>.json`: the persisted
  projection cache, holding `record.rows.tokenUsage.val.totals`,
  `record.rows.sessionStats.val`, and
  `record.rows.contextPressure.val.surfaceTokens`. Read only for the rejected
  families in §9; the probe script never opens it.

Probe script, kept outside the repo because the repo carries no throwaway
analysis tooling:

- `/home/derek/.dsh/experiments/recall-budget-sizing/measure.py`

Run from that directory:

```
python3 measure.py          # this repo's cwd, the sizing scope
python3 measure.py --all    # every cwd in the store
```

Its four raw outputs on the run date are `run1.txt`, `run2.txt` (repo scope) and
`all1.txt`, `all2.txt` (store scope) in that same directory. Every table below is
transcribed from them with no hand-edited value.

Run date 2026-11-29 (America/Los_Angeles), against a store of 981 session logs.
Reproduction: two consecutive runs of `python3 measure.py` printed byte-identical
output (both 3,996 bytes, md5 `47c56cca4d63a36cb8ec73a62ff99111`, at 20:35:47
and 20:35:56; `cmp` clean, `diff` empty). Two consecutive runs of
`python3 measure.py --all` printed byte-identical output (md5
`1e099222279b7ddad52c964b052cd201` for both; `cmp` clean). All four runs report
the same 981 scanned logs.

Newest root session excluded: `session-15972883-4dd9-44a2-9945-c241b82d5f6a`,
created 2026-11-29 20:18, still running at run time, 4,959 charged tokens
recorded so far. It is the newest depth-0 session both in this repo's cwd and in
the whole store, so the same session is the excluded one in both scope groups.
Its injected total grows between runs, which is why the script keeps it out of
every population, mean, and tree.

Statistics as the script computes them: `n` counts sessions (not injections),
`sum` is the charge total, `mean` is arithmetic, `median` is
`statistics.median`, and `p90` is the nearest-rank value at index
`min(n - 1, int(n * 0.9))` of the sorted list.

## 2. Population counts

| population | this repo's cwd | every cwd (`--all`) |
| --- | --- | --- |
| session logs scanned | 981 | 981 |
| sessions in scope | 236 | 981 |
| depth-0 roots in scope | 26 | 408 |
| subagent sessions in scope | 210 | 573 |
| sessions carrying at least one injection | 187 | 213 |
| completed cycles (roots minus the live root) | 25 | 407 |
| completed cycles with at least one injection | 21 | 36 |
| completed cycles with no injection | 4 | 371 |

The four zero-injection cycles in this repo's cwd started 2026-11-11 23:09,
2026-11-11 23:10, 2026-11-14 21:23, and 2026-11-29 15:37. On the store side, the
earliest `plugin:obsidian-mem` record found in any log is dated 2026-11-12
07:45:10 (the record `time` field) and sits in the depth-1 session
`b6cbc265-dde3-4dfb-a6ce-e03704a23cbc` of this cwd, a subagent of the root that
started 2026-11-12 01:15; that root carries 0 tokens of its own, so its tree's
398 tokens are the store's first injections. The earliest root session charged by
its own injections started 2026-11-12 10:57. Either anchor leaves two of the four
zero-injection cycles before it and two after; the blueprint's parenthetical
"3 of which predate the plugin's first injection in this store (2026-11-12
10:57)" counts one cycle more than the `createdAt` and record `time` values
support.

The blueprint recorded a store of 980 sessions (408 roots, 572 subagents). The
store has since grown one subagent; the root count is unchanged.

## 3. Injected tokens per development cycle (this repo's cwd)

Tree = the root plus its subagents. Completed cycles only, live root excluded.

| population | n | sum | mean | median | p90 | max |
| --- | --- | --- | --- | --- | --- | --- |
| cycle, every completed cycle | 25 | 689,966 | 27,598.64 | 28,355.0 | 60,227 | 86,506 |
| cycle, memory-active cycles only | 21 | 689,966 | 32,855.52 | 31,778.0 | 60,227 | 86,506 |

Both sums are 689,966 because the four cycles the memory-active filter drops
carry 0 tokens each; only the mean moves.

## 4. Injected tokens per session (this repo's cwd)

| population | n | sum | mean | median | p90 | max |
| --- | --- | --- | --- | --- | --- | --- |
| root session, every completed cycle | 25 | 220,246 | 8,809.84 | 10,000.0 | 15,367 | 21,237 |
| root session, memory-active only | 20 | 220,246 | 11,012.30 | 10,415.5 | 20,397 | 21,237 |
| subagent session, every completed cycle | 210 | 469,720 | 2,236.76 | 2,112.0 | 4,688 | 7,035 |
| subagent session, memory-active only | 166 | 469,720 | 2,829.64 | 2,357.5 | 4,850 | 7,035 |

Roots contribute 220,246 and subagents 469,720 of the 689,966 cycle total. The
memory-active root population is n=20 while the memory-active cycle population is
n=21: one cycle's tokens sit entirely in its subagents, the 2026-11-12 01:15
cycle (root 0, tree 398).

## 5. Cycle detail (this repo's cwd, newest first, live root excluded)

`subs` counts the root's subagent sessions, `cycle` is the tree charge, `root`
is the root session's own charge, and `msgs` counts injected messages in the
tree. Dates are the header `createdAt` in local time.

| started | subs | cycle | root | msgs |
| --- | --- | --- | --- | --- |
| 2026-11-29 17:36 | 7 | 19,362 | 10,327 | 44 |
| 2026-11-29 15:41 | 7 | 16,735 | 10,000 | 32 |
| 2026-11-29 15:37 | 0 | 0 | 0 | 0 |
| 2026-11-15 03:34 | 6 | 14,069 | 7,478 | 34 |
| 2026-11-15 01:50 | 12 | 28,355 | 10,674 | 59 |
| 2026-11-14 21:27 | 11 | 33,114 | 10,504 | 69 |
| 2026-11-14 21:23 | 0 | 0 | 0 | 0 |
| 2026-11-14 19:07 | 13 | 31,778 | 12,815 | 62 |
| 2026-11-14 17:50 | 8 | 25,523 | 10,250 | 59 |
| 2026-11-13 23:29 | 16 | 43,788 | 12,980 | 98 |
| 2026-11-13 20:19 | 12 | 37,641 | 15,367 | 75 |
| 2026-11-13 20:14 | 0 | 2,643 | 2,643 | 9 |
| 2026-11-13 19:28 | 6 | 6,614 | 6,614 | 16 |
| 2026-11-13 16:33 | 13 | 37,430 | 13,823 | 87 |
| 2026-11-13 04:16 | 14 | 48,555 | 20,397 | 106 |
| 2026-11-13 03:18 | 4 | 31,038 | 14,908 | 63 |
| 2026-11-12 23:06 | 13 | 86,506 | 21,237 | 185 |
| 2026-11-12 22:13 | 9 | 43,753 | 7,364 | 84 |
| 2026-11-12 20:06 | 12 | 60,227 | 15,159 | 120 |
| 2026-11-12 17:42 | 18 | 85,807 | 6,865 | 168 |
| 2026-11-12 12:05 | 7 | 35,190 | 9,401 | 72 |
| 2026-11-12 10:57 | 0 | 1,440 | 1,440 | 5 |
| 2026-11-12 01:15 | 21 | 398 | 0 | 3 |
| 2026-11-11 23:10 | 0 | 0 | 0 | 0 |
| 2026-11-11 23:09 | 0 | 0 | 0 | 0 |

## 6. Charging by recall path

The script folds the per-path counters inside the scan loop, before any scope
filter, so this table is store-wide in both runs and its rows are identical in
the repo-scope and `--all` outputs.

| recall path | tokens | share | messages |
| --- | --- | --- | --- |
| Think-stream intercept | 506,198 | 64.3% | 966 |
| Read-tool intercept | 203,326 | 25.8% | 383 |
| Turn-start recall | 43,135 | 5.5% | 128 |
| Pinned global memory | 19,826 | 2.5% | 47 |
| Turn-end reminder (removed TASK-010) | 4,992 | 0.6% | 16 |
| Budget-spent notice (removed TASK-010) | 3,911 | 0.5% | 50 |
| Provision notice / other | 3,506 | 0.4% | 2 |
| memory_search guidance | 2,201 | 0.3% | 50 |
| total across every session scanned | 787,095 | 100.0% | 1,642 |

The message total is the sum of the rows; the script prints the token total
directly. "Provision notice / other" is the script's fallback bucket: it catches
the provision notice plus any injection whose `summary` matches none of the
named labels.

Arithmetic check across sections: the 787,095 store-wide charge exceeds the
782,136 sum over completed cycle trees (§7) by 4,959, exactly the excluded live
root's charge so far. Its one subagent carried none.

## 7. Every cwd in the store (`--all`)

| population | n | sum | mean | median | p90 | max |
| --- | --- | --- | --- | --- | --- | --- |
| cycle, every completed cycle | 407 | 782,136 | 1,921.71 | 0.0 | 0 | 86,506 |
| cycle, memory-active cycles only | 36 | 782,136 | 21,726.00 | 15,402.0 | 48,555 | 86,506 |
| root session, every completed cycle | 407 | 291,259 | 715.62 | 0.0 | 0 | 21,237 |
| root session, memory-active only | 35 | 291,259 | 8,321.69 | 7,478.0 | 15,159 | 21,237 |
| subagent session, every completed cycle | 573 | 490,877 | 856.68 | 0.0 | 3,059 | 7,035 |
| subagent session, memory-active only | 177 | 490,877 | 2,773.32 | 2,325.0 | 4,840 | 7,035 |

371 of the 407 completed cycles received no injection at all, which is what the
median 0 and p90 0 rows carry. The `--all` run prints a per-cycle detail listing
of 407 rows; 371 of them are all-zero. The 36 non-zero rows, newest first:

| started | subs | cycle | root | msgs |
| --- | --- | --- | --- | --- |
| 2026-11-29 19:36 | 5 | 3,469 | 3,469 | 1 |
| 2026-11-29 17:36 | 7 | 19,362 | 10,327 | 44 |
| 2026-11-29 15:41 | 7 | 16,735 | 10,000 | 32 |
| 2026-11-27 19:08 | 0 | 5,605 | 5,605 | 11 |
| 2026-11-27 17:05 | 0 | 3,571 | 3,571 | 8 |
| 2026-11-24 14:38 | 0 | 3,258 | 3,258 | 8 |
| 2026-11-21 14:58 | 0 | 3,120 | 3,120 | 8 |
| 2026-11-16 17:05 | 6 | 21,347 | 12,586 | 42 |
| 2026-11-16 01:09 | 7 | 22,251 | 10,929 | 38 |
| 2026-11-15 22:05 | 0 | 3,985 | 3,985 | 7 |
| 2026-11-15 18:01 | 4 | 9,497 | 8,423 | 17 |
| 2026-11-15 03:34 | 6 | 14,069 | 7,478 | 34 |
| 2026-11-15 01:50 | 12 | 28,355 | 10,674 | 59 |
| 2026-11-14 21:27 | 11 | 33,114 | 10,504 | 69 |
| 2026-11-14 19:07 | 13 | 31,778 | 12,815 | 62 |
| 2026-11-14 17:50 | 8 | 25,523 | 10,250 | 59 |
| 2026-11-14 15:25 | 0 | 3,033 | 3,033 | 8 |
| 2026-11-14 15:17 | 0 | 3,008 | 3,008 | 8 |
| 2026-11-13 23:29 | 16 | 43,788 | 12,980 | 98 |
| 2026-11-13 20:19 | 12 | 37,641 | 15,367 | 75 |
| 2026-11-13 20:14 | 0 | 2,643 | 2,643 | 9 |
| 2026-11-13 19:28 | 6 | 6,614 | 6,614 | 16 |
| 2026-11-13 16:33 | 13 | 37,430 | 13,823 | 87 |
| 2026-11-13 04:16 | 14 | 48,555 | 20,397 | 106 |
| 2026-11-13 03:18 | 4 | 31,038 | 14,908 | 63 |
| 2026-11-12 23:06 | 13 | 86,506 | 21,237 | 185 |
| 2026-11-12 22:13 | 9 | 43,753 | 7,364 | 84 |
| 2026-11-12 21:37 | 0 | 2,858 | 2,858 | 9 |
| 2026-11-12 21:08 | 0 | 3,205 | 3,205 | 7 |
| 2026-11-12 20:06 | 12 | 60,227 | 15,159 | 120 |
| 2026-11-12 20:02 | 0 | 855 | 855 | 2 |
| 2026-11-12 17:42 | 18 | 85,807 | 6,865 | 168 |
| 2026-11-12 12:52 | 0 | 3,108 | 3,108 | 6 |
| 2026-11-12 12:05 | 7 | 35,190 | 9,401 | 72 |
| 2026-11-12 10:57 | 0 | 1,440 | 1,440 | 5 |
| 2026-11-12 01:15 | 21 | 398 | 0 | 3 |

The 21 memory-active cycles of this repo's cwd (§3) are 21 of these 36; the
other 15 rows are cycles in other cwds, and they carry the
782,136 minus 689,966 = 92,170 token remainder.

## 8. Buffered sizing lines the script prints

Printed output from the 2026-11-29 run. §11 records the line the decision
took; the remaining lines are ladder output kept for reproducibility, not
candidate defaults.

Repo scope (`python3 measure.py`):

```
size at +25% buffer: 32,855.52 x 1.25 = 41,069.405 -> three significant figures 41,100 (15.7% of a 262,144 context window)
size at +50% buffer: 32,855.52 x 1.5 = 49,283.286 -> three significant figures 49,300 (18.8% of a 262,144 context window)
size at +100% buffer: 32,855.52 x 2.0 = 65,711.048 -> three significant figures 65,700 (25.1% of a 262,144 context window)
alternative, every completed cycle: 27,598.64 x 1.25 = 34,498.300 -> 34,500
```

Store scope (`python3 measure.py --all`):

```
size at +25% buffer: 21,726.00 x 1.25 = 27,157.500 -> three significant figures 27,200 (10.4% of a 262,144 context window)
size at +50% buffer: 21,726.00 x 1.5 = 32,589.000 -> three significant figures 32,600 (12.4% of a 262,144 context window)
size at +100% buffer: 21,726.00 x 2.0 = 43,452.000 -> three significant figures 43,500 (16.6% of a 262,144 context window)
alternative, every completed cycle: 1,921.71 x 1.25 = 2,402.138 -> 2,400
```

## 9. Rejected units, recorded for the record

Two other token families are durable in the session store, and both are the
wrong unit for a recall-injection ceiling. They are recorded here as REJECTED,
not as inputs to TASK-002.

- REJECTED, provider billing tokens: `record.rows.tokenUsage.val.totals`, the
  sum of `uncachedInputTokens`, `outputTokens`, `cacheReadTokens`, and
  `cacheWriteTokens`, in
  `~/.dsh/storages/session_projcache/sessions/<session-id>.json`. The blueprint
  recorded this repo's dev-cycle tree mean as 50,665,627 tokens.
- REJECTED, end-of-session context occupancy:
  `record.rows.contextPressure.val.surfaceTokens` in the same files. The
  blueprint recorded a mean of 88,497 tokens.

Why they differ from the measured quantity: the billing totals accumulate every
billed request attempt, so a cycle that re-sends a 100k context over 100 steps
reports millions of tokens of which memory context is a sliver; context
occupancy counts the whole surface at the last sample, system prompt,
transcript, tool results and injected memory together; and the budget gates only
the memory text this plugin injected, counted once at injection. The measured
injected mean is 32,855.52 per memory-active cycle against a 50,665,627 billing
mean, a factor of roughly 1,542.

Neither rejected figure is reproducible from this probe, which never opens the
projection cache. A 2026-11-29 re-derivation joined the projection-cache rows
through the session index the script can also write
(`python3 measure.py --json sessions.json`). Summing the four `tokenUsage`
totals across each root and its subagents, over the same 21 memory-active
completed cycles in this cwd, that pass read mean 46,064,238, median 26,936,977,
max 261,184,355. The recorded 50,665,627 did not reappear under any grouping
tried: tree, root-only, child-only, and per-session means, each with and without
the live cycle, filtered to every completed cycle and to memory-active cycles,
over both the repo and the all-cwd scope groups (28 candidate means, closest
46,064,238). Over `contextPressure.val.surfaceTokens` the same pass read mean
77,414 over the 209 subagents of this repo's completed cycles, and mean 770,453
summed across the members of each of the 21 memory-active cycle trees. The
recorded 88,497 did not reappear in those 28 groupings either (closest 77,414).
§10 names the structural cause: most root sessions carry no projection-cache row
in this store, so a tree-level figure in that family is a subagent-weighted sum
whose value depends on how a pass treats the missing rows. Both figures stand in
this doc as rejected units, not as reproducible measurements.

## 10. Coverage caveats

- Projection-cache coverage is asymmetric. The cache directory holds 984 files
  for 981 scanned logs, and only 595 of those 981 sessions carry a row file: all
  573 subagents, but 22 of 408 depth-0 roots. Of those 22 root rows only 13
  report non-zero billing, and they sit in cwd
  `/home/derek/.dsh/obsidian-mem-db` (12) or carry no header `cwd` (10). In this
  repo's cwd the split is 0 of 26 roots and 210 of 210 subagents. The
  injected-token family in §3 through §7 is the only family measurable for every
  session; the two rejected families are not.
- The exclusion rule drops the newest root session only. Its subagents stay in
  the per-session subagent populations of §4 and §7. In this snapshot that is one
  session, created 2026-11-29 20:34, carrying 0 charged tokens, so no sum or mean
  in this doc is affected. A later run that catches an injection inside the live
  cycle's subagents would print subagent populations that include a still-growing
  session.
- The recall-path table (§6) is store-wide by construction: the script folds its
  path counters before scope filtering, so `--cwd` cannot narrow it.
- The store is a snapshot. A later run reads a larger population and the same two
  commands print different sums; only consecutive runs, minutes apart as here,
  reproduce byte-for-byte. The run date and the excluded live session id above
  identify this snapshot.

## 11. Decisions (questionnaire answered 2026-11-29, recorded by TASK-002)

Recorded from the Step 4 questionnaire the plan's human user answered on
2026-11-29. This section and the `## Decisions` section of
[PLAN-recall-budget.md](../../PLAN-recall-budget.md) state the same
population, exclusions, buffer, rounding, and arithmetic.

**Metric.** The answered question, quoted: "It should match the average of
what it actually measures: injected global memory context." The sizing basis
is the quantity §1 defines: the plugin's own charge (`approxTokens` =
`ceil(chars / 4)`, `packages/core/src/constants.ts`, applied per injected
block by `injectNotice`, `packages/events/src/toolkit.ts:199-206`), replayed
from the durable `plugin:obsidian-mem` messages. The provider billing and
context-occupancy families of §9 are the rejected units, not inputs.

**Sample.** One development cycle = a depth-0 root plus the subagents whose
header `parentSession` names it, summed: the shape
`SessionRegistry.totalRecallTokensUsed()` sums. Population: the 21
completed, memory-active cycles in `/home/derek/src/dsh-plugin-obsidian-mem`
(§3; store snapshot 981 logs, 408 depth-0 roots, 573 subagents; run date
2026-11-29, the §1 run, a snapshot not a constant). Exclusions: the newest
root, in flight at run time, named in §1, and the four zero-injection cycles
dated in §2. Of the four, 2026-11-11 23:09 and 2026-11-11 23:10 predate the
store's first `plugin:obsidian-mem` record (2026-11-12 07:45:10, written in
subagent `b6cbc265-dde3-4dfb-a6ce-e03704a23cbc`). The two after it received
no durable recall message: 2026-11-14 21:23 is a five-message single-turn
cycle whose turn-start recall spliced five notices into the agent inbox and
persisted none as message records, the starved-ceiling failure this plan
exists to fix, and 2026-11-29 15:37 is a three-record session that never
opened a turn. That split is the 2026-11-29 read of the four session logs
(header plus record types, `zstd -dc`), and it refines the plan's original
pairing of "five-message single-turn" with both post-plugin exclusions; the
excluded four are the same four cycles §2 names.

**Buffer and rounding.** +25%, then three significant figures.

**Arithmetic, one line.** `689,966 / 21 = 32,855.52` injected tokens per
memory-active completed development cycle; `32,855.52 × 1.25 = 41,069.405`;
three significant figures: **41,100 tokens**. Derived context share:
41,100 / 262,144 = 15.7% of the context window; the outgoing default 1,500
was 0.57%. 41,100 is the one new default this doc names and the integer
TASK-003 ships. The §8 conservative alternative, `27,598.64 × 1.25 =
34,498.300` rounded to 34,500, is recorded and not shipped.

**The window that is sized.** The budget gates
`SessionRegistry.totalRecallTokensUsed()`
(`packages/events/src/sessions.ts:511`), the sum of the live per-session
`turnRecallTokensUsed` counters over every session in the process. Those
counters carry all recall injected since the last zeroing: a successful
`memory_dream` run resets them (the orchestrator's `onRunSucceeded` seam
calls `resetRecallUsage`, `packages/service/src/service.ts:1470`), and
host restart starts them at zero because they are never persisted. 41,100
is therefore sized against that window: one completed development cycle's
injected total plus 25%, summed across every live session, not a
per-session allowance. `packages/events/src/turnStart.ts:158` is the one
reader that acts on the ceiling, suppressing fresh turn-start recall while
`isOverGlobalBudget` answers strictly over; the audit budget report, the
dream plan text, and the client meter restate the same comparison, and the
Read-tool intercept (`packages/events/src/readIntercept.ts:215`) and
Think-stream intercept (`packages/events/src/thinkIntercept.ts:344`) add to
the counters without consulting the gate at all.

**Wording.** Plan Decision 5 is accepted here: the constant comment and the
README row carry "per-session" drift against the process-global counter
just described; TASK-003 and TASK-005 correct them.

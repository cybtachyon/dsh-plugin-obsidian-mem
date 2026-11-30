# DSH session-store recall sizing basis and budget decision (PLAN-recall-budget TASK-001 measurement, TASK-002 decision, TASK-010 reproduction; PLAN-budget-split TASK-001 seed confirmation)

Measured quantity: the memory-recall context this plugin injected into DSH
development cycles, charged with the plugin's own estimator. `approxTokens` is
`Math.ceil(text.length / APPROX_CHARS_PER_TOKEN)` with
`APPROX_CHARS_PER_TOKEN = 4` (`packages/core/src/constants.ts:347-351`), and
`injectNotice` returns `blocks.reduce((total, block) => total + approxTokens(block), 0)`
(`packages/events/src/toolkit.ts:199-206`). That charged sum is what
`SessionRegistry.totalRecallTokensUsed()` (`packages/events/src/sessions.ts:511`)
accumulates and what `packages/events/src/turnStart.ts:158` compares against the
`GLOBAL_MEMORY_TOKENS` ceiling (`packages/core/src/constants.ts:287`) through
`isOverGlobalBudget`. The gate sums the counter across every live session in the
process, so the unit measured here is one development cycle: a `delegationDepth`
0 root session plus the subagents whose header `parentSession` names it. That
comparison is the pre-split arrangement this document describes through §14; §16
records the two-budget split that replaced it and how that gate became headroom
arithmetic.

§1 through §10 record the measurement. §11 records the TASK-002 decision the
measurement carries: the answered questionnaire, the arithmetic line, and the
41,100 that section computed from the durable-only charge. §12 records the
TASK-010 reproduction: the spliced-embedded charging policy and its measured
size, the sizing families side by side, the reproducible figures for the two
rejected units, and the corrected projection-cache join coverage. §13 records the
value that shipped, 39,300, and why §12's recommendation to keep 41,100 was
overruled. §14 reviews the shipped change against the design intent of the
budget and lists the follow-up steps in priority order. §15, added under the
follow-on plan PLAN-budget-split, measures the turn-start channel directly and
replaces that plan's 3,000 Budget B seed with the measured default 2,860. §16
records what PLAN-budget-split shipped: the two knobs with their windows and
consequences, the boundary behavior change at headroom 0, and which §14.3 steps
the split absorbed, decided, or left open.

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
  `record.rows.contextPressure.val.surfaceTokens`. Since TASK-010 the probe
  reads it, through a prefix-tolerant id join, for the rejected families in
  §9 and §12.

Probe script, kept outside the repo because the repo carries no throwaway
analysis tooling:

- `/home/derek/.dsh/experiments/recall-budget-sizing/measure.py`

Run from that directory:

```
python3 measure.py          # this repo's cwd, the sizing scope
python3 measure.py --all    # every cwd in the store
```

The TASK-001 raw outputs are `run1.txt`, `run2.txt` (repo scope) and
`all1.txt`, `all2.txt` (store scope) in that same directory; §2 through §8 are
transcribed from them with no hand-edited value. The TASK-010 raw outputs are
`run3.txt`, `run4.txt` (repo scope) and `all3.txt`, `all4.txt` (store scope),
produced by the probe after the TASK-010 edits (a durable-versus-spliced
charging policy, descendant exclusion, and the projection-cache rejected
families); §12 is transcribed from them. Because the probe changed shape, the
TASK-010 outputs are not byte-comparable with the TASK-001 ones; byte-identity
is proven within each pair.

Run date 2026-11-29 (America/Los_Angeles), against a store of 981 session logs.
Reproduction: two consecutive runs of `python3 measure.py` printed byte-identical
output (both 3,996 bytes, md5 `47c56cca4d63a36cb8ec73a62ff99111`, at 20:35:47
and 20:35:56; `cmp` clean, `diff` empty). Two consecutive runs of
`python3 measure.py --all` printed byte-identical output (md5
`1e099222279b7ddad52c964b052cd201` for both; `cmp` clean). All four runs report
the same 981 scanned logs.

TASK-010 reproduction, same day 21:45 against a store of 987 session logs (the
six added logs are all descendants of the in-flight root and sit in no
population). Two consecutive runs of `python3 measure.py` printed byte-identical
output (both 7,589 bytes, md5 `e87f7ac1dfffe79bedb8907377904b52`, at 21:45:27
and 21:45:29; `cmp` clean). Two consecutive runs of `python3 measure.py --all`
printed byte-identical output (both 46,672 bytes, md5
`214409997e5b65a236d7a859f51e6048`, at 21:45:31 and 21:45:34; `cmp` clean). All
four TASK-010 runs report the same 987 scanned logs.

Newest root session excluded: `session-15972883-4dd9-44a2-9945-c241b82d5f6a`,
created 2026-11-29 20:18, still running at run time, 4,959 charged tokens
recorded so far. It is the newest depth-0 session both in this repo's cwd and in
the whole store, so the same session is the excluded one in both scope groups.
Its injected total grows between runs, which is why the script keeps it out of
every population, mean, and tree. Since TASK-010 the script keeps out the whole
in-flight cycle: it walks `parentSession` descendants transitively and drops
them from every population as well; `run3.txt` reports 7 descendant sessions
excluded on the 21:45 snapshot (at the 20:35 snapshot the root had the one
20:34 subagent §10 names).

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
support. That parenthetical was superseded by commit 5041789, which split the
four zero-injection cycles four ways in the plan's `Decisions` section (2
zero-turn stubs, 1 pre-anchor cycle, 1 post-anchor cycle whose turn died across
five LLM retry cycles) and handed its spliced-embedded exception to TASK-010,
settled in §12.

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

Printed output from the TASK-001 probe (2026-11-29 20:35 runs, `run1.txt` and
`all1.txt`). §11 records the line the decision took; the remaining lines are
ladder output kept for reproducibility, not candidate defaults. The extended
TASK-010 probe prints the durable+spliced ladder of §12 and keeps the durable
basis as one printed line (`superseded durable-only basis: n=21, mean
32,855.52 x 1.25 = 41,069.405 -> 41,100`).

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
not as inputs to TASK-002. Since TASK-010 the probe computes both, over the
identical memory-active completed-cycle population and with the join coverage
printed beside each figure, so every figure below reproduces from `run3.txt`
(§12).

- REJECTED, provider billing tokens: `record.rows.tokenUsage.val.totals`, the
  sum of `uncachedInputTokens`, `outputTokens`, `cacheReadTokens`, and
  `cacheWriteTokens`, in
  `~/.dsh/storages/session_projcache/sessions/<session-id>.json`. Per-tree sum
  over the 22 memory-active completed cycles in this cwd: mean 59,818,448.18,
  median 48,394,972.0, p90 97,548,322, max 292,115,381 (join coverage: roots
  22/22, children 209/209). The blueprint recorded this repo's dev-cycle tree
  mean as 50,665,627 tokens, a historical exploratory figure no grouping
  reproduces.
- REJECTED, end-of-session context occupancy:
  `record.rows.contextPressure.val.surfaceTokens` in the same files. Per-tree
  sum over the same 22 cycles and join: mean 837,234.27, median 680,160.5,
  p90 1,462,996, max 2,465,737. The blueprint recorded a mean of 88,497
  tokens, a historical exploratory figure no grouping reproduces.

Why they differ from the measured quantity: the billing totals accumulate every
billed request attempt, so a cycle that re-sends a 100k context over 100 steps
reports millions of tokens of which memory context is a sliver; context
occupancy counts the whole surface at the last sample, system prompt,
transcript, tool results and injected memory together; and the budget gates only
the memory text this plugin injected, counted once at injection. The measured
injected mean is 31,476.50 per memory-active cycle (§12; the TASK-001
durable-only mean was 32,855.52) against a 59,818,448.18 billing mean, a factor
of roughly 1,900.

The blueprint figures above, and the 2026-11-29 exploratory re-derivation
(billing tree mean 46,064,238, median 26,936,977, max 261,184,355; occupancy
per-subagent mean 77,414 and per-tree sum 770,453; neither blueprint figure
reappeared under any of the 28 groupings that pass tried), stand here as
historical exploratory figures with their non-reproducibility stated. That
pass, and §10 as first written, also reported that most root sessions carry no
projection-cache row in this store. §12's prefix-tolerant join shows that was a
join artifact: with the `session-` prefix stripped on both sides, the cache
holds a row for every scanned log, and the two rejected families are
measurable for every completed cycle.

## 10. Coverage caveats

- Projection-cache coverage was first measured with a filename-to-header-id
   match that did not strip the `session-` prefix on both sides (cache
   filenames carry it for root sessions and not for subagents), which produced
   the "22 of 408 depth-0 roots" and "0 of 26 roots" lines as written. §12's
   prefix-tolerant join supersedes them: the 990 cache files cover every one of
   the 987 scanned logs on the 21:45 snapshot (1-to-1 by bare id, 3
   session-prefixed rows orphan no log), and this repo's 26 roots all carry
   rows. Four root rows report zero billing (the four zero-injection cycles;
   `session-095eccb5` still reports 9,581 `surfaceTokens`). The injected-token
   family in §3 through §7 remains the family measurable with a non-zero value
   for every memory-active session; the two rejected families are measurable
   for every completed cycle yet stay REJECTED for the wrong-unit reason in §9.
- The exclusion rule as run for §2 through §7 drops the newest root session
   only; its subagents stay in the per-session subagent populations of §4 and
   §7. In the 20:35 snapshot that is one session, created 2026-11-29 20:34,
   carrying 0 charged tokens, so no sum or mean in those tables is affected.
   TASK-010 amended the rule: the probe now drops the in-flight root's
   transitive `parentSession` descendants from every population too
   (`run3.txt`: 7 descendants excluded), so subagent populations and rejected-
   family joins cannot print a still-growing session.
- The recall-path table (§6) is store-wide by construction: the script folds its
  path counters before scope filtering, so `--cwd` cannot narrow it.
- The store is a snapshot. A later run reads a larger population and the same two
  commands print different sums; only consecutive runs, minutes apart as here,
  reproduce byte-for-byte. The run date and the excluded live session id above
  identify this snapshot.

## 11. Decisions (questionnaire answered 2026-11-29, recorded by TASK-002)

Recorded from the Step 4 questionnaire the plan's human user answered on
2026-11-29. The plan blueprint carried a matching `## Decisions` section and was
retired with its task files at plan close, so this section is the surviving
record of the population, exclusions, buffer, rounding, and arithmetic; the
blueprint's history is `git log --diff-filter=D --name-only -- PLAN-recall-budget.md`.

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
excluded four are the same four cycles §2 names. §12's charging policy moves
that last cycle into the population (22 memory-active cycles, and the
one-sided 21-cycle description above is the decision record as answered).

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

## 12. TASK-010 reproduction: spliced-embedded policy and probe-derived rejected figures

Transcribed from `run3.txt` and `all4.txt` (21:45 snapshot; the byte-identity
proof in §1 pins the snapshot every figure here comes from). This section
settles which sum sizes the budget, records the spliced-embedded family's
measured size, restates §9's rejected figures as probe output, and states the
corrected projection-cache join coverage.

**Record forms.** The store's 1,661 durable top-level `plugin:obsidian-mem`
records are all `user/message`: no other record type carries a top-level
plugin source, so no `agent/inbox/spliced` or `tool/result` echo can
double-count one at the top level (this widens the earlier 40-session sample
of 193 records to the whole store). The same notice can appear a second time
in nested form, as an entry of an `agent/inbox/spliced` record's
`data.inserted[]` list, carrying the notice's own message id, `source`, and
content blocks. The store holds 1,685 such spliced-form notices in 222
sessions, 805,446 charged tokens (`run3.txt` record-forms block). In a
healthy session the two forms log the same injections twice: root
`session-7f0c6550` has 26 durable notices and 26 spliced entries with an
identical message-id intersection. Adding the spliced form to the durable sum
would therefore double-count every injection.

**What the running plugin charges.** `injectNotice`
(`packages/events/src/toolkit.ts:199-206`) calls `agent.inject(...)` first and
then returns the `approxTokens` block sum; the flows add that return value to
the session counter immediately (`packages/events/src/turnStart.ts:183-193`:
`injectedTokens += injectNotice(...)`, then
`registry.addRecallTokens(sessionId, injectedTokens)`;
`packages/events/src/sessions.ts:499-501`). The charge lands the moment the
message is handed to the agent, whether or not any durable `user/message`
record is ever persisted for it. The durable-only replay misses exactly the
notices of a session that persisted none: `session-095eccb5-6007-409e-8164-dc71b5126f31`
(2026-11-14 21:23) survives only as spliced records holding five notices,
1,566 charged tokens, and the durable replay scores the cycle as
zero-injection.

**Policy (the written answer).** Charge every injection once, as the union of
the durable and spliced forms keyed by message id (the printed
"durable+spliced" family). That is the family matching what the running
plugin charges at hand-off; the durable-only family (TASK-001's basis, the
one that shipped 41,100) undercounts the spliced-only leftovers. The union's
only additions over durable are those leftovers: notices that exist in no
durable record.

**Measured size.** In this repo's cwd, three completed-cycle trees carry
spliced-only notices: `session-095eccb5` 1,566 (five notices, the cycle joins
the population), root `session-46361e57` +370, root `session-f7c0dd83` +581,
together +2,517 tokens; one cycle changes population. Store-wide
(`all4.txt`): nine sessions carry spliced-only notices, nine completed-cycle
trees grow by +7,194 tokens, and seven cycles newly join the memory-active
population (`session-6e62bce9`, `session-aafd64fa`, `session-095eccb5`, and
the four dream-lineage roots `dream-9932f5a6`, `dream-2215fb15`,
`dream-49501858`, `dream-d2d46e0c`, each holding spliced-only notices).

**The two families side by side (this repo's cwd, completed cycles,
memory-active only).**

| basis | n | sum | mean | mean x 1.25 | 3 sig figs | distance from 41,100 |
| --- | --- | --- | --- | --- | --- | --- |
| durable (TASK-001 basis; shipped 41,100) | 21 | 689,966 | 32,855.52 | 41,069.405 | 41,100 | - |
| durable+spliced union (faithful charge) | 22 | 692,483 | 31,476.50 | 39,345.625 | 39,300 | -4.38% |

The durable row re-derives unchanged from `run3.txt`, so the shipped integer
stays transcribable from the current probe (printed as
`superseded durable-only basis: n=21, mean 32,855.52 x 1.25 = 41,069.405 ->
41,100`). The union row is the sizing basis: the rest of its ladder prints +50%
at 47,200 (18.0% of a 262,144 window) and +100% at 63,000 (24.0%); store-wide
the same policy gives n=43, mean 18,356.51, +25% line 22,900.

**Does the shipped 41,100 move?** The faithful figure is 39,300, 4.38% below
the shipped 41,100. That distance is far beyond a three-significant-figure
rounding step (0.1% of the value), but small against the uncertainty this
estimate carries: it is the mean of 22 completed cycles with a +25% buffer
chosen by questionnaire, and the gated effect is only the suppression of
fresh turn-start recall once the budget is spent. 41,100 is the conservative
member of the pair; re-shipping 39,300 would tighten the gate by 1,800 tokens
for no measured behavior change. The recorded recommendation is that 41,100
stands; no shipped constant or value was edited by TASK-010. If the plan
owner instead opts to re-ship the faithful figure, 39,300 is the transcribed
integer and TASK-004 through TASK-006's reader surfaces move with it.

**Rejected families, probe-derived.** Over the identical 22-cycle population
(§9 carries the repo figures with join coverage roots 22/22, children
209/209): store scope, 43 memory-active cycles, join coverage roots 43/43 and
children 231/231, per-tree provider billing mean 33,883,411.53 (median
16,180,447.0, p90 88,018,424, max 292,115,381) and per-tree context
occupancy mean 482,066.14 (median 223,693.0, p90 1,280,624, max 2,465,737)
(`all4.txt`).

**Join coverage, stated honestly.** The projection cache holds 990 files for
987 scanned logs. Filenames key each row by the session's own header id: 389
files carry the full `session-` id, 22 carry a `dream-` id, 579 carry the
bare UUID. Stripping the `session-` prefix on both sides of the join maps
every one of the 987 logs to exactly one row; the remaining 3
session-prefixed rows orphan no log. §10 as first written read "0 of 26
roots" and "most root sessions carry no projection-cache row" from a
one-sided version of this join; that coverage claim was a join artifact and
is corrected in §10 and §9. Four repo root rows do carry zero billing: the
four zero-injection cycles, of which `session-095eccb5` still reports 9,581
`surfaceTokens`.

## 13. TASK-012 ships the faithful figure: 39,300

Records the value that shipped and why §12's recommendation to keep 41,100
was not followed. §11 and §12 stay as written; this section closes the loop
rather than editing the record.

**Shipped value and arithmetic.** `GLOBAL_MEMORY_TOKENS` is **39,300**,
replacing the 41,100 shipped from §11's durable-only basis. One line, on
§12's settled union charge: `692,483 / 22 = 31,476.50` injected tokens per
memory-active completed development cycle, the message-id union of the
durable `user/message` form and the `agent/inbox/spliced` `data.inserted[]`
form charged once; `31,476.50 × 1.25 = 39,345.625`; three significant
figures: **39,300 tokens**, 15.0% of a 262,144-token context window.

**Why the recommendation was overruled.** §12 recorded that 41,100 stands as
the conservative member of the pair. The plan owner overruled that on
derivability grounds: a shipped constant must derive from the basis this
document records, and §12 settled the union as that basis, so 41,100 no
longer derives from anything still in force. The tie-breaker is
derivability, not the number: the 4.38% distance sits inside the estimator's
own uncertainty, a mean over 22 cycles with a questionnaire-chosen buffer.

**No gate moves.** §5's cycle detail carries no cycle total between the two
figures. The highest value under 39,300 is 37,641, §12's spliced-only deltas
on two of those cycles are 370 and 581, and the next value up is 43,753. The
same 16 of the 22 memory-active cycles finish inside the ceiling at either
number, so the gated effect, suppression of fresh turn-start recall once the
ceiling is spent, is unchanged.

**Surfaces moved in one commit.** `packages/core/src/constants.ts` with its
doc comment, the bare pinned literal in
`packages/core/tests/constants.spec.ts` (the independent witness), the card
placeholder in `packages/client/src/sections/configuration.tsx`, the README
knob row, and their re-emitted `lib` artifacts plus `dsh/client.js`. Test
fixtures read `DEFAULT_BUDGETS` after TASK-006, so none carried the digit.

## 14. Intent review (TASK-009)

Reviews the shipped change against what the budget was built to do. The plan
owner wrote this section; every figure is either from §1 through §13, quoted
from code, or produced by the two probes named at its point of use.

### 14.1 The mechanism as shipped

- The gate is one strictly-over comparison, `isOverGlobalBudget`
  (`packages/core/src/budget.ts:22`), and it is read for enforcement in exactly
  one place: `packages/events/src/turnStart.ts:158`. Two other readers,
  `packages/service/src/service.ts:1245` and `packages/service/src/audit.ts:716`,
  only report.
- The governed quantity is `SessionRegistry.totalRecallTokensUsed()`
  (`packages/events/src/sessions.ts:511`), the sum of live per-session
  `turnRecallTokensUsed` counters. They are zeroed by a successful
  `memory_dream` run (`packages/service/src/service.ts` `onRunSucceeded`) or a
  host restart, and they are never persisted.
- Charges land in four places: `turnStart.ts:159` and `:193`,
  `packages/events/src/readIntercept.ts:215`, and
  `packages/events/src/thinkIntercept.ts:344`. Only the turn-start path consults
  the gate before spending.
- Over budget, `handlePreStep` returns after the provision notice: no pinned
  global file, no search recall, no guidance line (`turnStart.ts:152-161`). The
  suppression is silent, no log line and no counter, and since TASK-010 removed
  the turn-end steer nothing tells the agent inside the session.
- The gate is a ceiling on a sum over process uptime. The knob's own history
  shows the confusion: its comment and the README row both described a
  per-session allowance until this plan corrected them.

Two jobs were therefore load-bearing. Job one: bound how much live context the
plugin's recall may occupy. Job two: act as a memory-pressure signal, because
every over-budget surface composes a compaction remedy
(`packages/core/src/budget.ts:26-49`) that reads as "your memory store has grown
past its budget, compact it".

### 14.2 What 39,300 changes

| quantity | against 1,500 | against 39,300 |
| --- | --- | --- |
| 262,144-token context window | 0.57% | 15.0% |
| `RECALL_TURN_START_TOKENS` cap 1,200 per package | 1.25 packages | 32.75 packages |
| measured turn-start notice, mean 337 tokens (43,135 over 128) | 4.5 notices | 116 notices |
| §12 union mean per cycle 31,476.50 | 4.8% of one cycle | 1.25 cycles |
| §3 median cycle 31,778, p90 60,227, max 86,506 | 2 of 21 cycles inside | 16 of 22 cycles inside |
| §12 per-tree mean context occupancy 837,234 | 0.18% | 4.7% |

So job one now works for a median cycle: 16 of 22 measured cycles finish inside
the ceiling instead of 2 of 21, and the two cycles that received zero injections
across 22 turns and 85 user messages were starved by the ceiling, not by empty
search results. Job two is not fixed by a bigger number, because it was never a
store-size signal: the counter measures what was injected, and the only reset it
has is a dream run or a restart. Manual compaction, the remedy every surface
prescribes, cannot reclaim a token of the live counter.

What the raised number does not change: the 90.1% of measured spend on the
Think-stream (64.3%) and Read-tool (25.8%) intercepts still never consults the
gate (§6); over-budget is still all-or-nothing suppression; the window is still
process uptime while the sizing unit is one development cycle; and suppression is
still uninstrumented, which is why this plan had to reconstruct usage from 987
session logs.

### 14.3 Steps that would realize the original intent

Ordered by intent restored per unit of churn. Each names the file, the change,
and what an observer would see.

*Status after PLAN-budget-split (§16): steps 1, 2, 4, 7, and 8 landed and step
3 became the trim decision (Q-TRIM); steps 5, 6, and 9 stay open. The
`file.ts:line` pointers in this section are the pre-split state it was written
against and have drifted; §16 names the shipped call sites.*

1. **Put the gate where the spend is.** Files: `readIntercept.ts:215`,
   `thinkIntercept.ts:344`. Change: consult
   `isOverGlobalBudget(registry.totalRecallTokensUsed(), budget)` before
   injecting, as `turnStart.ts:158` does. Effect: the ceiling governs 90.1% of
   measured recall spend instead of 5.5%, and raising the knob becomes visible in
   total injected volume rather than only in turn-start packages. Partially
   covered today: `budgets.thinkShotsPerTurn` (3) and `budgets.readSections` (2)
   cap per-turn and per-call counts, not cumulative tokens.
2. **Make the window's unit match the sizing unit.** Files:
   `packages/events/src/sessions.ts` (the counters and `noteTurn`),
   `packages/service/src/service.ts` (`onRunSucceeded` reset),
   `turnStart.ts:158`. Change, either branch: reset the summed counter when a new
   depth-0 root registers, so the ceiling is one cycle's allowance as measured;
   or keep the process window and size the default as expected cycles per uptime,
   with the divisor stated in the comment. Effect: the ceiling stops being
   exhausted by whichever sessions happen to share a host uptime, and the two
   starved cycles above stop being a lottery. This also covers the lineage-fairness
   defect, where one early session consumes the window for every later one.
3. **Degrade instead of switching off.** File: `turnStart.ts:152-161`. Change:
   when over budget, inject what still fits, reusing the cap-fit already in
   `injectPinnedGlobalMemory` (`turnStart.ts:245-268`), instead of returning.
   Effect: a long session keeps its pinned global file and the guidance line,
   measured at a 422-token mean per pinned injection and a 44-token mean per
   guidance line (§6), rather than losing all memory at once.
4. **Make the remedy name the reset.** Files: `packages/core/src/budget.ts:26-49`
   fragments, the `budget.over` line in `packages/service/src/audit.ts`, the card
   hint in `packages/client/src/sections/indexStatus.tsx:96-113`. Change: state
   that the counter refills on a successful `memory_dream` run or a restart, and
   that manual compaction lowers future injections rather than freeing the live
   number. Effect: the audit stops routing users to compact `GLOBAL.md` to
   reclaim budget. Existing knob, unused: `dreaming.schedules`, which the audit
   itself reports unconfigured, is the recurring refill switch.
5. **Charge memory content, not the envelope.** Files: `injectNotice` in
   `packages/events/src/toolkit.ts`, `wrapRecalled` and `approxTokens` in
   `packages/core/src/constants.ts`. Measured: `wrapper_overhead.py` (beside
   `measure.py`) reports 25,451 of 306,023 charged tokens, 8.3%, over the store's
   408 depth-0 roots is the `<recalled_memory source="...">` fence and the note
   path rather than note text. Change: charge the unwrapped body
   (`unwrapRecalled` already exists). Effect: the ceiling stops paying for
   markup, and 39,300 buys about 9% more memory.
6. **Bound the knob to the live context window.** Files: the budgets validation
   loop in `packages/service/src/config.ts:401-415`, which accepts any positive
   number, and the row in `packages/client/src/sections/configuration.tsx`.
   Change: accept a fraction of the session's context window, or clamp and warn
   past a share of it; the `contextPressure` projection already reports
   `contextWindow`. Effect: 15.0% stops being a coincidence of one model's
   window, and an operator cannot type 4,000,000 into a 262,144-token session.
7. **Show the ratio without an audit pass.** Files: `globalMemoryIndex` in
   `packages/service/src/service.ts:1238-1250`, `BudgetMeter` in
   `packages/client/src/sections/indexStatus.tsx`. Change: read the live registry
   counters for the meter instead of the audit report's echo. Effect: over-budget
   becomes visible between audits; today the card prints "Run an audit below to
   measure injected-token usage".
8. **Instrument the ceiling so the next sizing is a read, not an excavation.**
   Files: `turnStart.ts` (count suppressions), `packages/events/src/sessions.ts`
   (expose the per-path split), the audit budget report. Change: record gate hits
   and per-path spend, turn-start versus Think versus Read. Effect: the numbers in
   §6 come from a report. This plan produced them by scanning 987 logs twice, and
   the first pass produced figures that did not reproduce.
9. **Keep the sizing probes with the plan that used them.** Files:
   `~/.dsh/experiments/recall-budget-sizing/measure.py` and
   `wrapper_overhead.py`. Change: move them under `docs/research/` or `scripts/`.
   Effect: a future default is re-derived by one command; today the provenance of
   a shipped constant lives outside the repository.

### 14.4 Open defects and drift found on the way

Recorded here, not fixed here. The first three are design defects the raised
default does not touch; PLAN-budget-split closed all three (§16), so they read
as history below. The rest were corrected in this plan's commits and are listed
with their commit.

- Closed by the split (§16): enforcement covered 5.5% of the spend it was a
  ceiling on; Budget A gates all four injection paths now. See step 1.
- Closed by the split (§16): the over-budget remedy prescribed compaction,
  which could not reset the counter; the cycle clause names the reset now.
  See step 4.
- Closed by the split (§16): suppression was silent, no log and no counter, and
  a session could run 22 turns with no memory; no injection path returns early
  on budget any more, so nothing is left to suppress. See step 8.
- 8.3% of the charge is envelope markup, not memory; see step 5.
- The budgets validation loop accepts any positive number (the budgets block in
  `packages/service/src/config.ts`), so neither knob has an upper bound.
- Corrected in this plan: the "across one session" wording in the constant
  comment, the README row, and the card tooltip (be6a6be, 72251a6, caf9e1b);
  five test fixtures restating the default, plus two more restating other knobs'
  defaults (a837d99, 464e46a); the plan Objective's claim that the projection
  cache covers about 60% of logs, which a prefix-tolerant join disproved at
  987 of 987 (6bad766).
- Not corrected, out of this plan's knob set: there is no committed tests-tier
  type-check gate, so a fixture shape error surfaces only at runtime;
  `.gitignore` does not cover `packages/*/tsconfig.testscheck.tsbuildinfo`, the
  recipe AGENTS.md names; and `packages/client/tests/configuration.spec.ts`
  `SETTINGS` restates non-budget shipped defaults under a comment claiming it
  carries them.
- Operator action still pending: the running host loaded a pre-plan bundle, so
  its live gate still enforces 1,500 (its own `memory_audit` reported "17286 of
  1500 tokens used" during this plan). A host restart or a bundle toggle off and
  on is what makes 39,300 live; a page refresh does not, because the host half
  loads at startup.

## 15. Budget split seed confirmation (PLAN-budget-split TASK-001)

PLAN-budget-split splits the one `budgets.globalMemoryTokens` knob into two
budgets: Budget A `budgets.recallSpendTokens`, a spend cap over all four
injection paths on the unchanged summed-live-counter window, and Budget B,
which keeps the `budgets.globalMemoryTokens` name and counts only what turn
start injects, over a development-cycle window. The plan's Budget B row seeded
3,000 from arithmetic, not measurement: §6's store-wide 8.0% turn-start
channel share applied to §12's 31,476.50 cycle mean, times a 1.25 buffer, is
3,147. This section measures the channel directly and replaces the estimate.
The recipe is the plan's recorded Q-SEED answer: the §11 sizing recipe (the
memory-active completed-cycle population, mean x 1.25, three significant
figures) applied to the measured per-cycle channel mean.

**What was added to the probe.** One block in
`~/.dsh/experiments/recall-budget-sizing/measure.py`, beside the §3 cycle
tables (the probe stays outside the repo; the §14.3 step 9 move into the repo
stays out of scope). The channel is the three injection summaries
`obsidian-mem: turn-start recall`, `obsidian-mem: pinned global memory`, and
`obsidian-mem: memory_search guidance`, matched through the script's existing
`recall_path` grouping (constant `BUDGET_B_PATHS`). `scan_session` now also
charges each notice into the channel per message id on both charge families
(`chan_durable`, `chan_union`); every one of the store's 1,719 spliced entries
carries a `data.inserted[].source.summary`, so spliced-only ids get their
label and the union charges each notice once as elsewhere. The block prints
the per-cycle population for completed cycles, the store-wide channel share on
both families, and the +25/+50/+100% ladder. Each row's memory-active filter
follows its own charge family, the §3 (durable) and §12 (union) convention.

**Reproduction.** Run date 2026-11-29 (America/Los_Angeles), 23:40, against a
store of 993 session logs (987 at the §12 snapshot). Two consecutive runs of
`python3 measure.py` printed byte-identical output (both 8,774 bytes, md5
`29eb957459ce76e93ae5902e39070cac`, at 23:40:36 and 23:40:46; `cmp` clean),
captured as `run5.txt` and `run6.txt`. Two consecutive runs of
`python3 measure.py --all` printed byte-identical output (both 47,858 bytes,
md5 `9b2771b7f68f229df1a1db552784774a`, at 23:40:51 and 23:40:53; `cmp`
clean), captured as `all5.txt` and `all6.txt`. Excluded live cycle, both
scopes: `session-654507dd-61f5-49f1-acf1-9a0b3513ad44`, created 2026-11-29
23:20, 3,355 union tokens charged at run time, 1 descendant excluded with it.

**Channel population (this repo's cwd, completed cycles).**

| charge family (population: memory-active completed cycles) | n | sum | mean | median | p90 | max |
| --- | --- | --- | --- | --- | --- | --- |
| durable+spliced union | 23 | 52,663 | 2,289.70 | 1,427.0 | 3,339 | 16,754 |
| durable | 22 | 51,097 | 2,322.59 | 1,417.0 | 3,339 | 16,754 |

Store-wide channel share, identical in both scope outputs because the path
counters fold before the scope filter (§10): durable form 68,375 of 813,541 =
8.40%; durable+spliced union 74,462 of 820,735 = 9.07%.

**Log drift since the §6 run.** The durable channel rows grew from §6's
43,135 + 19,826 + 2,201 = 65,162 (8.28% of 787,095) to 45,214 + 20,870 +
2,291 = 68,375 (8.40% of 813,541): channel +3,213 tokens (+4.9%), store-wide
charge +26,446 (+3.4%), share +0.12 pt, across the six logs added since
TASK-010. The population deltas from §12 to this run: the live
root excluded at §1 and §12, `session-15972883-4dd9-44a2-9945-c241b82d5f6a`
(2026-11-29 20:18), completed and entered the union memory-active population
with a 24,752-token tree, taking it from 22 cycles to 23 (the durable
memory-active population from 21 to 22). The repo union cycle-sum grew
692,483 -> 717,235, exactly that 24,752 tree, and the union cycle mean moved
31,476.50 -> 31,184.13. Budget A's shipped sizing figures in §12 and §13
describe their own snapshot and are not restated here.

**Q-SEED arithmetic, one line.** `52,663 / 23 = 2,289.6956` injected channel
tokens per memory-active completed development cycle on the §12 union charge;
`x 1.25 = 2,862.1196`; three significant figures: **2,860 tokens**, 1.1% of a
262,144-token context window. That is the measured Budget B default: 4.7%
below the plan's 3,000 seed and 9.1% below the blueprint's arithmetic
estimate 3,147, each measured against its own figure. The printed ladder
rows +50% 3,430 and +100% 4,580 are kept for reproducibility, not candidate
defaults, as in §8. Coverage: 20 of the 23 measured cycles finish inside
2,860.

The estimate ran high because it applied a store-wide share to a repo-scope
cycle mean: the store-wide durable channel share is 8.40% at this snapshot,
while inside this repo's completed cycles the channel is 52,663 of 717,235
union tokens, a 7.34% share. Other cwds are largely short single-session
cycles of the §7 kind, where the channel carries a far larger share of the
cycle charge (in `all5.txt`, 18,586 of the 96,847 union tokens in non-repo
memory-active cycles, 19.2%), and they lift the store-wide share above this
repo's per-cycle share. The direct measurement replaces the ratio; the
measured per-cycle channel mean 2,289.70 sits 9.1% under the estimate's
implied 2,518.12.

**Store scope, for the record.** `all5.txt`: 44 memory-active completed cycles
across every cwd, channel union sum 71,249, mean 1,619.30, +25% line 2,020
(0.8% of a 262,144 window), coverage 38 of 44. As decided in §11, this repo's
memory-active completed-cycle population is the sizing basis; the store-scope
figures are recorded, not shipped.

**Chosen default.** Budget B, `budgets.globalMemoryTokens`, ships **2,860**.
TASK-002 (constants-two-budgets) carries the integer into the constant and the
witness. Budget A `budgets.recallSpendTokens` keeps the plan table's 40,000.
The probe's pre-existing `shipped basis 41,100` line still compares against
be6a6be's value; it feeds neither this section nor TASK-002.

## 16. Budget split shipped (PLAN-budget-split, 2026-11-30)

The plan landed. One knob became two, each with its own meter, window, and
consequence, and the enforcement job that §14.3 asked for came with them. The
figures and behavior below are read off `packages/core/src/constants.ts` and the
shipped call sites, not off the plan table.

| budget | knob | constant | default | counts | window | over the limit |
| --- | --- | --- | --- | --- | --- | --- |
| A: spend cap | `budgets.recallSpendTokens` | `RECALL_SPEND_TOKENS` | 40,000 | every recall injection on all four paths (turn start, Read-tool intercept, Think-stream intercept, pinned `GLOBAL.md`) | the summed live per-session counters, zeroed by a successful `memory_dream` run (`packages/service/src/service.ts:1515`) or a host restart; never persisted | trim to what still fits on every path; the channel never switches off |
| B: turn-start memory | `budgets.globalMemoryTokens` | `GLOBAL_MEMORY_TOKENS` | 2,860 | what a turn start injects: each vault's pinned `GLOBAL.md`, the recall package, the guidance line | one development cycle; zeroed by any non-dream, non-subagent depth-0 registration (`packages/events/src/index.ts:131`) | nothing is suppressed; the compaction recommendation rises on the audit `budget.over` line, the card meter, and the dream plan text |

Budget B keeps the old knob name while its meaning narrows to the turn-start
channel, and Budget A takes the enforcement job the old rule never held past
5.5% of the spend. The card ships both: Configuration rows "Turn-start memory
tokens" (placeholder 2860) and "Recall spend tokens" (placeholder 40000), plus
the two live `BudgetMeter`s "Turn-start memory" and "Recall spend" reading
`status.budgetUsage` (TASK-009 d0368e2, TASK-012 2a978a3). Budget B's shipped
default is §15's measurement; Budget A's is §12's union charge basis restated
in the constant comment (31,476.50 mean, x 1.25 = 39,345.6, raised to 40,000).

**Boundary behavior change (shipped 83a9d4c, recorded 64269b1).** Pre-split the
turn-start flow asked `isOverGlobalBudget(used, budget)` and returned when the
answer was yes, so usage exactly at the cap was not over and the session still
received a fresh search recall: the flip happened at cap + 1. Budget A replaced
that boolean with headroom arithmetic on the injection paths (`recallSpendHeadroom`
and `trimFreshToFit` in `packages/events/src/toolkit.ts`, the one home the
three flows share since TASK-014 0f72dad), and the boundary now behaves the
other way: at
headroom 0 the pinned clamp answers 0, every search block fails the fit test,
and the guidance line is dropped, so the session injects no memory at all. The
strictly-over comparison survives only inside `isOverGlobalBudget`
(`packages/core/src/budget.ts:29`), which now serves the report surfaces:
Budget B's `globalMemoryIndex`, the audit's `globalBudgetReport`, the card
meter, and the two tool renderers. Usage exactly at Budget B's cap is not over
and reports clean, which is correct for a meter that cannot remove memory.

**§14.3 steps the split absorbed.**
- **Step 1, gate where the spend is.** The Budget A headroom is read on all
  three search-recall paths through one helper pair, toolkit's
  `recallSpendHeadroom` + `trimFreshToFit`, called from `turnStart.ts`,
  `readIntercept.ts`, and `thinkIntercept.ts` (TASK-007 83a9d4c, TASK-008
  ab27b72; helper extraction TASK-014 0f72dad). Raising
  `budgets.recallSpendTokens` is visible in total injected volume, which is
  what acceptance check 1 demanded and the pre-split knob could not do.
- **Step 2, window unit matches sizing unit.** Budget B's meter is the
  development cycle that sized it: `addTurnStartTokens` charges both counters
  from one call and `resetTurnStartCycle` zeroes the turn-start counter on a
  depth-0 root registration (TASK-005 03c2dbe, TASK-006 09287ba, Q-CYCLE).
- **Step 4, remedy names the reset.** `BUDGET_CYCLE_RESET` in
  `packages/service/src/audit.ts:741` states "a new root session starts a
  fresh cycle and a host restart clears the counter", and `budgetCycleUsage`
  composes it into the audit `budget.over` line, the dream plan text, and the
  `memory_audit` and `memory_dream` renderers (TASK-010 fe6dddb, TASK-011
  69657e6). The remedy no longer routes a user to compact `GLOBAL.md` to
  reclaim a live number.
- **Step 7, the ratio without an audit pass.** `globalMemoryIndex` and
  `recallSpendIndex` read the live registry counters, `status.budgetUsage`
  carries both, and the card renders them as meters with no audit echo, no
  `lastBudget` prop, and no pre-audit hint (TASK-009 d0368e2, TASK-012
  2a978a3, Q-CARD).
- **Step 8, instrument the ceiling.** The registry keeps two counters instead
  of one, `recallSpendTokensUsed` and `turnStartTokensUsed`, and both report
  surfaces read them, so the turn-start channel is a read rather than an
  excavation. Both are live-only, so a restart resets the meters and reports
  nothing about what the cap absorbed before it.

**Step 3 became Budget A's trim decision (Q-TRIM).** Over the cap the three
search-recall paths drop whole blocks until the package fits, never half a
block (toolkit's `trimFreshToFit`, run by all three flows); pinned `GLOBAL.md`
keeps its existing character-slice clamp unchanged; the guidance line is
dropped whole before any memory when it no longer fits the headroom
(`turnStart.ts:204`), because it is not memory.
This also closed §14.4's silent-suppression defect by removing the thing it
described: no injection path returns early on budget any more, so the only
recall suppression left in the events tier is dream lineage and the launcher
window behind `toolkit.isRecallSuppressed`.

**Steps that stayed open and independent.**
- Step 5, envelope markup: the charge still covers `wrapRecalled` fences rather
  than the unwrapped body, measured at 25,451 of 306,023 tokens, 8.3%. Both
  budgets now pay it, so each trim decision spends part of its room on markup.
- Step 6, no upper bound: the budgets validation loop in
  `packages/service/src/config.ts` still accepts any positive number for both
  knobs, so 15.3% of a 262,144-token window remains a property of the default
  rather than a bound, and 4,000,000 is still typeable.
- Step 9, probe provenance: `measure.py` and `wrapper_overhead.py` still live
  in `~/.dsh/experiments/recall-budget-sizing/`, so both shipped defaults are
  re-derived from files outside the repository.

**Residual caveats the split did not close.** Budget A deliberately keeps the
process-wide window from its plan row, so one long-lived session still spends
the cap ahead of every later session in the same host uptime; the fairness step
2 wanted applies to Budget B's meter only, and with several live roots Budget B
reads "since the last root registration" rather than per cycle, because every
non-subagent root registration zeroes the summed counter (09287ba). Both
surfaces say so: the card's `TURN_START_CAPTION` and the README's Budget B row.
And step 8 stopped at the two counters: nothing records gate hits, trim drops,
or a Think-versus-Read split, so §6's per-path figures still come from scanning
session logs, not from a report.

# TASK-001 — Measure the DSH session usage baseline

Parent: [PLAN-recall-budget](../PLAN-recall-budget.md)

## Context

The global memory injection budget must be sized from real session data, and
the sizing quantity must be the one the budget actually gates: the memory
context the plugin injected. DSH keeps two durable sources:

- `~/.dsh/sessions/<flattened-cwd>/<session-id>/session.v4.jsonl.zstd`: the
  append-only session log. Its first record is the header carrying `id`, `cwd`,
  `delegationDepth`, `origin`, and `parentSession` (subagent lineage). Every
  recall injection the plugin makes is a durable message record whose
  `data.source.kind` is `plugin:obsidian-mem`, so the injection history is
  readable after the fact.
- `~/.dsh/storages/session_projcache/sessions/<session-id>.json`: the persisted
  projection cache. `record.rows.tokenUsage.val.totals` holds
  `uncachedInputTokens`, `outputTokens`, `cacheReadTokens`,
  `cacheWriteTokens`; `record.rows.sessionStats.val` holds `turns` and `steps`;
  `record.rows.contextPressure.val.surfaceTokens` holds the end-of-session
  context occupancy.

Two quantities must not be blended. The provider totals are the cumulative sum
of every billed request attempt, so a session that re-sends a 100k context over
100 steps reports millions of tokens. `approxTokens` over injected recall text
is the plugin's own charge, and it is the only quantity
`budgets.globalMemoryTokens` compares against. Record both families, size from
the second.

## Work

1. Write a probe script under `~/.dsh/experiments/recall-budget-sizing/`
   (outside the repo; the repo carries no throwaway analysis tooling).
   - Stream-decompress each session log with `python3` plus the `zstandard`
     module; filter records on the raw byte marker
     `"kind":"plugin:obsidian-mem"` before parsing JSON.
   - Charge each injected message with `ceil(len(text) / 4)` per text block,
     the exact `approxTokens` rule the running plugin applies in
     `packages/events/src/toolkit.ts` `injectNotice`.
   - Join the header `parentSession` lineage into dev cycles (root plus its
     delegated children) and group the injection totals by recall path using
     the message `summary` label.
2. Emit, per group and per metric, `n`, sum, mean, median, p90, max:
   - injected tokens per dev-cycle tree, per root session, per subagent;
   - the same split restricted to cycles that received at least one injection;
   - injected tokens per recall path (turn-start, pinned global, guidance,
     Read-tool intercept, Think-stream intercept, and the two notice classes
     since removed);
   - the rejected provider-billing and context-occupancy families, kept for the
     record with their units labelled.
   - Groups: this repo's cwd only, and every cwd in the store.
3. Record the tables, the exact source paths, the script path, and the run date
   in a new `docs/research/recall-budget-sizing-findings.md`.

## Definition of Done

- The script re-runs from a clean shell and reproduces the table byte-for-byte
  on its own output (no hand-tuned numbers).
- `docs/research/recall-budget-sizing-findings.md` exists, names both source
  paths, states the population counts, and separates token-total metrics from
  context-occupancy metrics with a one-line explanation of why they differ.
- Committed alone (docs + no `src`/`lib` change).

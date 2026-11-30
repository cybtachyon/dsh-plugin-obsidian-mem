# TASK-010: audit-dream-wording

Rework the audit and dream-plan budget text so every Budget B surface names
the window that resets it.

## Files

- `packages/service/src/audit.ts`
- `packages/service/src/dream.ts`
- `packages/service/tests/audit.spec.ts`
- `packages/service/tests/dream.spec.ts`
- re-emitted `packages/service/lib/**` (tracked)

## Change spec

These surfaces report Budget B (the numbers arrive via the re-pointed
`globalIndex`; do not change `globalBudgetReport`'s math or the shared
fragment text in core's `budget.ts`).

1. `budget.tracker` INFO line: replace "no recall budget spent since the
   last successful dream or host restart" with the cycle wording, e.g. "no
   turn-start memory injected in this development cycle; configured budget
   is N tokens" and the usage line "X of N tokens injected by turn start
   since this cycle's root session began; a new root session starts a fresh
   cycle and a restart clears it".
2. `budget.over` ISSUE line: name the channel and the window (turn-start
   memory this development cycle), keep the ids `budget.tracker` /
   `budget.over`, keep composing the remedy verbatim from the core fragments
   (`budgetOverRemediation` structure unchanged). The finding says the
   recommendation, never a suppression, because Budget B suppresses nothing.
3. `renderPlanText`: the over-budget line and the headroom line carry the
   same window wording. Keep the `else` headroom branch reachable only as
   today (fixture caveat: a quiet store short-circuits, so budget-line specs
   need a budget-independent candidate).
4. `renderPromptTunables`: `{{GLOBAL_MEMORY_TOKENS}}` keeps substituting
   `config.budgets.globalMemoryTokens` (Budget B); no placeholder rename
   (the prompt carrier is a prepared file under `<dbDir>`).

## Definition of Done

- Snapshot lines in audit.spec and dream.spec updated to the shipped
  wording; `budget.over` remediation fragments still compose verbatim.
- New spec: the `budget.over` line names what resets the window.
- `pnpm build` clean; lib re-emits committed.

## Depends

TASK-009.

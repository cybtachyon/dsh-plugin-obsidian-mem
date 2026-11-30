# TASK-012: card-two-meters

Two card rows and two live meters; both readable without an audit pass.

## Files

- `packages/client/src/sections/configuration.tsx`
- `packages/client/src/sections/indexStatus.tsx`
- `packages/client/src/api.ts` (`StatusPayload`)
- `packages/client/src/cardRoot.tsx` (the `lastBudget` plumbing, if retired)
- `packages/client/tests/configuration.spec.ts` (+ any section spec)
- rebuilt `dsh/client.js` (tracked artifact)

## Change spec

1. `configuration.tsx` field table (the `budgets.recallSpendTokens` row and
   its placeholder pin landed in TASK-003, 1127d7b; relabel its tooltip if
   it drifts from the final wording below):
   - Keep the `budgets.globalMemoryTokens` row; relabel to the turn-start
     budget; tooltip: the memory a turn start injects in one development
     cycle (pinned global files, recall package, guidance line); over budget
     it recommends compaction and never suppresses; a new root session
     starts a fresh cycle. Placeholder stays the literal default, pinned in
     the spec against `DEFAULT_BUDGETS.globalMemoryTokens`.
   - Add the `budgets.recallSpendTokens` row, group `Recall budgets`,
     placeholder the literal 40000 pinned against
     `DEFAULT_BUDGETS.recallSpendTokens`; tooltip: ceiling for all recall
     injected across every live session until a dream run or restart zeroes
     the counters.
2. `indexStatus.tsx`: replace the single audit-echo meter with two meters
   fed from `status.budgetUsage` (live registry numbers):
   - "Recall spend": A index, caption "since the last dream or restart".
   - "Turn-start memory": B index, caption naming the actual window: since
     the cycle's root session began. TASK-006 fact: every non-subagent root
     registration zeroes the summed B counter, so with two live roots the
     meter reads "since the last root registration", not "since host
     uptime" (09287ba).
   Per the Q-CARD answer, the audit-echo path (`lastBudget`, the pre-audit
   RowHint) is retired: the live `GlobalMemoryIndex` shape is identical, so
   `BudgetMeter` takes `{ label, index, caption }` and no null-audit state
   remains.
3. `api.ts`: extend `StatusPayload` with `budgetUsage`; thread the new prop.

## Definition of Done (acceptance check 4)

- Configuration spec: placeholder pin for the new key; SETTINGS spreads
  `DEFAULT_BUDGETS`.
- Section spec (add one if absent, or extend the client render spec): both
   meters render from the status payload alone, with no audit report.
- `pnpm build` regenerates `dsh/client.js`; artifact committed with the
  sources; `verify-emit` clean.

## Answer (Q-CARD)

Retired: both meters read `status.budgetUsage` live indexes; the `lastBudget`
prop and the pre-audit hint are deleted (approved 2026-11-29).

## Depends

TASK-009 (status payload), TASK-002 (final default in placeholder copy).

# TASK-008: intercept-spend-gate

Put the Budget A gate where 90.1% of the spend is: the Read and Think
intercepts.

## Files

- `packages/events/src/readIntercept.ts`
- `packages/events/src/thinkIntercept.ts`
- `packages/events/tests/readIntercept.spec.ts`
- `packages/events/tests/thinkIntercept.spec.ts`
- `packages/events/tests/testkit.ts` (fixtures spread `DEFAULT_BUDGETS`)
- re-emitted `packages/events/lib/**` (tracked)

## Change spec

1. Both flows compute Budget A headroom
   (`memory.config.budgets.recallSpendTokens -
   registry.totalRecallTokensUsed()`) after their search returns and before
   any injection.
2. `readIntercept.runExactRecall`: when headroom <= 0, return without
   injecting (the retained provision notice stays pending, following the
   existing skip rules). When the fresh sections overshoot the headroom,
   keep whole blocks until they fit and drop the rest (Q-TRIM), then inject
   as today. The per-call caps (`readSections`, `readSectionTokens`) stay
   unchanged; the headroom is an additional ceiling.
3. `thinkIntercept.runThinkRecall`: check the headroom BEFORE
   `registry.consumeThinkShot(sessionId)`, so a skip on spent budget does not
   spend a Think shot. Trim the fresh blocks to fit the same way, then
   inject. The Think per-turn cap and the post-injection sleep stay.
4. Do not gate on Budget B anywhere. Charging stays
   `registry.addRecallTokens(sessionId, injectedTokens)` (Budget A).

## Definition of Done (acceptance check 1)

- New specs per file: with a small `recallSpendTokens`, the injection is
  trimmed to what fits; with headroom exhausted, nothing injects; with a
  raised `recallSpendTokens`, the same fixture injects more. Think spec also
  proves a budget-skip leaves the shot unspent.
- Existing specs keep passing with `DEFAULT_BUDGETS` spreads (headroom
  generous by default).
- `pnpm build` clean; lib re-emits committed.

## Answer (Q-TRIM)

Same answer as TASK-007 (single decision for all three search-recall paths).

## Depends

TASK-007 (shared trim idiom).

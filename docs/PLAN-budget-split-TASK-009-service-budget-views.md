# TASK-009: service-budget-views

Re-point the service's budget views: `globalMemoryIndex` becomes Budget B,
add the Budget A index, and put live numbers on the status payload.

## Files

- `packages/service/src/service.ts`
- `packages/service/tests/service.spec.ts`
- `packages/ui/tests/testkit.ts` and other fakes implementing
  `SessionRegistryView` or `ObsidianMemStatus` (events testkit fakes too)
- re-emitted `packages/service/lib/**` (tracked)

## Change spec

1. `globalMemoryIndex()`: Budget B's view. `budgetTokens =
   config.budgets.globalMemoryTokens`; `usedTokens =
   sessionRegistryValue?.turnStartTokensUsedTotal() ?? 0`. Keep the
   `GlobalMemoryIndex` shape; update its doc comment (shared shape for both
   budgets; the usedTokens line stops claiming "across every session"
   unconditionally: it names whichever channel the view sums).
2. Add `recallSpendIndex()`: Budget A's view, `budgets.recallSpendTokens`
   against `totalRecallTokensUsed()`. Same shape, same strictly-over
   predicate.
3. `status()`: add `budgetUsage: { recallSpend: GlobalMemoryIndex;
   turnStart: GlobalMemoryIndex }` computed live from the two methods
   (acceptance check 4: both meters without an audit pass). Before the
   events row wires a registry the two indexes report zero use, following
   today's precedent.
4. `onRunSucceeded` keeps calling `resetRecallUsage()`; update its comment
   to say it zeroes Budget A only (Budget B's window belongs to the cycle).
5. Update every `SessionRegistryView` fake (service/events/ui testkits and
   inline harness fakes) to implement `turnStartTokensUsedTotal()`. Fix the
   budget fixtures in `service.spec.ts`: over-budget audit-report fixtures
   that pass small `globalMemoryTokens` must now drive the B counter
   (`turnStartTokensUsedTotal`) since A no longer feeds the audit index.

## Definition of Done

- `globalIndex` passed to audit and dream carries Budget B numbers (the
  existing audit/dream budget specs keep passing once fixtures drive the B
  counter).
- New spec: `status().budgetUsage` shows both indexes with live registry
  numbers, no audit run.
- New spec: `recallSpendIndex()` reads A's counter; `globalMemoryIndex()`
  reads B's.
- `pnpm build` clean; lib re-emits committed.

## Depends

TASK-003 (knob), TASK-005 (counter totals).

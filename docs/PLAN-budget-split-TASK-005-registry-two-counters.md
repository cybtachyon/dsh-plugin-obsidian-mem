# TASK-005: registry-two-counters

Give `SessionRegistry` the two live counters, one per budget.

## Files

- `packages/events/src/sessions.ts`
- `packages/events/tests/sessions.spec.ts`
- re-emitted `packages/events/lib/**` (tracked)

## Change spec

1. `SessionRecord`: rename `turnRecallTokensUsed` to
   `recallSpendTokensUsed` (the live all-path counter Budget A charges today;
   the old name under-claims, since all three flows charge it). Update its
   doc comment to name Budget A and its window. Add
   `turnStartTokensUsed: number`, live-only like the other counters (never
   persisted; hydration starts 0): what the turn-start channel injected in
   the current development cycle (Budget B).
2. `addRecallTokens(sessionId, tokens)` keeps its meaning: charges Budget A.
3. Add `addTurnStartTokens(sessionId, tokens)`: charges BOTH counters with
   one call (turn-start spend is a subset of Budget A spend; one call keeps
   the two counters from drifting apart). Doc comment states the invariant.
4. Totals: `totalRecallTokensUsed()` unchanged (Budget A, the
   `SessionRegistryView` slice); implement `turnStartTokensUsedTotal()`
   (SHIPPED view-slice name from TASK-004, Budget B).
5. Resets: `resetRecallUsage()` zeroes Budget A only (wired to dream
   success by the service); add `resetTurnStartCycle()` zeroing
   `turnStartTokensUsed` on every live record (the new-root window; called
   by the events `agent/created` handler in TASK-006, not part of the view).

## Definition of Done

- Unit tests in `sessions.spec.ts` prove: `addTurnStartTokens` grows both
  totals by the same amount while `addRecallTokens` grows only A;
  `resetRecallUsage` clears only A; `resetTurnStartCycle` clears only B;
  totals drop when a session is disposed (live records only).
- `pnpm build` clean; lib re-emits committed.

## Depends

TASK-004 (view slice), TASK-003 (parallel-safe: no config read here).

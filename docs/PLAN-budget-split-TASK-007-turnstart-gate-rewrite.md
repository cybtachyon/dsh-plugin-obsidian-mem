# TASK-007: turnstart-gate-rewrite

Rewrite the turn-start flow: Budget A gates with trim-to-fit, Budget B never
suppresses.

## Files

- `packages/events/src/turnStart.ts`
- `packages/events/tests/turnStart.spec.ts`
- re-emitted `packages/events/lib/**` (tracked)

## Change spec

1. Replace the TASK-045 early-return gate (the block reading
   `budgets.globalMemoryTokens`): compute Budget A headroom
   `memory.config.budgets.recallSpendTokens - registry.totalRecallTokensUsed()`
   after the provision notice is delivered. No early return; the flow always
   runs to its charging step.
2. Pinned `GLOBAL.md` (`injectPinnedGlobalMemory`): clamp to the Budget A
   headroom exactly as today (the character-slice cap is existing behavior
   and stays); when headroom <= 0, nothing is injected (0 return).
3. Search recall (`budgetedRecallSources`): fit trim against
   `Math.min(config.budgets.turnStartRecallTokens, A headroom - tokens already
   injected by the pinned step)`, whole-block drop until it fits (Q-TRIM).
4. Guidance line: inject only while the Budget A headroom still covers it,
   per Q-TRIM; when it does not fit, drop the line, never the memory.
5. Budget B appears nowhere in the gate. Charging: track the turn-start
   channel subtotal (pinned + recall + guidance) separately from the
   provision-notice tokens; charge the subtotal through
   `registry.addTurnStartTokens(sessionId, subtotal)` and the remainder
   (provision notice) through `registry.addRecallTokens(sessionId, remainder)`.
   Both the early-ish returns (nothing fits) and the full path charge
   exactly what landed.

## Definition of Done (acceptance checks 1 and 2)

- Rewritten specs: suppression fixtures now use a small
  `recallSpendTokens` and assert partial injection (what fits lands, the
  rest is trimmed), not silence.
- New spec: `globalMemoryTokens` tiny (Budget B far over) with a generous
  `recallSpendTokens` proves the full package still injects (B never
  removes memory).
- New spec: raising `recallSpendTokens` across two runs visibly changes the
  injected volume on this path.
- New spec: the turn-start subtotal charges both counters; the provision
  notice charges only A.
- `pnpm build` clean; lib re-emits committed.

## Answer (Q-TRIM)

Drop whole blocks until it fits (whole-block fit-drop, no half-notes);
pinned `GLOBAL.md` keeps its existing character-slice clamp; the guidance
line is dropped when it does not fit, never memory (approved 2026-11-29).

## Depends

TASK-003 (knob exists), TASK-005 (`addTurnStartTokens`).

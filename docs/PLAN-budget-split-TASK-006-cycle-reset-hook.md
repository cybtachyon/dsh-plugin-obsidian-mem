# TASK-006: cycle-reset-hook

Reset the Budget B cycle window when a new root session registers.

## Files

- `packages/events/src/index.ts`
- `packages/events/tests/events.spec.ts` (the mount/agent/created spec)
- re-emitted `packages/events/lib/**` (tracked)

## Change spec

1. In the `agent/created` handler, after `registry.ensure(...)` and inside
   the existing run-guard, when the created session is a new-cycle opener
   per the Q-CYCLE answer below (recommended: NOT `dreamLineage` and NOT
   `isSubagentAgent(agent)`), call `registry.resetTurnStartCycle()`.
2. Comment names the rule: Budget B's window is one development cycle; the
   depth-0 root that opens a new cycle zeroes the turn-start meter so the
   ceiling means "this cycle's turn-start memory", not "this host uptime's".
   Placement matters: reset before the new root's turn-start flow can charge
   it, so the root's own package lands in the fresh window.

## Definition of Done

- Tests prove: registering a fresh root zeroes `turnStartTokensUsedTotal()`
  while leaving Budget A's `totalRecallTokensUsed()` untouched; a subagent
  registration does not zero it; a dream-lineage registration does not zero
  it (per Q-CYCLE).
- `pnpm build` clean; lib re-emits committed.

## Answer (Q-CYCLE)

Any non-dream, non-subagent depth-0 registration resets the window,
including resuming an old root session; dream-lineage and subagent
registrations never reset it (approved 2026-11-29).

## Depends

TASK-005.

# TASK-006 — Sync fixtures that stand in for the shipped default

Parent: [PLAN-recall-budget](../PLAN-recall-budget.md)

Depends on: TASK-003.

## Work

1. Enumerate every test fixture that hardcodes `1500` and decide per site
   whether the literal means "the shipped default" or "some number for the
   arithmetic of this case":
   - `packages/events/tests/testkit.ts` (the shared config fixture),
   - `packages/service/tests/audit.spec.ts`, `dream.spec.ts`, `service.spec.ts`,
   - `packages/client/tests/configuration.spec.ts` (its baseline string and the
     placeholder assertion that already reads `DEFAULT_BUDGETS`),
   - `packages/ui/tests/testkit.ts` (`20_000` fixture, unrelated).
2. Where the literal means the shipped default, make it read the default
   (`DEFAULT_BUDGETS` / `GLOBAL_MEMORY_TOKENS`) instead of the digits, so the
   fixture cannot drift again. Where the case needs its own magnitude (for
   example a deliberately tiny budget that must be over-spent), keep the
   literal and add a one-line comment saying the magnitude is the point.
3. Leave the `turnStart.spec.ts` tiny-budget scenarios (10/50/100) alone.

## Definition of Done

- `pnpm test` exits 0 with zero new failures against the recorded baseline.
- `grep -rn "globalMemoryTokens: 1500" packages` prints nothing.
- Every surviving budget literal in a spec has an adjacent comment stating why
  the magnitude is deliberate.

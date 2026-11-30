# TASK-006 — Sync fixtures that stand in for the shipped default

Parent: [PLAN-recall-budget](../PLAN-recall-budget.md)

Depends on: TASK-003, TASK-011.

TASK-011 owns the two sites that broke the suite: the settings-card placeholder
copy in `packages/client/src/sections/configuration.tsx` with its `dsh/client.js`
emit, and the `packages/service/tests/service.spec.ts` default-config fixture.
This task owns the fixtures that stayed green because they are self-contained,
and it must not re-edit what TASK-011 already fixed.

## Work

1. Enumerate every remaining test fixture that hardcodes `1500` and decide per
   site whether the literal means "the shipped default" or "some magnitude this
   case needs":
   - `packages/events/tests/testkit.ts` (the shared config fixture),
   - `packages/service/tests/audit.spec.ts` and `dream.spec.ts` (including the
     `budgetTokens` / `usedTokens` fixture shapes whose arithmetic depends on
     the magnitude),
   - `packages/client/tests/configuration.spec.ts` `SETTINGS` fixture.
2. Where the literal means the shipped default, make it read the default
   (`DEFAULT_BUDGETS` / `GLOBAL_MEMORY_TOKENS`) instead of the digits, so the
   fixture cannot drift again. Where the case needs its own magnitude (a
   deliberately tiny budget that must be over-spent, an over-budget rollup),
   keep the literal and add a one-line comment saying the magnitude is the
   point.
3. Leave the deliberate independent witnesses alone: the core spec's pinned
   literal (TASK-004) and the card placeholder copy (TASK-011) are literals by
   design, each guarded by a spec that compares against the real default.
4. Leave the `turnStart.spec.ts` tiny-budget scenarios (10/50/100) alone.

## Definition of Done

- `pnpm test` exits 0 with zero new failures against the recorded baseline.
- `grep -rn "globalMemoryTokens: 1500" packages/*/tests` prints nothing.
- Every surviving budget literal in a spec has an adjacent comment stating why
  the magnitude is deliberate.

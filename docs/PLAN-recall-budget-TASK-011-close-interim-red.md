# TASK-011 — Close the interim red TASK-003 left

Parent: [PLAN-recall-budget](../PLAN-recall-budget.md)

Depends on: TASK-003. Blocks: TASK-004, TASK-007, TASK-008.

Inserted by the parent agent on 2026-11-29 from TASK-003's dispatch report.

## Why this task exists

TASK-003 raised `GLOBAL_MEMORY_TOKENS` to `41_100`, but two more shipped
artifacts restate the shipped default and were outside its declared file set, so
the suite went red between TASK-003 and this task:

1. `packages/client/src/sections/configuration.tsx` carries the settings-card
   field row for `budgets.globalMemoryTokens` with placeholder display copy
   `'1500'` and the tooltip "Token ceiling for all recall injected across one
   session". `packages/client/tests/configuration.spec.ts` pins that placeholder
   to `String(DEFAULT_BUDGETS.globalMemoryTokens)`, so the card's own source
   fails once the default moves. Because the client half is a tracked esbuild
   artifact, this source edit is not complete until `pnpm build` re-emits
   `dsh/client.js` (which embeds `placeholder: "1500"`) in the same commit.
2. `packages/service/tests/service.spec.ts` "resolves {} to the complete default
   config" fixture hardcodes `globalMemoryTokens: 1500` as the expected default,
   so it asserts the old value against the real resolver.

## Work

1. `packages/client/src/sections/configuration.tsx`:
   - placeholder `'1500'` to the new default's display string;
   - tooltip wording to the accurate window (recall injected across every live
     session since the last successful dream or host restart), kept to one
     short sentence in the table's existing voice, since this is the copy a user
     reads while editing the knob.
2. `packages/service/tests/service.spec.ts` default-config fixture: stop
   restating the digits. Read the value from `DEFAULT_BUDGETS` so the fixture
   asserts the resolver's shape rather than a snapshot of one knob.
3. Run `pnpm build` (re-emits `dsh/client.js` and `packages/client/lib`), then
   `pnpm test` and `pnpm lint`.

## Definition of Done

- `pnpm test` reports zero failures against the pre-plan baseline (1163 tests,
  1161 passed, 2 skipped) and the two failures TASK-003 reported are gone.
- `grep -n "1500" dsh/client.js packages/client/src/sections/configuration.tsx`
  prints nothing.
- The commit contains the client source, the re-emitted `dsh/client.js`, the
  service spec fixture, and this plan's check-off, nothing else, and a second
  `pnpm build` leaves `git status --porcelain` empty.

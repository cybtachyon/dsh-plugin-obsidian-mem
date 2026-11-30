# TASK-003: config-knob

Propagate `budgets.recallSpendTokens` through the service config layer.

## Files

- `packages/service/src/config.ts`
- `packages/service/src/service.ts` (the `MemoryEventsService.config.budgets`
  slice)
- service tests that enumerate budgets (settings.spec.ts key lists, the
  budgets validation spec, the cardSettings merge fixtures)
- re-emitted `packages/service/lib/**` (tracked)

## Change spec

1. `config.ts`: add `recallSpendTokens?: number` to
   `ObsidianMemConfig['budgets']`, `recallSpendTokens: number` to
   `ObsidianMemResolvedConfig['budgets']` and to
   `CardEditableConfig['budgets']`; add `recallSpendTokens:
   RECALL_SPEND_TOKENS` to `DEFAULT_BUDGETS` (the core import); add
   `'budgets.recallSpendTokens'` to `CARD_SETTINGS_KEYS` next to
   `budgets.globalMemoryTokens`. The validation loop iterates
   `Object.keys(DEFAULT_BUDGETS)` already, so positive-number validation and
   `UNKNOWN_CONFIG_KEYS` coverage come for free; verify with a test.
2. `service.ts`: add `recallSpendTokens: number` to the
   `MemoryEventsService.config.budgets` type (the slice events reads at call
   time, so card edits apply live; no rebase seam needed).
3. Update fixtures that enumerate the budgets group so they spread
   `DEFAULT_BUDGETS` where they currently restate defaults.

## Definition of Done

- A mounted row config or card override can set
  `budgets.recallSpendTokens`; a non-positive value is rejected with the
  standard `budgets.<key> must be a positive number` issue; `status().budgets`
  (which spreads the resolved group) carries it.
- Tests updated/added for validation and the whitelist; `pnpm build` clean;
  lib re-emits committed.

## Depends

TASK-002.

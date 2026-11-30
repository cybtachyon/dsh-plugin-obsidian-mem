# TASK-008 f5-budgets-positive-integer

Finding F5: the budgets loop (`packages/service/src/config.ts` ~458-475)
still truncs fractional budgets silently (`positiveNumber` then
`Math.trunc`, so `searchTopK: 5.9` resolves to 5); the three integer
knobs (`llm.timeoutMs`, `git.churnThresholdPercent`,
`git.churnWindowCommits`) set the stricter `positiveInteger` precedent
(`5744899`, `f58ad97`).

## Decision

Pending questionnaire Q2. Recommended: adopt the `positiveInteger` rule.

## Plan (adopt variant)

1. `config.ts` budgets loop: replace `positiveNumber` + `Math.trunc` with
   the existing `positiveInteger` helper; a fractional or non-positive
   leaf reports at `['budgets', key]` and yields no resolved value
   (reports-plus-keeps shape the churn/timeout pins established).
2. `packages/service/tests/config.spec.ts`: port the TASK-008/009 pin
   shape to the budgets family: one representative table across all seven
   keys (fractional `0.5`, zero, negative), the kept-default mirror (a
   sibling leaf still resolves the group to shipped defaults), and the
   floor pin (integer 1 accepted). Message copy follows the sibling
   knobs' `must be a positive integer` style.
3. Card copy: the seven `budgets.*` rows in
   `packages/client/src/sections/configuration.tsx` carry tooltip copy
   stating whole-token semantics (reuse the sibling knobs' integer-knob
   tooltip wording shape). Rebuild `dsh/client.js`; the placeholder rule
   (no shipped digits in the card source) is untouched.
4. README/config docs: wherever the budgets knobs are described, the copy
   says positive integer.

## Definition of Done

- `searchTopK: 5.9` is a validator report, not a silent 5 (pinned).
- All seven budget keys share the one loop rule; no `Math.trunc` remains
  in the budgets path.
- Gates: build twice zero drift (client artifact rides the commit),
  `pnpm test`, `pnpm lint`, prek. One commit (`feat(service,client): ...`).

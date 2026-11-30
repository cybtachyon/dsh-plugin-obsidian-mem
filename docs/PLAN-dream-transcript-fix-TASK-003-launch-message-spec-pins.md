# TASK-003: Pin the launch message identity in the dream launch specs

## Context

`packages/service/tests/dream.spec.ts:602-605` reads only `source` and
`content[0].text` off the recorded followup, and
`packages/service/tests/dream-testkit.ts:88` records the followup as
`unknown`. Nothing in the suite asserted `id` or `role`, which is why the
unidentified launch payload shipped. The pin has to fail if identity is
dropped again.

## Files

- `packages/service/tests/dream.spec.ts`
- `packages/service/tests/dream-testkit.ts` (only if the recorder type needs
  widening to the TASK-001 mirror type)
- `packages/service/tests/service.spec.ts` (only if its `launchText` helper
  region needs the same shape)

## Steps

1. In the launch spec at `dream.spec.ts:583` ("launches session
   dream-<uuid>, followups the prompt plus plan…"), pin the full launch
   message: `id` matches a UUID pattern, `role` is exactly `'user'`, `content`
   has exactly the one text block whose text still contains
   `'# Work plan for Step 1 of this run'` and `'dreaming protocol'`, and
   `source` is the plugin notice form: `kind` exactly
   `'plugin:obsidian-mem'`, `form` exactly `'notice'`, and a `summary` that is
   non-empty and no longer than the 120-character bound.
2. If a second spec needs the same exact-equality pin, hoist the expected
   entry into `dream-testkit.ts` beside `createdEntry`, whose doc comment
   states that the entry shape has one home. If only this spec pins it, leave
   it inline; no builder for one caller.
3. Prove the pin bites: temporarily delete `role` (or `id`) from the message
   in `packages/service/src/dream.ts`, run
   `pnpm test packages/service`, capture the failing assertion, restore the
   source, re-run to green. Record the failure text in the task result.
4. Keep the existing `recorder.calls` order pin
   (`['create', 'followup', 'whenIdle', 'dispose']`) intact.

## Definition of Done

- `pnpm test packages/service` exits 0.
- The task result quotes the temporary mutation's failing assertion, proving
  the new pin guards `id` and `role`.
- `pnpm test:coverage` floors named in `vitest.config.ts` still clear (run
  `pnpm test` at minimum; the sweep in TASK-007 re-runs coverage).

## Dependencies

- TASK-001, TASK-002. Blocks TASK-004, TASK-007.

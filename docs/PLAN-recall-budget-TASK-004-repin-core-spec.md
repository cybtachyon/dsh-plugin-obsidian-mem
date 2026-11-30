# TASK-004 — Repin the core constant spec

Parent: [PLAN-recall-budget](../PLAN-recall-budget.md)

Depends on: TASK-003.

## Work

1. Update the pin in `packages/core/tests/constants.spec.ts`
   (`expect(GLOBAL_MEMORY_TOKENS).toBe(1500)`) to the new integer.
2. Keep the literal, not an import of the constant: the pin is the independent
   second voice that catches an accidental constant edit. Add a one-line
   comment pointing at the sizing findings doc.
3. Prove the pin bites: temporarily edit the constant in
   `packages/core/src/constants.ts`, run `pnpm test packages/core`, confirm the
   failure, restore the byte-identical source, re-run green.

## Definition of Done

- `pnpm test packages/core` exits 0.
- The bite proof (the exact assertion failure line) is quoted in the commit
  message.
- `git diff` is empty for `packages/core/src/constants.ts` at the end of the
  task (only the spec and the plan changed).

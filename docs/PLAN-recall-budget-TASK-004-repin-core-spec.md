# TASK-004 — Prove the core constant pin bites

Parent: [PLAN-recall-budget](../PLAN-recall-budget.md)

Depends on: TASK-003, which already moved the pinned digit to keep the suite
green. This task proves that digit is a real witness rather than a mirror of the
constant, and records where it came from.

## Work

1. Prove the pin bites: temporarily change the constant in
   `packages/core/src/constants.ts`, run `pnpm test packages/core`, confirm the
   spec fails with the assertion naming the two numbers, restore the
   byte-identical source, re-run green. Vitest does not typecheck, so this is a
   runtime proof, not a build one.
2. Add the provenance comment above the pin: the literal is the independent
   second voice that catches an accidental constant edit (importing the constant
   here would make the pin a tautology), and it was sized by
   `docs/research/recall-budget-sizing-findings.md`.

## Definition of Done

- `pnpm test packages/core` exits 0 at the end of the task.
- The bite proof (the exact assertion failure text) is quoted in the commit
  message.
- `git diff` shows no change to `packages/core/src/constants.ts` (only the spec
  and the plan file change), and `packages/core/lib` is untouched, so no build
  gate applies beyond confirming the tree is clean.

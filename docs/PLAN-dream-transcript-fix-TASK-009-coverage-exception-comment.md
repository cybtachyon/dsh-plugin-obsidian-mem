# TASK-009: Refresh the stale coverage exception comment

## Context

The TASK-007 sweep over tree `e13991e` measured totals of lines 94.98 /
statements 94.78 / functions 93.11 / branches 88.42, while the comment in
`vitest.config.ts` still claims the measured totals sit "~4pt above these
floors (lines 93+ / functions 89+ / branches 86+ / statements 93+)". Functions
and branches are understated by roughly 4 points, so the comment mis-states the
headroom a future reader uses to decide whether to raise a floor. The same
comment lists the per-package functions-coverage exceptions and does not name
`packages/service/src/dream-gateways.ts`, which reports 0 on all four metrics
because it is a type-only mirror whose emitted JS is `export {}`; a reader
without this note will try to "fix" a module that has no runtime statements.

## Files

- `vitest.config.ts` (comment only)

## Steps

1. Rewrite the measured-totals clause so it no longer restates drift-prone
   numbers. Point the reader at the run that prints them
   (`pnpm test:coverage`) instead of a snapshot. Do not change any floor.
2. Add `packages/service/src/dream-gateways.ts` to the exception clause with
   its reason: a type-only host-boundary mirror emitting an empty module, so
   the v8 provider has no statements to cover.
3. Keep the comment's existing structure and the TASK-060 provenance naming.

## Definition of Done

- The comment states no measured figure that a later run can contradict, and
  names the type-only module exception.
- No `coverageThreshold` value changed (`git diff` shows comment lines only).
- `pnpm test:coverage` exits 0 and still clears the four floors; `pnpm lint`
  exits 0; `prek run --files vitest.config.ts` passes.

## Dependencies

- TASK-007 (its measured totals are the finding). Runs before TASK-008 so the
  live proof lands on the final tree.

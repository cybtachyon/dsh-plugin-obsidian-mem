# TASK-001 f1-computed-key-fix

Finding F1: `packages/service/tests/config.spec.ts:223` carries TS2464
(computed property name) under `noUncheckedIndexedAccess`:
`validate({ [group]: { [leaf.split('.')[1]]: given } })` where
`leaf.split('.')[1]` is `string | undefined`. Tests-tier debt that landed
at `f58ad97`.

## Decision

None needed; the fix is mechanical.

## Plan

1. Restructure the `rejections` table in the TASK-009 sibling-knob test so
   each row names the group, the leaf key, and the full leaf path
   explicitly (no split at use time). Keep every pinned given value and
   every assertion identical.
2. Rebuild the throwaway `tsconfig.testscheck.json` recipe for
   `packages/service/tests` (per the vault note: `allowImportingTsExtensions:
   true`, `composite: false`, `rootDir: "."`) and typecheck: expect zero
   errors repo-wide across all six per-package variants.
3. `git clean` the throwaway configs; `node scripts/verify-emit.mjs`
   reports artifacts intact.
4. Update the vault debt note
   `obsidian-mem-type-checking-the-test-trees-with-a-throwaway-tsconfig.md`
   (memory_write): the one standing repo-wide error is fixed; the
   baseline is now zero.

## Definition of Done

- The TS2464 is gone: the tests-tier typecheck for service prints zero
  errors; all other variants print zero errors.
- The pinned rejection table semantics are unchanged (same paths, same
  givens, same kept-default mirrors).
- Gates: `pnpm build` (no src change expected; confirm zero drift),
  `pnpm test` green for `config.spec`, `pnpm lint` clean, prek over the
  changed paths. One commit (`test(service): ...` or `fix(service): ...`).

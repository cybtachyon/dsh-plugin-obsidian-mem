# TASK-002 f10-strictequal-sweep

Finding F10: the `config.spec.ts` defaults family keeps the vacuous
`toEqual` shape for the `model` / `milvus` / `git` groups; `llm` moved to
`toStrictEqual` at `bff58d6`. `toEqual` ignores undefined-valued extra
keys, so a resolved group growing a phantom leaf passes the pin.

## Decision

None needed; the sweep is mechanical. Depends on TASK-001 (same file).

## Plan

1. In `packages/service/tests/config.spec.ts`, switch every group-default
   equality pin that still uses `toEqual` on a resolved group object to
   `toStrictEqual` (model, milvus, git, and any sibling defaults-family
   assertion in the file; leave array-path assertions like
   `toEqual([...paths])` alone where strictness adds nothing, but sweep
   whole-object group comparisons).
2. Run the spec; if a pin fails, the failure is a real finding: report it,
   do not loosen the assertion.

## Definition of Done

- No whole-object defaults-family `toEqual` remains in the file
  (`grep -n "toEqual" packages/service/tests/config.spec.ts` reviewed
  line-by-line in the commit body).
- Gates: build zero-drift, `pnpm test`, `pnpm lint`, prek over the file.
  One commit (`test(service): ...`).

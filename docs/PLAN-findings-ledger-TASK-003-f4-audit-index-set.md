# TASK-003 f4-audit-index-set

Finding F4: `packages/service/src/audit.ts` `readNote` answers
`indexed: state.fileKeys.includes(rel)`, an O(notes x keys) scan
(introduced at `a67cacd`).

## Decision

None needed.

## Plan

1. Build `const fileKeys = new Set(state.fileKeys)` once where the vault
   note enumeration loop lives (the function containing the
   `notes.push(readNote(...))` call) and pass the Set to `readNote`
   instead of consulting the array per note. `VaultStateInfo.fileKeys`
   itself stays the serializable array.
2. Keep the read cap, malformed-file, and reserved-file behavior
   byte-identical.

## Definition of Done

- One Set construction per vault enumeration; `readNote` takes the Set
  (`Set<string>` typed parameter) and answers `fileKeys.has(rel)`.
- `packages/service/tests/audit.spec.ts` passes unchanged (the indexed
  flag is already pinned there); add one pin only if the suite lacks an
  indexed-vs-not pair (it has one; verify first).
- Gates: build (lib re-emit committed), `pnpm test`, `pnpm lint`, prek.
  One commit (`perf(service): ...` or `refactor(service): ...`).

# TASK-011: tools-renderer-wording

Mirror the Budget B window wording into the two model-facing renderers.

## Files

- `packages/tools/src/audit.ts`
- `packages/tools/src/dream.ts`
- the tools tests that snapshot the budget lines
- re-emitted `packages/tools/lib/**` (tracked)

## Change spec

1. `memory_audit` renderer: the tracker sentence ("tokens used, injected
   since the last successful dream or host restart") and both OVER BUDGET
   openers become the Budget B cycle wording shipped in TASK-010 (same
   sentences; one phrase per window, no per-surface drift).
2. `memory_dream` renderer: the OVER BUDGET lines and the "Budget headroom"
   line likewise.
3. `mapBudgetSection` shape is unchanged (it maps the report; no window
   text).

## Definition of Done

- Renderer snapshot specs updated; the three budget phrases (tracker,
  over, headroom) match TASK-010's shipped wording word for word.
- `pnpm build` clean; lib re-emits committed.

## Depends

TASK-010 (wording is fixed there first).

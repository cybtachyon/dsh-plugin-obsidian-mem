# TASK-002: constants-two-budgets

Define the two budget constants in core with one bare-literal witness each.

## Files

- `packages/core/src/constants.ts`
- `packages/core/tests/constants.spec.ts`
- re-emitted `packages/core/lib/**` (tracked)

## Change spec

1. Add `export const RECALL_SPEND_TOKENS = 40_000` beside
   `GLOBAL_MEMORY_TOKENS`. Doc comment states, per house shape: it caps the
   recall tokens injected across all four paths (turn-start recall, Read-tool
   intercept, Think-stream intercept, pinned `GLOBAL.md`); the gate compares
   the summed live per-session counters, so the window spans every session
   since the last successful `memory_dream` run or host restart; over the cap
   every path trims to what still fits. Sizing: findings §11/§12 union mean
   31,476.50 x 1.25 = 39,345.6, raised to 40,000 (15.3% of a 262,144 window;
   +1.8% over the outgoing 39,300).
2. Change `GLOBAL_MEMORY_TOKENS` to `2_860`, the final default measured by
   TASK-001 (findings §15: 52,663 union channel tokens over 23 memory-active
   completed cycles = 2,289.6956 mean, x 1.25, three significant figures;
   1.1% of a 262,144 window). Rewrite its doc comment: it budgets the
   memory a turn start injects in one development cycle (a depth-0 root plus
   its subagents): each vault's pinned `GLOBAL.md`, the turn-start recall
   package, and the guidance line; the window resets when a new root session
   registers; over budget nothing is suppressed, the excess raises the
   compaction recommendation (audit `budget.over`, card meter, dream plan).
   Provenance: findings §15.
3. `constants.spec.ts` "carries the plan-specified budgets": add
   `expect(RECALL_SPEND_TOKENS).toBe(40_000)`; keep the
   `GLOBAL_MEMORY_TOKENS` witness as a bare literal at the TASK-001 final
   default. Update the provenance comment: Budget A cites §11/§12, Budget B
   cites §15.

## Definition of Done

- Both constants defined; two bare-literal witnesses; `pnpm build` clean and
  its lib re-emits committed with the src change.

## Depends

TASK-001 (the final Budget B value).

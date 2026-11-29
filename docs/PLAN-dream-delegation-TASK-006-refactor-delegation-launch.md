# TASK-006: Refactor: delegation launch code

Review the files touched by the previous 4 commits and identify the following code risks:
 - **Multiple Sources of Truth**: Same calculations done in multiple places.
 - **Duplicate Code**: Nearly-identical code in multiple methods.
 - **Bloaters**: Too many things done in a single method or class.
 - **Data Clumps**: Single variables that travel in a group for multiple methods.
 - **Shotgun Edits**: Commits with singular changes that touch multiple files.
 - **Feature Envy**: Method where over 50% of the code manipulates a different class.
 - **Magic Numbers**: Literals without context in method bodies.
 - **Overengineering**: Methods with single lines of code or slim classes.
Then address and resolve each risk.

Scope: `packages/service/src/dream.ts`,
`packages/service/src/dream-gateways.ts`, `packages/service/src/service.ts`
as touched by TASK-001..TASK-004. Checks worth naming explicitly:

- The preset id and the row package-name strings live in exactly one place
  (`dream.ts` definition + `DREAM_AGENT_PRESET_ID`); tests may pin them
  verbatim (test-pinning is a deliberate second voice, not a second source).
- The memoized state machine stays three-valued and total; no parallel
  boolean flags next to it.
- The `setup` composition does not fork the isolation logic into a copy.
- Gateway mirrors stay in `dream-gateways.ts`; no structural type drifts
  into `dream.ts`.

Refactors land as one commit only if a risk actually needs fixing; then
record findings (including "none" verdicts per risk) in the commit message.

## Definition of Done

- Either a refactor commit with per-risk verdicts in the message, or a docs
  check-off commit recording the per-risk verdicts.
- `pnpm build` + `pnpm test packages/service` + `pnpm lint` exit 0, tree
  clean.
- Check the box.

Depends on: TASK-004 (reviews its commits; run before the gate sweep).

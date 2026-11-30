# TASK-004: Refactor: launch identity boundary review

Review the files touched by the previous 3 commits and identify the following code risks:
 - **Multiple Sources of Truth**: Same calculations done in multiple places.
 - **Duplicate Code**: Nearly-identical code in multiple methods.
 - **Bloaters**: Too many things done in a single method or class.
 - **Data Clumps**: Single variables that travel in a group for multiple methods.
 - **Shotgun Edits**: Commits with singular changes that touch multiple files.
 - **Feature Envy**: Method where over 50% of the code manipulates a different class.
 - **Magic Numbers**: Literals without context in method bodies.
 - **Overengineering**: Methods with single lines of code or slim classes.
Then address and resolve each risk.

## Scope note

The files in scope are the two source files and the specs touched by TASK-001
through TASK-003: `packages/service/src/dream-gateways.ts`,
`packages/service/src/dream.ts`, `packages/service/tests/dream.spec.ts`,
`packages/service/tests/dream-testkit.ts`. Two named risks deserve a deliberate
verdict rather than a reflexive fix:

- Duplicate Code against `packages/events/src/host.ts` `InjectedUserMessage`
  and `makeNoticeMessage`, the events-package mirror of the same harness
  message. The two packages share no source dependency by design (each mirrors
  the host objects it touches, per the AGENTS.md package boundaries), so a
  cross-package hoist is out of scope; record the verdict.
- Overengineering: a message-builder module or an id/role defaulting layer
  serving one call site is a reject.

## Definition of Done

- Every listed risk carries a one-line verdict in the task result: fixed, or
  clean with the reason.
- Any code change is committed; `pnpm build`, `pnpm test packages/service`, and
  `pnpm lint` exit 0 afterwards.

## Dependencies

- TASK-001, TASK-002, TASK-003. Blocks TASK-007.

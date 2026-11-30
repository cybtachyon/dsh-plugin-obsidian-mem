# TASK-015: gate-sweep

Run the full gate set over the whole plan range and map the four acceptance
checks to their shipped tests.

## Change spec

1. From the repo root, run and record: `pnpm build` (twice; the second run
   proves zero lib drift), `pnpm test`, `pnpm test:coverage` (floors 85/85/
   78/85), `pnpm lint`, the AGENTS.md NodeNext grep (must print nothing), and
   `prek run --files` over every path in the plan's commit range.
2. Map each acceptance check to the named tests that enforce it:
   - Raising `budgets.recallSpendTokens` changes injected volume on all
     four paths: the turnStart and both intercept specs from
     TASK-007/TASK-008.
   - Budget B firing never removes memory: the turnStart spec from
     TASK-007.
   - Compacting `GLOBAL.md` lowers Budget B's reading next cycle (pinned
     size feeds only the B counter; the cycle-reset spec from TASK-006
     bounds the window), and a dream run resets Budget A (registry spec
     from TASK-005 + the service `onRunSucceeded` wiring from TASK-009).
   - Both meters readable on the card without an audit: the section spec
     from TASK-012.
3. Record the sweep (figures, HEAD range) in the commit body of the
   check-off commit.

## Definition of Done

- All gates exit 0; zero lib drift on the confirming build; the acceptance
  map is recorded; the plan index shows every task checked.

## Depends

All prior tasks.

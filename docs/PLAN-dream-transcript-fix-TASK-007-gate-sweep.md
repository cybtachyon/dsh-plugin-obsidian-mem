# TASK-007: Gate sweep over the final tree

## Context

The writer fix, its specs, and the refactor verdict are all in. Run the repo
gates once over the whole tree at a clean working state and record the numbers,
including the committed `lib` artifacts this repo tracks.

## Steps

1. Confirm the working tree is clean before starting; note `git rev-parse HEAD`.
2. Run from the repo root, in order: `pnpm build`, `pnpm test`,
   `pnpm test:coverage`, `pnpm lint`.
3. Run the two greps AGENTS.md and `PLAN-dream-transcript-fix.md` name: the
   NodeNext specifier grep and
   `grep -rn "import .*@deepseek-ai/dsh" packages/*/src`.
4. Run `prek run --files` over every path in `git diff --name-only <plan-base>..HEAD`
   (the plan base is the blueprint commit).
5. Report any `lib` drift `pnpm build` produced as its own commit (the repo
   tracks `packages/*/lib`); if the build left drift uncommitted, the gate is
   not green.
6. Record the exact test counts and compare them to the last recorded full-suite
   baseline in the repository history, explaining any delta as this plan's
   specs only.

## Definition of Done

- Every gate exits 0; the coverage run clears the `vitest.config.ts` floors.
- Both greps print nothing.
- `prek run --files` passes over the full plan path list.
- After the final commit, `git status --porcelain` is empty.
- The task result states the counts, the plan commit range, and the head SHA.

## Dependencies

- TASK-004, TASK-006. Blocks TASK-008.

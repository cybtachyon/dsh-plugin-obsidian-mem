# TASK-006: gate sweep

From the repo root:

1. `pnpm build` (tsc -b --force + client bundle + verify-emit; tree clean
   afterwards except tracked `packages/*/lib` updates, which are committed).
2. `pnpm test` (full vitest run green).
3. `pnpm lint` (eslint whole repo, run isolated from other commands).
4. NodeNext grep:
   `grep -rn "from '\.\{1,2\}/[^']*\.tsx\?'" packages/*/src` prints nothing.
5. `prek run --files <every path touched in this plan's range>`.

Commit any lib drift. Definition of Done: every gate green, recorded in the
commit message; the working tree is clean.

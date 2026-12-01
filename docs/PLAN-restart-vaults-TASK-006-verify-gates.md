# TASK-006: full verification gates

Run from the repo root, all green:
1. `pnpm build` (tsc -b --force, build-client.mjs, build-format.mjs,
   verify-emit.mjs).
2. `pnpm test` (vitest run, coverage thresholds 85/85/78/85 via
   `pnpm test:coverage`).
3. `pnpm lint` (eslint .).
4. `git status --short` clean for tracked emit (packages/*/lib,
   dsh/client.js committed; no stale lib without src sibling).
5. `grep -c "node:" dsh/client.js` prints 1.
6. `prek run --files <staged paths>` equivalent already satisfied per
   commit; confirm the tree is commit-clean.

Definition of Done: every gate green; report the host-restart instruction
to the parent so the user can verify the live card (profile install is the
repo symlink: build + restart, no bundle reinstall).

Dependencies: all previous tasks.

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

## Gate results (2026-11-30, run from HEAD 265324f on main)

1. `pnpm build`: pass. `wrote dsh/client.js (61050 bytes)`;
   `verify-emit: 288 tsc artifacts intact across 6 packages; 3 prompt
   carriers byte-exact`.
2. `pnpm test`: pass. 58 test files passed, 1 skipped
   (`packages/service/tests/milvus-live.spec.ts`, gated behind `RUN_LIVE`);
   1341 tests passed, 2 skipped.
3. `pnpm test:coverage`: pass. Totals statements 95.12 / branches 88.98 /
   functions 93.72 / lines 95.30 against the floors 85 / 78 / 85 / 85 in
   `vitest.config.ts`.
4. `pnpm lint`: pass. `eslint .` silent, exit 0, run isolated after the
   coverage job finished so no concurrent `coverage/` write raced the eslint
   glob scan.
5. `git status --short`: empty after the build, so the committed emit is
   stable under a rebuild (no stale `lib` without a `src` sibling; the
   verify-emit step checks that contract in gate 1).
6. `grep -c "node:" dsh/client.js`: prints 1.
7. `jactionlint`: skipped, no workflow files touched. `git diff --name-only
   cfc89ca..HEAD` spans the whole plan range and lists no `.github/workflows`
   path.

`git log --oneline main -8` at the start of the sweep:

```
265324f refactor(service): give the default-vault registry facts one named home each (PLAN-restart-vaults TASK-005)
beb1e93 feat(client): explain the lazy-start inactive state under the Indexer row (PLAN-restart-vaults TASK-004)
021afe6 docs(plan): fold TASK-002/003 carry-over risks into the refactor pass scope
f834dd1 test(service): pin restart-time vault registry visibility in the service suite (PLAN-restart-vaults TASK-003)
4ed3442 fix(service): include the on-disk provisioned default vault in the restart-time registry view (PLAN-restart-vaults TASK-002)
5288ee8 fix(service): answer status() vaults through the read-only loadRegistry seam (PLAN-restart-vaults TASK-001)
ec1665b docs(plan): blueprint for the restart-time vault registry visibility fix
cfc89ca chore: retire the findings-ledger plan scaffold
```

No gate revealed a repo defect; nothing pre-existing surfaced during the
sweep.

Host verification left to the user (the agent never restarts the host): the
profile install is the repo symlink, so the live card needs a host restart
only, no bundle reinstall. After a restart and before any memory tool call,
the card should show the persisted vault rows plus the new hint line under
the `inactive` badge.

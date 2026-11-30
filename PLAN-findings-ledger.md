# PLAN-findings-ledger

Objective: work the findings ledger F1-F13 of
`docs/research/honest-signals-acceptance-2026-11-30.md` plus the two new
items F14-F15. Each finding gets its own commit resolving it, or an
explicit refusal recorded in the closing ledger edit. The ledger file is
updated in place with a one-line disposition (resolved / deferred /
refused) and its commit per F entry.

## Verification guidelines

- Gates: `pnpm build` twice with `git status --porcelain` empty after each
  (zero lib drift; `packages/*/lib` and `dsh/client.js` are tracked, so
  every src/client change rides its rebuilt artifact in the same commit);
  `pnpm test`; `pnpm test:coverage` clearing the vitest.config.ts floors
  (85/78/85/85); `pnpm lint` (repo-wide only, never a subset);
  `prek run --files <paths>` before every commit.
- Per-commit policy: every task commit runs build + full `pnpm test` +
  `pnpm lint` + prek over the staged paths. The coverage gate is measured
  once at the closeout task; no task may drop the totals below the floors.
- Commit messages follow the history's conventional style
  (`fix(service): ...`, `test(core): ...`, `refactor(service): ...`).
  They carry no assistant attribution (the commit-msg hook rejects
  `claude|anthropic`, case-insensitive).
- Tests-tier typecheck (F1's gate): the throwaway
  `tsconfig.testscheck.json` recipe per package; strays are `git clean`ed
  afterwards and `node scripts/verify-emit.mjs` must report artifacts
  intact. Any NEW error beyond the fixed line is a regression.
- Never `git commit --no-verify`. Never touch `pnpm dedupe`-style tooling.
- Model-facing tool description changes load the `agent-experience` skill
  first (F6, F14, F15).

## Task dependencies

- TASK-002 follows TASK-001 (same file, `config.spec.ts`).
- TASK-005 follows TASK-004 (both edit `service.ts`; F2 moves first).
- TASK-007 sweeps the TASK-004/005/006 commits.
- TASK-010 (F7) and TASK-011 (F15) both edit `tools/src/write.ts` guards;
  010 lands first.
- TASK-013 (F11) and TASK-014 (F14) both edit `dream.ts` and the live
  `~/.dsh/obsidian-mem-db/dream-prompt.md`; 013 lands first.
- TASK-012 sweeps the TASK-008/009/010/011 commits.
- TASK-016 (closeout) lands last; it is the only commit allowed to touch
  the ledger, and it records every F disposition with its commit hash.
- TASK-015 (F8) is vault-side: its commits live in the vault repo, not
  this repo; its ledger line cites vault commit hashes.

## Questionnaire answers (recorded 2026-11-30)

1. F3: **Share via a core `object-path` module.** One walker in
   `packages/core/src/object-path.ts`; the client value-imports the leaf
   path (inlines into the bundle; no node dependency), and `card-settings`
   drops its copy. Rebuild `dsh/client.js`.
2. F5: **Adopt the `positiveInteger` rule** for the seven `budgets.*`
   knobs (validator report + spec pins + card tooltip copy). Consistency
   with the sibling integer knobs; a fractional budget is a config bug.
3. F6: **Model `aliases` as a ninth key.** `aliases` joins `NoteMeta`,
   `NOTE_FRONTMATTER_KEYS`, `orderedMeta`, `parseNote`, `validateMeta`,
   the `memory_write` parameters, and `memory_read` rendering. Obsidian's
   alias convention becomes modelled; the audit already reads it.
4. F7: **Accept the bare vault root as the new-note directory.** The
   root IS the note root; one guard special-case in `write.ts`; core
   membership truth unchanged.
5. F9: **Fold `service.write()` into `applyWrite`.** `validateMeta`'s
   error-throw moves into `applyWrite`; `write()` deleted; tests and
   AGENTS.md repointed to the single note-write primitive.
6. F14: **`git_history` + `git_branches` on named repo paths**, riding the
   core `MemoryGit` argv-only boundary. Two ops: recent commit subjects
   (optionally path-filtered, catches version bumps) and branch names with
   a merged-into-`main` boolean. Read-only, absolute-path + isRepo
   validated, never on the write lane.
7. F15: **Params optional; execute enforces per target.** `required`
   shrinks to `path` + `contents`; note writes missing the meta params get
   a refusal naming them; `.INTENTS.md` writes land the body verbatim
   (shared vaults only), and read-only vaults deny.
8. F12: **Decide now: plan to enable.** The ledger records the intent to
   enable real keyword refinement after the next host restart and live
   pass; no code change in this plan. Disposition: deferred (decision
   recorded).

## Tasks

### Phase A: tests-tier and audit micro-fixes

 - [x] [TASK-001-f1-computed-key-fix](docs/PLAN-findings-ledger-TASK-001-f1-computed-key-fix.md)
 - [x] [TASK-002-f10-strictequal-sweep](docs/PLAN-findings-ledger-TASK-002-f10-strictequal-sweep.md)
 - [x] [TASK-003-f4-audit-index-set](docs/PLAN-findings-ledger-TASK-003-f4-audit-index-set.md)

### Phase B: service module refactors

 - [x] [TASK-004-f2-write-advisories-module](docs/PLAN-findings-ledger-TASK-004-f2-write-advisories-module.md)
 - [x] [TASK-005-f9-write-seam-fold](docs/PLAN-findings-ledger-TASK-005-f9-write-seam-fold.md)
 - [ ] [TASK-006-f3-walker-shared-home](docs/PLAN-findings-ledger-TASK-006-f3-walker-shared-home.md)
 - [ ] [TASK-007-refactor-phase-b](docs/PLAN-findings-ledger-TASK-007-refactor-phase-b.md)

### Phase C: config and format boundaries

 - [ ] [TASK-008-f5-budgets-positive-integer](docs/PLAN-findings-ledger-TASK-008-f5-budgets-positive-integer.md)
 - [ ] [TASK-009-f6-model-aliases-key](docs/PLAN-findings-ledger-TASK-009-f6-model-aliases-key.md)
 - [ ] [TASK-010-f7-note-root-directory](docs/PLAN-findings-ledger-TASK-010-f7-note-root-directory.md)

### Phase D: intents write boundary

 - [ ] [TASK-011-f15-intents-write](docs/PLAN-findings-ledger-TASK-011-f15-intents-write.md)
 - [ ] [TASK-012-refactor-phase-cd](docs/PLAN-findings-ledger-TASK-012-refactor-phase-cd.md)

### Phase E: dream reach

 - [ ] [TASK-013-f11-dream-fetch](docs/PLAN-findings-ledger-TASK-013-f11-dream-fetch.md)
 - [ ] [TASK-014-f14-dream-forgetting-ops](docs/PLAN-findings-ledger-TASK-014-f14-dream-forgetting-ops.md)

### Phase F: vault-side

 - [ ] [TASK-015-f8-vault-sweep](docs/PLAN-findings-ledger-TASK-015-f8-vault-sweep.md)

### Closeout

 - [ ] [TASK-016-ledger-closeout](docs/PLAN-findings-ledger-TASK-016-ledger-closeout.md)

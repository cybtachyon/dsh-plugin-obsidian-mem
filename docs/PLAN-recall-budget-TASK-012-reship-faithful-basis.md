# TASK-012 — Re-ship the default at the faithful charge basis

Parent: [PLAN-recall-budget](../PLAN-recall-budget.md)

Depends on: TASK-003, TASK-004, TASK-005, TASK-006, TASK-010. Blocks: TASK-007.

Inserted by the parent agent on 2026-11-29 after TASK-010 (613aca0) settled the
charge policy: the plugin charges every `injectNotice` at hand-off, and the
durable `user/message` form plus the `agent/inbox/spliced` `data.inserted[]` form
share one message id, so the faithful family is the message-id union charged
once. TASK-001 scored the durable form only.

## Why this task exists

The shipped 41,100 derives from `689,966 / 21 = 32,855.52`. TASK-010 measured the
union basis at `692,483 / 22 = 31,476.50`, and the plan's own rule (average of
completed memory-active cycles, plus 25%, three significant figures) then yields
**39,300**, 4.4% lower. Leaving 41,100 in place would keep a shipped constant that
no longer derives from the recorded basis, which is the same drift this plan was
written to remove. The 4.4% distance is well inside the estimator's uncertainty,
so there is no behavioral risk either way; the tie-breaker is derivability.

## Work

1. `packages/core/src/constants.ts`: `GLOBAL_MEMORY_TOKENS = 41_100` to `39_300`.
   Update the doc comment's arithmetic to the union basis: mean 31,476.50
   injected tokens per memory-active completed development cycle over 22 cycles,
   plus the 25% buffer, three significant figures, citing
   `docs/research/recall-budget-sizing-findings.md` (its §11 decision record and
   §12 charge policy). Keep the comment's existing shape and length; do not
   restate the whole policy.
2. Move every literal that restates the default, each in this one commit:
   - `packages/core/tests/constants.spec.ts` the pinned digit (keep it a bare
     literal, it is the independent witness; keep its provenance comment, update
     only the number and the cited mean),
   - `packages/client/src/sections/configuration.tsx` the
     `budgets.globalMemoryTokens` placeholder copy (the tooltip is already
     correct, leave it),
   - `README.md` the knob row's default column (the description is already
     correct).
3. Fixtures now read `DEFAULT_BUDGETS` after TASK-006 and must need no edit.
   Confirm it; if a fixture hardcodes 41100, report it rather than editing.
4. `pnpm build` twice, so the tracked emit rides this commit:
   `packages/core/lib/constants.{js,d.ts,js.map,d.ts.map}`,
   `packages/service/lib/config.d.ts`, `dsh/client.js`,
   `packages/client/lib/sections/configuration.js` and its map.
5. `docs/research/recall-budget-sizing-findings.md`: TASK-010's §12 recommends
   keeping 41,100 and the parent overruled that on derivability grounds. Append a
   short §13 that states the shipped value, the arithmetic that yields it, and the
   reason the recommendation was overruled (a shipped constant must derive from
   the recorded basis; a 4.4% distance is inside the estimator's uncertainty, so
   the tie-breaker is derivability, not the number). Do not rewrite §11 or §12:
   they are the historical record, and §13 closes the loop.

## Definition of Done

- `grep -rn "41_100\|41100" packages/*/src packages/client/src README.md` prints
  nothing.
- `grep -n "GLOBAL_MEMORY_TOKENS = " packages/core/src/constants.ts
  packages/core/lib/constants.d.ts` prints `39_300` and `39300`, and
  `packages/service/lib/config.d.ts` reads `readonly globalMemoryTokens: 39300`.
- `pnpm test` reports the baseline with zero failures (55 files, 54 passed,
  1 skipped; 1163 tests, 1161 passed, 2 skipped), `pnpm lint` exits 0, and a
  second `pnpm build` leaves `git status --porcelain` empty.
- The commit contains exactly the four edited files plus their re-emitted
  artifacts and this plan's check-off.

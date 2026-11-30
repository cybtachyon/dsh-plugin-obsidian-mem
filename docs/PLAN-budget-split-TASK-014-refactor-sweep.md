# TASK-014: Refactor: post-implementation review

Review the files touched by every commit from the blueprint (b7cc495)
through HEAD and identify the
following code risks:
 - **Multiple Sources of Truth**: Same calculations done in multiple places.
 - **Duplicate Code**: Nearly-identical code in multiple methods.
 - **Bloaters**: Too many things done in a single method or class.
 - **Data Clumps**: Single variables that travel in a group for multiple
   methods.
 - **Shotgun Edits**: Commits with singular changes that touch multiple
   files.
 - **Feature Envy**: Method where over 50% of the code manipulates a
   different class.
 - **Magic Numbers**: Literals without context in method bodies.
 - **Overengineering**: Methods with single lines of code or slim classes.
Then address and resolve each risk.

## Scope notes for this plan

- The two headroom computations (turnStart, readIntercept, thinkIntercept)
  are the prime duplicate-code candidate: if the third copy lands, extract
  the headroom helper into `toolkit.ts` (or keep one shared helper) so the
  strictly-over arithmetic and clamping live in one place.
- The trim loop (whole-block fit) in the three recall paths is the second
  candidate for one shared helper.
- Card placeholder literals vs `DEFAULT_BUDGETS`: the spec pins them; keep
  the shape but check no new literal drifted.
- Do NOT "fix" the legitimate Budget A window wording: service.ts
  `recallSpendIndex` doc and `packages/service/lib/service.js` genuinely
  describe the dream/restart window (fe6dddb finding c).
- Sweep the stale provenance comment above `budgetOverRemediation` in
  audit.ts: it still cites the turn-end reminder deleted in 98e8e9b
  (fe6dddb finding d).
- `packages/tools/tests/dream.spec.ts` `planFixture()` (~line 32) embeds an
  echo of the service `renderPlanText` headroom sentence that drifted in
  every wording change (hand-moved again in 69657e6). Consider a shared
  witness or cross-tier pin so the three-side move (audit fixture detail +
  dream fixture echo + renderer pins) stops recurring (69657e6 finding 3).
- The two `BUDGET_CYCLE_WINDOW` / `BUDGET_CYCLE_RESET` consts exported from
  service audit.ts (69657e6) are approved single-source shape; do not
  re-privatize them. Constraint (2a978a3 finding a): the browser card can
  never import them (service audit.ts pulls node:fs at top level;
  build-client.mjs is platform:'browser'), so the card window clauses stay
  literals pinned against the consts in client specs. True browser-side
  single source needs a node-import-free home (core) for the consts.
- Card copy candidates (2a978a3): the indexStatus "Budgets" summary row
  lists turn recall / global / topK caps but omits the recallSpendTokens
  cap (finding c); bundle.spec "ships the card surface" copy pins do not
  cover the new meter labels or 'Turn-start memory tokens' (finding d).
- Optional sweep cleanup: packages/client/tests/testkit.ts fakeReact never
  executes function components; a shared component-rendering helper would
  remove per-spec boilerplate (2a978a3 finding b).
- Docs drift queued by 5ffd51b: findings §14.4 still lists three
  now-closed defects in present tense ("5.5% of the spend", "remedy
  prescribes compaction", "Suppression is silent"); §14.3/§14.4 file:line
  pointers are pre-split and drifted (§16 carries the current ones);
  README feature bullet (~line 58) still reads "within the global memory
  budget" singular. Annotate/fix all three in this sweep.
- Known open items stay open (not this task): the envelope-markup charge,
  the context-window bound, moving the probes into the repo.

## Definition of Done

- One commit per resolved risk (or a recorded verdict "no risk" per
  category); gates stay green; lib re-emits committed.

## Depends

TASK-013 (all code in the range is final).

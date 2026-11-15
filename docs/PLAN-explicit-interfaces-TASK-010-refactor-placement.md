# TASK-010 — Refactor: review the Phase 2 placement moves (tasks 002-006)

Review the files touched by the previous 5 commits and identify the following
code risks. Pin: the 5 commits are the Phase 2 placement moves 796ecef,
bddd2ba, 44fbfe4, fb871a7, fd1f37d (tasks 002-006); intervening plan-notes and
closure-docs commits are not review subjects.
 - **Multiple Sources of Truth**: Same calculations done in multiple places.
 - **Duplicate Code**: Nearly-identical code in multiple methods.
 - **Bloaters**: Too many things done in a single method or class.
 - **Data Clumps**: Single variables that travel in a group for multiple methods.
 - **Shotgun Edits**: Commits with singular changes that touch multiple files.
 - **Feature Envy**: Method where over 50% of the code manipulates a different class.
 - **Magic Numbers**: Literals without context in method bodies.
 - **Overengineering**: Methods with single lines of code or slim classes.
Then address and resolve each risk.

Waiver precedent: docs/research commits and byte-carrier lib emits are not
smell subjects. Record each adjudication in the findings doc.

Parent conventions for this review (as of 2026-11-15):
- docs/research/interface-explicitness-findings.md is the TASK-001 baseline
  snapshot and carries no landing annotations; the commits carry the landing
  record. Review the commits against the adjudication table, not for drift
  against the snapshot's declaration-site rows.
- TASK-004 intentionally reduced the ui barrel's public surface (the seven
  host shapes plus ObsidianMemRouteScope now come from ui/src/host.ts; zero
  importers broke, suite green). Treat as a deliberate boundary-file move
  under A2, not a regression, unless a card or test expects the barrel home.
- The ui trailing barrel row re-exporting service-owned ObsidianMemStatus is
  TASK-006's owned repoint (findings section 6); do not double-fix it here.
- TASK-005 adjudication to review: `IndexerLike` and `MilvusLauncherLike`
  remain on the service package barrel surface (re-exported from their new
  module homes) for public-API stability, though no in-repo importer outside
  the service package uses either name. Adjudicate keeping vs dropping from
  the barrel surface as part of this review.
- TASK-006 adjudication to review: `errorEnvelope` is exported from
  packages/ui/src/index.ts with zero consumers outside the module itself
  (client tests import only ROUTES/ROUTE_ERROR_CODES); its docblock claim
  about card tests pinning it is not exercised. Same barrel-surface shape as
  the TASK-005 pair; adjudicate keep vs drop here. TASK-006 deliberately kept
  it as out of scope.

DoD: adjudications recorded; any resolved risk committed (src + lib); gates
green.

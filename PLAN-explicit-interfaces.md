# PLAN-explicit-interfaces

Make every class in this plugin that structurally satisfies an interface say so
explicitly with an `implements` clause; refactor the interfaces that only match
their class partially (runtime-synthesized or cast-forced members) so interface
and class match 1:1; and place every interface next to its implementation, in a
standalone file when it has multiple implementations, and in core only when it
is implemented in 2+ packages. End by updating the TypeScript style guide
memory with the convention.

## Verification guidelines

- Follow the AGENTS.md gates; each code task ends with `pnpm build` clean
  (lib carriers committed with its src change), `pnpm test` green, and
  `pnpm lint` green. TASK-012 runs the full gate set (build, test, coverage
  thresholds, lint, prek).
- An `implements` clause is correct exactly when `tsc -b` accepts it against
  the baseline recorded in TASK-001; zero new type errors is the bar.
- Interface moves preserve the package dependency direction
  events/tools/ui/client → service → core and keep `core` framework-free
  (pure data + node builtins only, no cordis/dsh imports). A move that would
  invert the direction (a consumer could not import the new home) is blocked:
  adjudicate to the closest compliant placement and record it in the findings
  doc.
- No compatibility re-export aliases: when an interface moves, every importer
  repoints to the new home; the old declaration site is deleted (single source
  of truth).
- Module augmentations (`declare module` blocks: events `interface Events`,
  service `interface Context`) are host augmentations, not contracts; they are
  exempt from the placement rules and never move.
- Import specifiers follow the AGENTS.md NodeNext rule; run the AGENTS.md
  verification grep (must print nothing) at TASK-012.

## Questionnaire (closed)

### Q1 — Which interfaces move to core?

A1 answer: "All interfaces that are **IMPLEMENTED** in 2+ packages. If the
interface is only _used_ in 2+ packages, put it in the package that has the
implementation." (2026-11-15)

Consequences: no DTO relocation to core (DTOs are used, not implemented; each
stays with its producing package). Behavior seams implemented by exactly one
package move to that package's implementation file: `MemoryService`,
`MemoryEventsService`, `RouteService` (implemented by `ObsidianMemService`,
service.ts) move to `packages/service/src/service.ts`. `SessionRegistryView`
(only production implementation: `SessionRegistry`, events) cannot live in
events because service also consumes it and the direction is events → service;
adjudicated exception: it goes to core, the direction-compatible common
ancestor (recorded in the findings doc). Test-tier fakes declaring `implements`
do not count as implementations for placement; they are consumers of the
contract.

### Q2 — Externally-owned classes wrapped by local interfaces

A2 answer: "Understood, for externally owned classes that are being wrapped
with a local interface for typing or data-conciseness, ensure we move their
interfaces to their own file. If the interface is used by 2+ packages, move it
to core." (2026-11-15)

Consequences: no adapter classes; the `as unknown as` casts at external
boundaries stay. Every local interface whose implementation is external (host
cordis/dsh objects, Milvus SDK client, transformers.js extractor) moves to a
dedicated standalone file in its package (host-boundary file pattern,
`packages/tools/src/host.ts` is the existing precedent); core only when such an
interface is used by 2+ packages (inventory verifies; none expected).

### Q3 — Object-literal seam implementations

A3 answer: "Still move the interfaces either to the file where the
implementation is, or move it to a standalone if it is implemented in multiple
files. Add a docblock comment to the object literals or closures noting they
implement the Interface." (2026-11-15)

Consequences: `nodeServiceFs`, `nodeAuditFs`, `nodeManifestFs`,
`nodeIntentsFs`, the service `vaultFs()`/`probe` literal views, and
`createEmbedder()` stay literals/closures; each gains a docblock naming the
interface it implements; their interfaces sit next to the literal (or
standalone when implemented across files), except where the dependency
direction forbids it (core-declared seams consumed by core's own function
signatures, e.g. `ManifestFs`, `VaultFs`/`FsProbe`: stay in core, direction
adjudication recorded).

## Task index

### Phase 1 — Ground truth
 - [x] [TASK-001-inventory](docs/PLAN-explicit-interfaces-TASK-001-inventory.md)

### Phase 2 — Placement moves (rule 3 as answered)
 - [x] [TASK-002-service-views-implements](docs/PLAN-explicit-interfaces-TASK-002-service-views-implements.md)
 - [x] [TASK-003-session-registry-view](docs/PLAN-explicit-interfaces-TASK-003-session-registry-view.md)
 - [x] [TASK-004-external-boundary-files](docs/PLAN-explicit-interfaces-TASK-004-external-boundary-files.md)
 - [x] [TASK-005-indexer-launcher-views](docs/PLAN-explicit-interfaces-TASK-005-indexer-launcher-views.md)
 - [x] [TASK-006-literal-seam-docblocks](docs/PLAN-explicit-interfaces-TASK-006-literal-seam-docblocks.md)

### Phase 3 — Implements sweep (rule 1)
 - [ ] [TASK-007-implements-service](docs/PLAN-explicit-interfaces-TASK-007-implements-service.md)
 - [ ] [TASK-008-implements-events](docs/PLAN-explicit-interfaces-TASK-008-implements-events.md)
 - [ ] [TASK-009-implements-core-ui-client-tools](docs/PLAN-explicit-interfaces-TASK-009-implements-core-ui-client-tools.md)

### Phase 4 — Refactor reviews
 - [ ] [TASK-010-refactor-placement](docs/PLAN-explicit-interfaces-TASK-010-refactor-placement.md)
 - [ ] [TASK-011-refactor-implements-wave](docs/PLAN-explicit-interfaces-TASK-011-refactor-implements-wave.md)

### Phase 5 — Verification
 - [ ] [TASK-012-verify-gates](docs/PLAN-explicit-interfaces-TASK-012-verify-gates.md)

### Phase 6 — Memory
 - [ ] [TASK-013-memory-note](docs/PLAN-explicit-interfaces-TASK-013-memory-note.md)

## Task dependencies

- TASK-001 → every other task (inventory + baseline).
- TASK-002 → TASK-003 (both rewrite service.ts's import/interface block) →
  TASK-005 (same file again; IndexerLike/MilvusLauncherLike reference types
  that stay put).
- TASK-004 independent of 002/003/005 (touching disjoint files per the
  inventory's boundary-file list); still ordered after 001 and before the
  sweep.
- TASK-006 last of Phase 2 (records the direction adjudications from 002-005
  and adds the literal docblocks; touches only files the earlier tasks have
  settled).
- TASK-006 → TASK-007 → TASK-008 → TASK-009 (implements sweep, one package
  group at a time).
- TASK-005 → TASK-010 (reviews the Phase 2 commits); TASK-009 → TASK-011
  (reviews the Phase 3 commits).
- TASK-011 → TASK-012 → TASK-013.
- TASK-001 adjudication table may name further misplaced interfaces; the
  parent inserts remediation tasks after the task that owns the file.

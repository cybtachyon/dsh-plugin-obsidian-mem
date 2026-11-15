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
 - [x] [TASK-007-implements-service](docs/PLAN-explicit-interfaces-TASK-007-implements-service.md)
 - [x] [TASK-008-implements-events](docs/PLAN-explicit-interfaces-TASK-008-implements-events.md)
 - [x] [TASK-009-implements-core-ui-client-tools](docs/PLAN-explicit-interfaces-TASK-009-implements-core-ui-client-tools.md)

### Phase 4 — Refactor reviews
 - [x] [TASK-010-refactor-placement](docs/PLAN-explicit-interfaces-TASK-010-refactor-placement.md)
 - [x] [TASK-011-refactor-implements-wave](docs/PLAN-explicit-interfaces-TASK-011-refactor-implements-wave.md)

### Phase 5 — Verification
 - [x] [TASK-012-verify-gates](docs/PLAN-explicit-interfaces-TASK-012-verify-gates.md)

### Phase 6 — Memory
 - [x] [TASK-013-memory-note](docs/PLAN-explicit-interfaces-TASK-013-memory-note.md)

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

## Results (TASK-012, 2026-11-15)

Whole-repo gate set run at the post-TASK-011 tree (HEAD 2a43a96), plan
range `d228aea..HEAD` (203 touched paths). No src/lib change was needed:
every gate was green and every sweep matched the findings-doc verdicts.

Gates (verbatim):
- `pnpm build` exit 0: `tsc -b --force`, then "wrote dsh/client.js (59263
  bytes)", then "verify-emit: 280 tsc artifacts intact across 6 packages;
  3 prompt carriers byte-exact". `git status --porcelain` empty after the
  build (tree clean).
- `pnpm test` exit 0: 54 passed | 1 skipped files (55); 1132 passed | 2
  skipped tests (1134), equal to the post-TASK-003 (bddd2ba) baseline
  recorded in the task doc.
- `pnpm test:coverage` exit 0: All files 94.72 Stmts | 88.27 Branch |
  93.03 Funcs | 94.92 Lines, clearing the vitest.config.ts floors
  (lines 85, functions 85, branches 78, statements 85).
- `pnpm lint` exit 0 (`eslint .` silent). Caveat: one lint invocation run
  concurrently with `pnpm test:coverage` died inside eslint's globSearch
  (ENOENT against the churning `coverage/` dir); the isolated rerun was
  clean. A concurrency artifact, not a tree defect; do not run the two
  gates in parallel.
- AGENTS.md NodeNext verification grep over `packages/*/src` prints
  nothing.
- `prek run --files` exit 0 over all 203 `d228aea..HEAD` paths:
  trailing-whitespace, end-of-file, large-files Passed; jactionlint
  Skipped (the range touches no workflow file).
- Throwaway `tsconfig.testscheck.json` (root; composite false, noEmit,
  allowJs, allowImportingTsExtensions, rootDir "."; include the five
  non-client tests tiers; client tier excluded per this task's note)
  type-clean exit 0; deleted after the run, no stray tsbuildinfo. The
  allowJs row is load-bearing: prompt-emit-bytes.spec.ts and
  stale-lib-artifacts.spec.ts import the root `scripts/*.mjs`, and the
  no-allowJs recipe variant reports TS7016 on them (both specs predate
  the plan baseline).

Straggler sweeps:
- `grep -rn " implements " packages/*/src` lands exactly on the six
  plan-landed contract pairs, declared on four classes: ObsidianMemService
  implements MemoryService, MemoryEventsService, RouteService
  (service.ts:502; views at :337/:372/:408); SessionRegistry implements
  SessionRegistryView (sessions.ts:226); IndexerManager implements
  IndexerLike (indexer.ts:864); MilvusLauncher implements
  MilvusLauncherLike (milvus/launcher.ts:180). The only other matches are
  docblock prose (core/vaults.ts:56, core/manifest.ts:44,
  service/milvus/launcher.ts:175). No stray clause anywhere.
- All 27 moved interface names grep to exactly one declaration, each at
  its adjudicated home (service.ts trio; core/session-registry-view.ts;
  indexer.ts; milvus/launcher.ts pair; dream-gateways.ts quartet;
  ui/host.ts septet plus ObsidianMemRouteScope; client/host.ts quartet
  plus SlotsScope; tools/host.ts trio; milvus/client.ts pair). Zero
  compat-alias re-exports: every barrel row points at the new module home
  (core barrel `export * from './session-registry-view.js'`; service
  barrel IndexerLike/MilvusLauncherLike rows from their TASK-005 homes;
  tools barrel host.js block; ui trailing row only the ui-owned
  ScheduleCatalogRow after the TASK-006/010 repoint and drop).
- `as unknown as` sweep: seven cast sites, six interface-boundary casts
  all carrying in-code notes and findings-doc Rule-2 rows (service.ts
  :1071 and :1087 SDK `MilvusClient` to the search slice; :2063 to
  IndexWriter; embedder.ts:285 to FeatureExtractor; tools/index.ts:50 to
  MemoryPromptScope; ui/index.ts:937 to ObsidianMemRouteScope;
  milvus/client.ts:11 is a docblock mention). The seventh,
  service/card-settings.ts:95 `merged as unknown as Record<string,
  unknown>`, is a pre-existing settings-tree walker cast (introduced at
  6293796, an ancestor of the baseline) naming no plugin interface, so it
  is outside this plan's A2 list and findings-doc scope.

## TASK-013 close (2026-11-15, parent)

The style-guide memory note `typescript-declarative-best-practices.md`
(vault /home/derek/.dsh/obsidian-mem) gained an "Interface mechanics:
implements, 1:1 matching, placement" section stating the plan's settled
convention: declare `implements` for every structural satisfaction; interface
and class match 1:1 with no runtime-synthesized members; external-owner
objects stay behind commented boundary casts in dedicated boundary files;
placement runs implementation-file / standalone / core-implemented-in-2+-
packages, used-only stays with the implementer, literals get docblocks naming
their interface, test fakes are consumers, and direction-forced placements
carry a recorded adjudication. The note's empty index_title and
index_description frontmatter (invisible-hook trap) was restored in the same
write. All 13 tasks are checked; the plan is complete.

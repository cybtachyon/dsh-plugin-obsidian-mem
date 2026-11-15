# Interface explicitness findings — PLAN-explicit-interfaces TASK-001

Ground truth for the explicit-`implements` plan: every production class with the plugin
interfaces it structurally satisfies, every plugin-declared interface with its production
implementation, importer packages, and placement adjudication under the answered
questionnaire rules, every Rule-2 (runtime-synthesized / cast-forced) site, every
object-literal or closure seam implementation, and the gate baselines.

Baseline commit: `d228aea` (plan opened; no src changes in this task).

## Method (verdict derivation)

- Class-to-interface verdicts come from a throwaway tsc probe, one subclass per pair:
  `class _T<n> extends <Class> implements <Interface> {}` for every exported plugin
  interface x every production class (3145 pairs, plus the 17 `ScheduleCatalogRow`
  pairs, which a leading `export interface` scan missed because ui/index.ts re-exports
  it through a trailing `export type { ... }` block at ui/index.ts:1008). The probe ran
  under a copy of `tsconfig.base.json` settings (strict, exactOptionalPropertyTypes,
  noUncheckedIndexedAccess, NodeNext, DOM lib) against the `packages/*/src` modules.
  A pair is recorded as satisfied exactly when tsc reports no error for its line —
  the plan's stated bar ("an `implements` clause is correct exactly when tsc -b
  accepts it"). Every scratch file was deleted after the run; `git status --porcelain`
  is empty; no src, lib, or config file was touched.
- A first probe pass (3145 conditional-type assignability checks) passed 33 pairs and
  was kept as a cross-check: its 17 extra passes are all weak-type artifacts against
  all-optional interfaces (e.g. `ApiError` x `DreamStatePayload`, the
  `ChurnStressorOptions` family) that `implements` rejects with TS2559 "has no
  properties in common". The implements-form pass is the authority here.
- Non-exported interfaces (28) cannot be imported from another file, so the probe
  skipped them; each was read against the same-file classes. None is satisfied by a
  class: the service-private `VaultRegistryView` (needs a `vaults` property; the
  service exposes `listVaults()` only), `ProvisioningPass`, `PersistedSession`,
  `SessionsFile`, `DreamScoring`, `ThinkWatcher`, `AttemptState`, `ChildWatch`,
  `PortFileRecord`, `ExtractedSignals`, `ReplyKeywords`, the chunk.ts internal shapes,
  `FileRule`, `ErrorEnvelopeBody`, `SectionProps`, `SchedulePanelProps`, the ui
  `RouteDeps`/`RouteInput`/`RouteAnswer` trio are data/state records fed by literals in
  their own file (row: implementation column).
- Importer lists cover the `packages/*/src` tier only (parsed import statements).
  Test-tier fakes that declare or satisfy an interface are consumers, never
  implementations, per the Q1 answer.
- The two `declare module '@deepseek-ai/cordis'` blocks (events/host.ts `Events`,
  service/index.ts `Context`) are module augmentations: exempt, never move.

## 1. Production classes and the interfaces they structurally satisfy

All 17 production classes (`grep -rn "^\(export \)\?\(abstract \)\?class " packages/*/src`;
no class expressions or decorators exist in the tier; the only base class is cordis
`Service`). "incidental" marks a satisfaction that is a name or shape collision, not a
contract the class was written against; the Phase-3 sweep must not add `implements` to
incidental rows. The full satisfaction set is small because most plugin interfaces are
data shapes; `SlotSpec` (one required `name: string`) is satisfied by every `Error`
subclass and by the cordis `Service` subclass through the inherited `name` member.

| Class | Location | Base | Structurally satisfied plugin interfaces |
|---|---|---|---|
| `ApiError` | packages/client/src/api.ts:56 | extends Error | SlotSpec (packages/client/src/plugin.ts) — incidental only: inherited `Error.name` satisfies the single required `name: string`; declaring implements would be noise, excluded from the TASK-009 sweep |
| `MemoryGitError` | packages/core/src/memory-git.ts:171 | extends Error | SlotSpec — incidental (`Error.name`); sweep-excluded |
| `MemoryGit` | packages/core/src/memory-git.ts:252 | plain class | none |
| `SessionRegistry` | packages/events/src/sessions.ts:223 | plain class | SessionRegistryView (packages/service/src/service.ts:231) — intended view; TASK-003 moves the view to core and adds `implements`; WatchHandle (packages/service/src/indexer.ts:194) — incidental (`close()` collision); sweep-excluded |
| `DreamBusyError` | packages/service/src/dream.ts:259 | extends Error | SlotSpec — incidental; sweep-excluded |
| `DreamBlockedError` | packages/service/src/dream.ts:267 | extends Error | SlotSpec — incidental; sweep-excluded |
| `DreamOrchestrator` | packages/service/src/dream.ts:612 | plain class | none |
| `ObsidianMemService` | packages/service/src/service.ts:444 | extends cordis `Service` | MemoryService (packages/tools/src/host.ts:94) — intended view; TASK-002 adds `implements`; MemoryEventsService (packages/events/src/host.ts:236) — intended view; TASK-002 adds `implements`; RouteService (packages/ui/src/index.ts:263) — intended view; TASK-002 adds `implements`; SlotSpec — incidental (inherited `name`); sweep-excluded |
| `VaultIndexer` | packages/service/src/indexer.ts:287 | plain class | none. Not IndexerLike: missing `reindexAll` (IndexerLike is the IndexerManager slice). |
| `IndexerManager` | packages/service/src/indexer.ts:854 | plain class | IndexerLike (packages/service/src/service.ts:361) — intended view; TASK-005 moves the view next to the class and adds `implements` |
| `LlmRefiner` | packages/service/src/llm-refine.ts:68 | plain class | none |
| `MilvusDataDirLockedError` | packages/service/src/milvus/launcher.ts:147 | extends Error | SlotSpec — incidental; sweep-excluded |
| `MilvusForeignServerError` | packages/service/src/milvus/launcher.ts:150 | extends Error | SlotSpec — incidental; sweep-excluded |
| `MilvusLauncher` | packages/service/src/milvus/launcher.ts:168 | plain class | MilvusLauncherLike (packages/service/src/service.ts:353) — intended view; TASK-005 moves the view next to the class and adds `implements`; near-miss: does NOT satisfy MilvusProbe (missing getVersion/checkHealth/close) — correct: the probe is not the launcher's contract |
| `IndexOfflineError` | packages/service/src/search.ts:116 | extends Error | SlotSpec — incidental; sweep-excluded |
| `VaultGitManager` | packages/service/src/vault-git.ts:67 | plain class | none. Near-miss checked: AuditGitFacts is a per-vault data record, not a manager contract — not a satisfaction. |
| `RouteError` | packages/ui/src/index.ts:212 | extends Error | SlotSpec — incidental; sweep-excluded |

Pairs the plan text expects, verified with their failure chains:

- `ObsidianMemService` x `MemoryService` / `MemoryEventsService` / `RouteService`: all
  three PASS today; no drifted members were reported by tsc, so TASK-002 converges by
  declaration move plus the `implements` clause, with no behavior change expected.
- `SessionRegistry` x `SessionRegistryView`: PASS today even with
  `setThinkShotsPerTurn?` optional on the interface side (optional members never block
  a class); Rule-2 item 1 covers the mismatch direction.
- `VaultIndexer` x `IndexerLike`: FAIL (`reindexAll` missing). The view belongs to
  `IndexerManager` (PASS), which is what service.ts's `IndexerLike` doc comment says.
- `MilvusLauncher` x `MilvusProbe`: FAIL (`getVersion`, `checkHealth`, `close`
  missing). No satisfaction intended: the probe is a client-side slice, not the
  launcher's contract.

### TASK-007 CLOSED — the twelve service class rows above (2026-11-15)

No code change: the task re-verified the landed clauses and re-probed the
service satisfied set at the post-Phase-2 tree, confirming no new clauses
remain in `packages/service`.

- Landed clauses verified in place: `ObsidianMemService implements
  MemoryService, MemoryEventsService, RouteService` (service.ts:502; the
  three views declared beside the class at :337/:372/:408, TASK-002);
  `IndexerManager implements IndexerLike` (indexer.ts:864, interface at
  :848) and `MilvusLauncher implements MilvusLauncherLike`
  (milvus/launcher.ts:180, interface at :167), both TASK-005.
  `SessionRegistry implements SessionRegistryView` (events/sessions.ts:226)
  is the TASK-003 row's landed half; that row is an events class and closes
  with the events sweep (TASK-008). No other `implements` clause exists in
  `packages/service/src`.
- Re-probe: the TASK-001 implements-form probe re-run over the 12 service
  classes x 186 exported interfaces (2232 pairs; zero non-pair
  diagnostics). The satisfied set is exactly the 11 pairs the table
  records: the 5 intended view pairs landed above, `ObsidianMemService` x
  `SlotSpec` plus the five service `Error`-subclass x `SlotSpec` pairs
  (all six incidental, sweep-excluded per section 1), and nothing else.
  So `VaultGitManager`, `LlmRefiner`, `DreamOrchestrator`, and
  `VaultIndexer` satisfy no plugin interface and carry no clause, and
  `DreamBusyError`, `DreamBlockedError`, `MilvusDataDirLockedError`,
  `MilvusForeignServerError`, and `IndexOfflineError` stay clause-free
  as incidental-only rows, as recorded.
- Near-misses re-confirmed FAIL: `VaultIndexer` x `IndexerLike`
  (`reindexAll` missing), `MilvusLauncher` x `MilvusProbe`
  (`getVersion`/`checkHealth`/`close` missing), and `VaultGitManager`
  against `AuditGitFacts` (absent from the satisfied set).
- Line drift since the `d228aea` snapshot rows, recorded so the table
  stays readable: `ObsidianMemService` 444 -> 500, `DreamOrchestrator`
  612 -> 537, `DreamBusyError` 259 -> 260, `DreamBlockedError` 267 ->
  268, `VaultIndexer` 287 -> 283, `IndexerManager` 854 -> 864,
  `MilvusLauncher` 168 -> 180, `IndexOfflineError` 116 -> 111.
  `VaultGitManager`, `LlmRefiner`, and the two Milvus error classes are
  unchanged.

### TASK-008 CLOSED — the events class row above (2026-11-15)

No code change: the task re-verified the landed clause at the
post-Phase-2 tree and re-probed the events satisfied set, confirming no
clause beyond `SessionRegistryView` remains in `packages/events`.

- Class inventory: `grep -rn "^\(export \)\?\(abstract \)\?class "
  packages/events/src` returns exactly one production class,
  `SessionRegistry` (sessions.ts:226), and the only `implements` clause
  in `packages/events/src` is the TASK-003 row's landed half,
  `SessionRegistry implements SessionRegistryView`. No class
  expressions exist in the tier, matching section 1's baseline method.
- Re-probe: the TASK-001 implements-form probe re-run over the 1 events
  class x 186 exported interfaces (186 pairs; every diagnostic lands on
  a pair line as a TS2420 member-missing or TS2559 weak-type rejection;
  zero non-pair diagnostics; scratch probe files deleted, git status
  empty after). The satisfied set is exactly the 2 pairs the table
  records: `SessionRegistryView` (intended view, clause landed) and
  `WatchHandle` (incidental `close()` collision, left undeclared), and
  nothing else.
- Exclusions held: `WatchHandle` has zero references in
  `packages/events/src` (the pair is probe-only); `HookLogger`
  (events/host.ts:232) and `RouteLogger` (ui/host.ts:55) remain
  per-package host mirrors with zero cross-references into each
  other's package, not converged, per the section-6 note.
- Line drift since the `d228aea` snapshot rows, recorded so the table
  stays readable: `SessionRegistry` 223 -> 226; the events `HookLogger`
  section-6 line 273 -> 232 (TASK-002 moved `MemoryEventsService` out
  of `events/host.ts`); the class-table `SessionRegistryView` anchor
  (service.ts:231) is superseded by the TASK-003 home
  `packages/core/src/session-registry-view.ts:22`.
- Gates at closure: build/test/lint exits 0 (verify-emit 280 artifacts,
  `dsh/client.js` 59263 bytes unchanged, tree clean after build; 54
  passed | 1 skipped files of 55; 1132 passed | 2 skipped tests of
  1134, equal to the TASK-007 baseline), so no lib carrier moved.

### TASK-009 CLOSED — the core, ui, and client class rows above (2026-11-15)

No code change: the task re-verified the class inventories at the
post-Phase-2 tree and re-probed the four remaining classes' satisfied
sets, confirming no clause remains to add in `packages/core`,
`packages/ui`, `packages/tools`, or `packages/client`.

- Class inventory: `grep -rn "^\(export \)\?\(abstract \)\?class "
  packages/{core,ui,tools,client}/src` returns exactly four production
  classes: `MemoryGitError` (memory-git.ts:171), `MemoryGit`
  (memory-git.ts:253), `RouteError` (ui/index.ts:222), and `ApiError`
  (api.ts:56). `packages/tools/src` carries zero production classes, so
  the tools row of the sweep is vacuous (its `ToolDefinition` and
  `MemoryToolSpec` implementations are literals and casts, sections 2
  and 4). No class expressions or decorators exist in the tier,
  matching section 1's baseline method. The four packages carry zero
  `implements` clauses; the only two textual matches (core/vaults.ts:56,
  core/manifest.ts:44) are TASK-006 docblock prose.
- Re-probe: the TASK-001 implements-form probe re-run over the 4 classes
  x 186 exported interfaces (744 pairs; `ScheduleCatalogRow` is now
  inside the 186 because TASK-004 declared it exported at
  ui/host.ts:61). Every diagnostic lands on a pair line: 643 TS2420
  member-missing rejections, 90 TS2559 weak-type rejections, and 8
  TS2314 generic-type-argument rejections (`SegmentedOption<Value>` and
  `MemoryToolSpec<V>`, the tier's only two generic interfaces, x the 4
  classes; a bare clause cannot satisfy them); zero non-pair
  diagnostics; scratch probe files deleted, git status empty after. The
  satisfied set is exactly the 3 pairs the table records: `MemoryGitError`,
  `RouteError`, and `ApiError` x `SlotSpec` (all incidental inherited
  `Error.name`, left undeclared), and nothing else. `MemoryGit`
  satisfies no interface: the probe rejects even `SlotSpec` with
  "Property 'name' is missing", confirming its "none" row.
- `SlotSpec` exclusion held per the task doc: no class in the four
  packages declares `implements SlotSpec`. The satisfaction is only the
  inherited `Error.name` meeting the lone required `name: string` of a
  client card record type, not a contract any class was written against.
- Same-file non-exported interfaces (probe-unreachable per the method)
  read against their module's class: `RouteError` vs `RouteDeps`
  (ui/index.ts:241), `RouteInput` (:248), `RouteAnswer` (:254, lacks
  its `json` member), and `ScheduleRuns` (:628, lacks the `RouteRun`
  trio); `ApiError` vs `ErrorEnvelopeBody` (api.ts:154, lacks `error`,
  weak-type rejection). No satisfaction. The core non-exported shapes
  (`PartBudget`, `SplitterHeader`, `Entry`, `PartBase`, `FileRule`) and
  the client `SectionProps`/`SchedulePanelProps` share no module with
  any of the four classes, so no clause is even expressible.
- Line drift since the `d228aea` snapshot rows, recorded so the table
  stays readable: `MemoryGit` 252 -> 253, `RouteError` 212 -> 222;
  `MemoryGitError` and `ApiError` unchanged. The class-table `SlotSpec`
  anchor (client/plugin.ts) is superseded by the TASK-004 home
  `packages/client/src/host.ts:60`.
- Gates at closure: build/test/lint exits 0 (verify-emit 280 artifacts,
  `dsh/client.js` 59263 bytes unchanged, tree clean after build; 54
  passed | 1 skipped files of 55; 1132 passed | 2 skipped tests of
  1134, equal to the TASK-008 baseline), so no lib carrier moved.

## 2. Interface inventory with placement adjudication

Answered rules: implemented (production code; test fakes excluded) in 2+ packages ->
core; otherwise the implementing package, in the file where the implementation lives,
or a standalone file when implemented across multiple files; external-owner
implementations -> a dedicated standalone file in the consuming package (core only when
used by 2+ packages); direction-forced exceptions recorded; augmentations exempt.

Headline: NO plugin interface is implemented by production code in 2+ packages, so no
interface moves to core by the 2+-packages rule. Exactly one direction-forced exception
lands in core: `SessionRegistryView` (row below). Data-transfer interfaces imported by
2+ packages (`VaultEntry`, `MemorySearchResult`, `AuditReport`, `SearchRequest`,
`ObsidianMemStatus`, `GlobalBudgetReport`, `AuditRequest`, `DreamRequest`, `DreamPlan`,
`DreamRunSummary`, `CardSettingsView`, `CardEditableConfig`, `ExactSectionRequest`,
`ServiceFs`, `NoteMeta`, `VaultConfig`, `MemoryGitCommit`) are used, not implemented,
and stay with their producing package (Q1 consequence: no DTO relocation). Every
declared name below appears exactly once repo-wide (no duplicate interface names).

Cross-package importer sets are marked by the importer column listing 2+ packages.
The importer column includes same-package consumers; a dash means only the declaring
file uses the name.

### core (35 interfaces)

| Interface | Declaring file | Kind | Production implementation | src importer packages | Placement adjudication |
|---|---|---|---|---|---|
| `Chunk` | `packages/core/src/chunk.ts` | data shape | none (payload/record/options shape; producers answer object literals) | service | stays in declaring file (used, not implemented; Q1) |
| `ChunkInput` | `packages/core/src/chunk.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `ChunkOptions` | `packages/core/src/chunk.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `Entry` (not exported; file-private) | `packages/core/src/chunk.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `HeaderSpec` | `packages/core/src/chunk.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `PartBase` (not exported; file-private) | `packages/core/src/chunk.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `PartBudget` (not exported; file-private) | `packages/core/src/chunk.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `SplitterHeader` (not exported; file-private) | `packages/core/src/chunk.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `ChurnStressorOptions` | `packages/core/src/churn.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `RecalledSegment` | `packages/core/src/constants.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `ChunkIdParts` | `packages/core/src/idhash.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `FileRule` (not exported; file-private) | `packages/core/src/manifest.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `ManifestDirEntry` | `packages/core/src/manifest.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `ManifestFs` | `packages/core/src/manifest.ts` | seam (core-owned signature) | object literal `nodeManifestFs` (events/turnStart.ts:55) | events | stays in `packages/core/src/manifest.ts` (A3 direction adjudication: core scanner signature) |
| `WorkspaceManifest` | `packages/core/src/manifest.ts` | data shape | none (payload/record/options shape; producers answer object literals) | events | stays in declaring file (used, not implemented; Q1) |
| `GitRunOptions` | `packages/core/src/memory-git.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `GitRunResult` | `packages/core/src/memory-git.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `MemoryGitCommit` | `packages/core/src/memory-git.ts` | data shape | none (payload/record/options shape; producers answer object literals) | core, service | stays in declaring file (used, not implemented; Q1) |
| `MemoryGitOptions` | `packages/core/src/memory-git.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `MemoryGitStatus` | `packages/core/src/memory-git.ts` | data shape | none (payload/record/options shape; producers answer object literals) | service | stays in declaring file (used, not implemented; Q1) |
| `MemoryGitSyncGap` | `packages/core/src/memory-git.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `MetaValidation` | `packages/core/src/note.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `Note` | `packages/core/src/note.ts` | data shape | none (payload/record/options shape; producers answer object literals) | service | stays in declaring file (used, not implemented; Q1) |
| `NoteMeta` | `packages/core/src/note.ts` | data shape | none (payload/record/options shape; producers answer object literals) | service, tools | stays in declaring file (used, not implemented; Q1) |
| `TriggerInput` | `packages/core/src/triggers.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `TriggerVocabulary` | `packages/core/src/triggers.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `Triggers` | `packages/core/src/triggers.ts` | data shape | none (payload/record/options shape; producers answer object literals) | service | stays in declaring file (used, not implemented; Q1) |
| `ClassifiedPath` | `packages/core/src/vaults.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `FsProbe` | `packages/core/src/vaults.ts` | seam (core-owned signature) | closure-built literals: service.ts:1570 (`loadRegistry`) | service | stays in `packages/core/src/vaults.ts` (A3 direction adjudication: core function signatures (`resolveVaults`, `provisionDefaultVault`) consume it) |
| `IntentsSeedResult` | `packages/core/src/vaults.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `VaultConfig` | `packages/core/src/vaults.ts` | data shape | none (payload/record/options shape; producers answer object literals) | service, tools | stays in declaring file (used, not implemented; Q1) |
| `VaultConfigLike` | `packages/core/src/vaults.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `VaultFs` | `packages/core/src/vaults.ts` | seam (core-owned signature) | closure-returned literal `vaultFs()` (service.ts:1946) | service | stays in `packages/core/src/vaults.ts` (A3 direction adjudication: provisioning/seed signatures) |
| `VaultRejection` | `packages/core/src/vaults.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `VaultResolution` | `packages/core/src/vaults.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |

### service (93 interfaces)

| Interface | Declaring file | Kind | Production implementation | src importer packages | Placement adjudication |
|---|---|---|---|---|---|
| `AuditDeps` | `packages/service/src/audit.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `AuditFs` | `packages/service/src/audit.ts` | seam (fs boundary) | object literal `nodeAuditFs` (audit.ts:261) | service | stays in `packages/service/src/audit.ts` |
| `AuditGitFacts` | `packages/service/src/audit.ts` | data shape | none (payload/record/options shape; producers answer object literals) | service | stays in declaring file (used, not implemented; Q1) |
| `AuditIssue` | `packages/service/src/audit.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `AuditNoteRow` | `packages/service/src/audit.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `AuditReport` | `packages/service/src/audit.ts` | data shape | none (payload/record/options shape; producers answer object literals) | client, service, tools, ui | stays in declaring file (used, not implemented; Q1) |
| `AuditRequest` | `packages/service/src/audit.ts` | data shape | none (payload/record/options shape; producers answer object literals) | service, tools, ui | stays in declaring file (used, not implemented; Q1) |
| `AuditedNote` | `packages/service/src/audit.ts` | data shape | none (payload/record/options shape; producers answer object literals) | service | stays in declaring file (used, not implemented; Q1) |
| `CollectionProbeResult` | `packages/service/src/audit.ts` | data shape | none (payload/record/options shape; producers answer object literals) | service | stays in declaring file (used, not implemented; Q1) |
| `DreamStateFile` (not exported; file-private) | `packages/service/src/audit.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `GlobalBudgetReport` | `packages/service/src/audit.ts` | data shape | none (payload/record/options shape; producers answer object literals) | client, service, tools | stays in declaring file (used, not implemented; Q1) |
| `VaultFsFacts` | `packages/service/src/audit.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `VaultInventory` | `packages/service/src/audit.ts` | data shape | none (payload/record/options shape; producers answer object literals) | service | stays in declaring file (used, not implemented; Q1) |
| `VaultStateInfo` | `packages/service/src/audit.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `CardEditableConfig` | `packages/service/src/config.ts` | data shape | none (payload/record/options shape; producers answer object literals) | client, service | stays in declaring file (used, not implemented; Q1) |
| `ConfigIssue` | `packages/service/src/config.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `DreamingSchedule` | `packages/service/src/config.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `MountedGitGroup` | `packages/service/src/config.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `MountedVaultEntry` | `packages/service/src/config.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `ObsidianMemConfig` | `packages/service/src/config.ts` | data shape | none (payload/record/options shape; producers answer object literals) | service | stays in declaring file (used, not implemented; Q1) |
| `ObsidianMemResolvedConfig` | `packages/service/src/config.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `ResolvedGitGroup` | `packages/service/src/config.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `ResolvedObsidianMemConfig` | `packages/service/src/config.ts` | data shape | none (payload/record/options shape; producers answer object literals) | service | stays in declaring file (used, not implemented; Q1) |
| `ResolvedVaultEntry` | `packages/service/src/config.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `DreamAgentHandle` | `packages/service/src/dream.ts` | seam (external owner) | host agent handle object returned by the gateway `create()` | — (declare-site use only) | move to `packages/service/src/dream-gateways.ts` (TASK-004) |
| `DreamAgentPromptScope` | `packages/service/src/dream.ts` | seam (external owner) | live agent context object handed to the launch `setup` callback | — (declare-site use only) | move to `packages/service/src/dream-gateways.ts` (TASK-004) |
| `DreamAgentRoute` | `packages/service/src/dream.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `DreamAgentsGateway` | `packages/service/src/dream.ts` | seam (external owner) | host `agents` service via `ctx.get('agents') as DreamAgentsGateway` (service.ts:1358) | service | move to a dedicated dream-boundary file `packages/service/src/dream-gateways.ts` (TASK-004) |
| `DreamCandidate` | `packages/service/src/dream.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `DreamDefaultModelGateway` | `packages/service/src/dream.ts` | seam (external owner) | host `agentDefaultModel` service via `ctx.get(...) as DreamDefaultModelGateway` (service.ts:1361) | service | move to `packages/service/src/dream-gateways.ts` (TASK-004) |
| `DreamDeps` | `packages/service/src/dream.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `DreamPlan` | `packages/service/src/dream.ts` | data shape | none (payload/record/options shape; producers answer object literals) | client, tools | stays in declaring file (used, not implemented; Q1) |
| `DreamRequest` | `packages/service/src/dream.ts` | data shape | none (payload/record/options shape; producers answer object literals) | service, tools, ui | stays in declaring file (used, not implemented; Q1) |
| `DreamRunHandle` | `packages/service/src/dream.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `DreamRunSummary` | `packages/service/src/dream.ts` | data shape | none (payload/record/options shape; producers answer object literals) | client, service | stays in declaring file (used, not implemented; Q1) |
| `DreamScoring` (not exported; file-private) | `packages/service/src/dream.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `DreamVectorTarget` | `packages/service/src/dream.ts` | data shape | none (payload/record/options shape; producers answer object literals) | service | stays in declaring file (used, not implemented; Q1) |
| `Embedder` | `packages/service/src/embedder.ts` | seam (model boundary) | closure factory `createEmbedder()` (embedder.ts:113) | service | stays in `packages/service/src/embedder.ts` |
| `EmbedderOptions` | `packages/service/src/embedder.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `IndexDirEntry` | `packages/service/src/indexer.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `IndexFileState` | `packages/service/src/indexer.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `IndexProgress` | `packages/service/src/indexer.ts` | data shape | none (payload/record/options shape; producers answer object literals) | service | stays in declaring file (used, not implemented; Q1) |
| `IndexRunSummary` | `packages/service/src/indexer.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `IndexState` | `packages/service/src/indexer.ts` | data shape | none (payload/record/options shape; producers answer object literals) | service | stays in declaring file (used, not implemented; Q1) |
| `IndexWriter` | `packages/service/src/indexer.ts` | seam (external owner) | Milvus SDK client object reached through `as unknown as` at service.ts:1990 | service | move to the Milvus boundary file `packages/service/src/milvus/client.ts` (TASK-004) |
| `IndexerFs` | `packages/service/src/indexer.ts` | seam (fs boundary) | object literal `nodeIndexerFs` (indexer.ts:159) | — (declare-site use only) | stays in `packages/service/src/indexer.ts` |
| `VaultIndexerOptions` | `packages/service/src/indexer.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `WatchHandle` | `packages/service/src/indexer.ts` | seam (watch boundary) | literals `{ close }` returned by `nodeWatchFactory` (indexer.ts) | — (declare-site use only) | stays in `packages/service/src/indexer.ts` (produced and consumed there) |
| `LlmRefineConfig` | `packages/service/src/llm-refine.ts` | data shape | none (payload/record/options shape; producers answer object literals) | service | stays in declaring file (used, not implemented; Q1) |
| `LlmRefinerOptions` | `packages/service/src/llm-refine.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `ReplyKeywords` (not exported; file-private) | `packages/service/src/llm-refine.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `MilvusProbe` | `packages/service/src/milvus/client.ts` | seam (external owner) | closure factory `probeFor()` (milvus/client.ts:106) wraps SDK clients; test stubs | service | stays in `packages/service/src/milvus/client.ts` (already the Milvus boundary file; single-file implementation) |
| `ChildWatch` (not exported; file-private) | `packages/service/src/milvus/launcher.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `LiteChild` | `packages/service/src/milvus/launcher.ts` | seam (node boundary) | node `ChildProcess` objects from `spawnLite()` (milvus/launcher.ts:402) | — (declare-site use only) | stays in `packages/service/src/milvus/launcher.ts` (justification recorded in section 2 note: node-builtin substrate, single consumer, no host/SDK boundary crossed) |
| `LiteSpawnOptions` | `packages/service/src/milvus/launcher.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `MilvusLauncherConfig` | `packages/service/src/milvus/launcher.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `MilvusLauncherOptions` | `packages/service/src/milvus/launcher.ts` | data shape | none (payload/record/options shape; producers answer object literals) | service | stays in declaring file (used, not implemented; Q1) |
| `MilvusStartResult` | `packages/service/src/milvus/launcher.ts` | data shape | none (payload/record/options shape; producers answer object literals) | service | stays in declaring file (used, not implemented; Q1) |
| `PortFileRecord` (not exported; file-private) | `packages/service/src/milvus/launcher.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `EnsureCollectionResult` | `packages/service/src/milvus/schema.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `SchemaOptions` | `packages/service/src/milvus/schema.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `ExactSectionRequest` | `packages/service/src/search.ts` | data shape | none (payload/record/options shape; producers answer object literals) | events, service | stays in declaring file (used, not implemented; Q1) |
| `FilterCriteria` | `packages/service/src/search.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `MemorySearchResult` | `packages/service/src/search.ts` | data shape | none (payload/record/options shape; producers answer object literals) | client, events, service, tools, ui | stays in declaring file (used, not implemented; Q1) |
| `SearchDependencies` | `packages/service/src/search.ts` | data shape | none (payload/record/options shape; producers answer object literals) | service | stays in declaring file (used, not implemented; Q1) |
| `SearchMilvus` | `packages/service/src/search.ts` | seam (external owner) | Milvus SDK client object reached through `as unknown as` at service.ts:1009 and :1024 | — (declare-site use only) | move to the Milvus boundary file `packages/service/src/milvus/client.ts` (TASK-004) |
| `SearchRequest` | `packages/service/src/search.ts` | data shape | none (payload/record/options shape; producers answer object literals) | events, service, tools, ui | stays in declaring file (used, not implemented; Q1) |
| `SearchRouteDispatch` | `packages/service/src/search.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `CardSettingsPatch` | `packages/service/src/service.ts` | data shape | none (payload/record/options shape; producers answer object literals) | ui | stays in declaring file (used, not implemented; Q1) |
| `CardSettingsView` | `packages/service/src/service.ts` | data shape | none (payload/record/options shape; producers answer object literals) | client, ui | stays in declaring file (used, not implemented; Q1) |
| `GlobalMemoryIndex` | `packages/service/src/service.ts` | data shape | none (payload/record/options shape; producers answer object literals) | service | stays in declaring file (used, not implemented; Q1) |
| `GlobalMemorySource` | `packages/service/src/service.ts` | data shape | none (payload/record/options shape; producers answer object literals) | events | stays in declaring file (used, not implemented; Q1) |
| `IndexerLike` | `packages/service/src/service.ts` | seam (indexer slice) | class `IndexerManager` (indexer.ts:854); probed PASS | — (declare-site use only) | move to `packages/service/src/indexer.ts` next to `IndexerManager` (TASK-005) |
| `MilvusLauncherLike` | `packages/service/src/service.ts` | seam (launcher slice) | class `MilvusLauncher` (milvus/launcher.ts:168); probed PASS | — (declare-site use only) | move to `packages/service/src/milvus/launcher.ts` next to `MilvusLauncher` (TASK-005) |
| `ObsidianMemDreamStatus` | `packages/service/src/service.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `ObsidianMemHooks` | `packages/service/src/service.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `ObsidianMemReadResult` | `packages/service/src/service.ts` | data shape | none (payload/record/options shape; producers answer object literals) | tools | stays in declaring file (used, not implemented; Q1) |
| `ObsidianMemStatus` | `packages/service/src/service.ts` | data shape | none (payload/record/options shape; producers answer object literals) | client, service, ui | stays in declaring file (used, not implemented; Q1) |
| `ObsidianMemWriteRequest` | `packages/service/src/service.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `ObsidianMemWriteResult` | `packages/service/src/service.ts` | data shape | none (payload/record/options shape; producers answer object literals) | tools | stays in declaring file (used, not implemented; Q1) |
| `ProvisioningPass` (not exported; file-private) | `packages/service/src/service.ts` | private data record | literals built in the provisioning flow (service.ts) | — (declare-site use only) | stays private in `packages/service/src/service.ts` |
| `ReadRegistryEntry` | `packages/service/src/service.ts` | data shape | none (payload/record/options shape; producers answer object literals) | tools | stays in declaring file (used, not implemented; Q1) |
| `ServiceFs` | `packages/service/src/service.ts` | seam (fs boundary) | object literal `nodeServiceFs` (service.ts:329) | events, service | stays in `packages/service/src/service.ts` (implementation literal is in the same file) |
| `SessionRegistryView` | `packages/service/src/service.ts` | seam (events slice) | class `SessionRegistry` (events/sessions.ts:223); probed PASS | events | move to `packages/core/` (TASK-003; direction-forced exception: only production implementation is events-owned, service consumes it, direction is events -> service, so core is the closest compliant home). `setThinkShotsPerTurn` becomes required (Rule 2 fix). |
| `SettingsFileRecord` (not exported; file-private) | `packages/service/src/service.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `VaultAddRequest` | `packages/service/src/service.ts` | data shape | none (payload/record/options shape; producers answer object literals) | ui | stays in declaring file (used, not implemented; Q1) |
| `VaultEntry` | `packages/service/src/service.ts` | data shape | none (payload/record/options shape; producers answer object literals) | client, events, service, tools, ui | stays in declaring file (used, not implemented; Q1) |
| `VaultFileEntry` (not exported; file-private) | `packages/service/src/service.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `VaultFileRecord` (not exported; file-private) | `packages/service/src/service.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `VaultRegistryView` (not exported; file-private) | `packages/service/src/service.ts` | private data record | literal returned by `loadRegistry()` (service.ts:1567) | — (declare-site use only) | stays private in `packages/service/src/service.ts` |
| `VaultGitCommitOutcome` | `packages/service/src/vault-git.ts` | data shape | none (payload/record/options shape; producers answer object literals) | service | stays in declaring file (used, not implemented; Q1) |
| `VaultGitLog` | `packages/service/src/vault-git.ts` | seam (logger slice) | adapter literal at the `new VaultGitManager({...})` site (service.ts:545-555) wrapping the service logger | — (declare-site use only) | stays in `packages/service/src/vault-git.ts` (consumer-adjacent; single supplying call site) |
| `VaultGitManagerOptions` | `packages/service/src/vault-git.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |

### events (36 interfaces)

| Interface | Declaring file | Kind | Production implementation | src importer packages | Placement adjudication |
|---|---|---|---|---|---|
| `DreamLaunchLedgerDeps` | `packages/events/src/dreamLaunch.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `AgentCreatedPayload` | `packages/events/src/host.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `AgentDisposedPayload` | `packages/events/src/host.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `AgentHostContext` | `packages/events/src/host.ts` | seam (external owner) | the agent-scoped cordis context | — (declare-site use only) | stays in `packages/events/src/host.ts` |
| `AgentSessionHeader` | `packages/events/src/host.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `AssistantStreamFrameMirror` | `packages/events/src/host.ts` | data shape | none (payload/record/options shape; producers answer object literals) | events | stays in declaring file (used, not implemented; Q1) |
| `AssistantStreamPayload` | `packages/events/src/host.ts` | data shape | none (payload/record/options shape; producers answer object literals) | events | stays in declaring file (used, not implemented; Q1) |
| `ContentBlockMirror` | `packages/events/src/host.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `HookLogger` | `packages/events/src/host.ts` | seam (external owner) | `ctx.logger('obsidian-mem-events')` host logger, cast at events/index.ts:78 | events | stays in `packages/events/src/host.ts` |
| `HostContentBlock` | `packages/events/src/host.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `InjectedMessageSource` | `packages/events/src/host.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `InjectedUserMessage` | `packages/events/src/host.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `LiveAgent` | `packages/events/src/host.ts` | seam (external owner) | live host agent objects delivered on `agent/created` | events | stays in `packages/events/src/host.ts` |
| `MemoryEventsService` | `packages/events/src/host.ts` | seam (service slice) | class `ObsidianMemService` (service.ts:444); probed PASS | events | move to `packages/service/src/service.ts` (TASK-002) |
| `PreStepPayload` | `packages/events/src/host.ts` | data shape | none (payload/record/options shape; producers answer object literals) | events | stays in declaring file (used, not implemented; Q1) |
| `StepMessage` | `packages/events/src/host.ts` | data shape | none (payload/record/options shape; producers answer object literals) | events | stays in declaring file (used, not implemented; Q1) |
| `ToolExecutionMirror` | `packages/events/src/host.ts` | data shape | none (payload/record/options shape; producers answer object literals) | events | stays in declaring file (used, not implemented; Q1) |
| `ToolResultEvents` | `packages/events/src/host.ts` | seam (external owner) | plugin ctx event emitter slice | events | stays in `packages/events/src/host.ts` (already the boundary file) |
| `ToolResultMirror` | `packages/events/src/host.ts` | data shape | none (payload/record/options shape; producers answer object literals) | events | stays in declaring file (used, not implemented; Q1) |
| `MountOptions` | `packages/events/src/index.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `ExtractedSignals` (not exported; file-private) | `packages/events/src/readIntercept.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `ReadInterceptDeps` | `packages/events/src/readIntercept.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `InjectedSourceRecord` | `packages/events/src/sessions.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `PersistedSession` (not exported; file-private) | `packages/events/src/sessions.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `SessionRecord` | `packages/events/src/sessions.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `SessionRegistryOptions` | `packages/events/src/sessions.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `SessionsFile` (not exported; file-private) | `packages/events/src/sessions.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `AttemptState` (not exported; file-private) | `packages/events/src/thinkIntercept.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `IntentsFs` | `packages/events/src/thinkIntercept.ts` | seam (fs boundary) | object literal `nodeIntentsFs` (thinkIntercept.ts:97) | — (declare-site use only) | stays in `packages/events/src/thinkIntercept.ts` |
| `ThinkInterceptDeps` | `packages/events/src/thinkIntercept.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `ThinkWatcher` (not exported; file-private) | `packages/events/src/thinkIntercept.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `FreshSource` | `packages/events/src/toolkit.ts` | data record | literals produced by `collectFreshSources()` (events/toolkit.ts) | — (declare-site use only) | stays in `packages/events/src/toolkit.ts` |
| `RecallSuppressionDeps` | `packages/events/src/toolkit.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `MemoryToolWatchDeps` | `packages/events/src/turnEnd.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `TurnStartDeps` | `packages/events/src/turnStart.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `WriteLedgerDeps` | `packages/events/src/writeLedger.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |

### tools (12 interfaces)

| Interface | Declaring file | Kind | Production implementation | src importer packages | Placement adjudication |
|---|---|---|---|---|---|
| `ContentBlock` | `packages/tools/src/host.ts` | host data mirror | literals returned from tool `render` functions | — (declare-site use only) | stays in `packages/tools/src/host.ts` |
| `GenericCallView` | `packages/tools/src/host.ts` | host data mirror | literals returned from tool `presentCall` functions | tools | stays in `packages/tools/src/host.ts` |
| `JsonSchemaNode` | `packages/tools/src/host.ts` | host data mirror | local literals (tool schema trees authored in this package) | tools | stays in `packages/tools/src/host.ts` |
| `MemoryService` | `packages/tools/src/host.ts` | seam (service slice) | class `ObsidianMemService` (service.ts:444); tsc accepts the implements clause (probed) | tools | move to `packages/service/src/service.ts` (TASK-002) |
| `ToolDefinition` | `packages/tools/src/host.ts` | seam (host-shaped registration) | literal returned by `defineMemoryTool()` (toolkit.ts) | tools | stays in `packages/tools/src/host.ts` (already the boundary file) |
| `ToolsSeam` | `packages/tools/src/host.ts` | seam (external owner) | host `tools` service via scoped inject (`MemoryToolScope`) | — (declare-site use only) | stays in `packages/tools/src/host.ts` (already the boundary file) |
| `MemoryPromptScope` | `packages/tools/src/prompt.ts` | seam (external owner) | scoped-inject scope object, cast at tools/index.ts:48 | tools | move into `packages/tools/src/host.ts` from prompt.ts (TASK-004) |
| `PromptSectionOptions` | `packages/tools/src/prompt.ts` | seam (external owner) | options objects passed to the host `section()` call | — (declare-site use only) | move into `packages/tools/src/host.ts` from prompt.ts (TASK-004) |
| `SystemPromptSeam` | `packages/tools/src/prompt.ts` | seam (external owner) | host `systemPrompt` service via scoped inject | — (declare-site use only) | move into `packages/tools/src/host.ts` from prompt.ts (TASK-004) |
| `SearchSection` | `packages/tools/src/search.ts` | data shape | none (payload/record/options shape; producers answer object literals) | client | stays in declaring file (used, not implemented; Q1) |
| `BudgetSectionValue` | `packages/tools/src/toolkit.ts` | data shape | none (payload/record/options shape; producers answer object literals) | tools | stays in declaring file (used, not implemented; Q1) |
| `MemoryToolSpec` | `packages/tools/src/toolkit.ts` | seam (spec bag) | five parameter-typed object literals at the `defineMemoryTool()` call sites (tools/read.ts:200, search.ts:204, write.ts:367, audit.ts:460, dream.ts:292) | — (declare-site use only) | stays in `packages/tools/src/toolkit.ts` (adjudication: one consuming signature `defineMemoryTool(spec)`; the five literals never name the interface, so the multiple-files rule has nothing to group) |

### ui (15 interfaces)

| Interface | Declaring file | Kind | Production implementation | src importer packages | Placement adjudication |
|---|---|---|---|---|---|
| `ConnectionGateway` | `packages/ui/src/index.ts` | seam (external owner) | host `connection` service, read structurally | — (declare-site use only) | move to new `packages/ui/src/host.ts` (TASK-004) |
| `ErrorEnvelope` | `packages/ui/src/index.ts` | data shape + factory | literal built by `errorEnvelope()` (ui/index.ts) | — (declare-site use only) | stays in `packages/ui/src/index.ts` |
| `IncomingLike` | `packages/ui/src/index.ts` | seam (external owner) | node `http.IncomingMessage` handed over by the host web server | — (declare-site use only) | move to new `packages/ui/src/host.ts` (TASK-004) |
| `OutgoingLike` | `packages/ui/src/index.ts` | seam (external owner) | node `http.ServerResponse` handed over by the host web server | — (declare-site use only) | move to new `packages/ui/src/host.ts` (TASK-004) |
| `RouteAnswer` (not exported; file-private) | `packages/ui/src/index.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `RouteContract` | `packages/ui/src/index.ts` | contract data | the `ROUTES` object-literal array (ui/index.ts) | — (declare-site use only) | stays in `packages/ui/src/index.ts` (implemented by the ROUTES literal in the same file) |
| `RouteDeps` (not exported; file-private) | `packages/ui/src/index.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `RouteInput` (not exported; file-private) | `packages/ui/src/index.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `RouteLogger` | `packages/ui/src/index.ts` | seam (external owner) | `ctx.logger('obsidian-mem')` host logger object (ui/index.ts:972) | — (declare-site use only) | move to new `packages/ui/src/host.ts` (TASK-004; the TASK-004 doc list predates the inventory and named five; the inventory adds RouteLogger and ScheduleGateway on the same external-owner criterion) |
| `RouteService` | `packages/ui/src/index.ts` | seam (service slice) | class `ObsidianMemService` (service.ts:444); probed PASS | — (declare-site use only) | move to `packages/service/src/service.ts` (TASK-002) |
| `ScheduleCatalogRow` (not exported; file-private) | `packages/ui/src/index.ts` | data shape | none (payload/record/options shape; producers answer object literals) | client | stays in declaring file (used, not implemented; Q1) |
| `ScheduleGateway` | `packages/ui/src/index.ts` | seam (external owner) | host `schedule` service via `ctx.get('schedule') as ScheduleGateway` (ui/index.ts:618) | — (declare-site use only) | move to new `packages/ui/src/host.ts` (TASK-004; added by the inventory, same criterion) |
| `ScheduleRuns` (not exported; file-private) | `packages/ui/src/index.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `WebServerRoute` | `packages/ui/src/index.ts` | seam (host-consumed registration) | route literals built by `buildRoutes()` (ui/index.ts:938) and handed to the host table | — (declare-site use only) | move to new `packages/ui/src/host.ts` (TASK-004) |
| `WebServerService` | `packages/ui/src/index.ts` | seam (external owner) | host `webServer` service via scoped inject (`ObsidianMemRouteScope` cast, ui/index.ts:997) | — (declare-site use only) | move to new `packages/ui/src/host.ts` (TASK-004) |

### client (22 interfaces)

| Interface | Declaring file | Kind | Production implementation | src importer packages | Placement adjudication |
|---|---|---|---|---|---|
| `AddVaultRequest` | `packages/client/src/api.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `DreamStatePayload` | `packages/client/src/api.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `ErrorEnvelopeBody` (not exported; file-private) | `packages/client/src/api.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `ScheduleUpsertRequest` | `packages/client/src/api.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `SchedulesPayload` | `packages/client/src/api.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `SearchPayload` | `packages/client/src/api.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `SectionProps` (not exported; file-private) | `packages/client/src/cardRoot.tsx` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `SlotSpec` | `packages/client/src/plugin.ts` | seam (external owner) | spec literals handed to host `slots.register` | — (declare-site use only) | move to a dedicated client host-shapes file (TASK-004) |
| `SlotsService` | `packages/client/src/plugin.ts` | seam (external owner) | host `slots` service via scoped ctx.inject (client/plugin.ts) | — (declare-site use only) | move to a dedicated client host-shapes file (TASK-004) |
| `PrimitivesModule` | `packages/client/src/primitives.tsx` | seam (external owner) | the shell-provided primitives seed module | client | move to a dedicated client host-shapes file (TASK-004) |
| `SegmentedOption` | `packages/client/src/primitives.tsx` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `ReactLike` | `packages/client/src/react.ts` | seam (external owner) | the shell-provided react module (frozen platform table require) | client | move to a dedicated client host-shapes file (TASK-004) |
| `CardRoute` | `packages/client/src/routes.ts` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `AuditSectionProps` | `packages/client/src/sections/audit.tsx` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `ConfigFieldDraft` | `packages/client/src/sections/configuration.tsx` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `ConfigFieldSpec` | `packages/client/src/sections/configuration.tsx` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `ConfigSettingsPatch` | `packages/client/src/sections/configuration.tsx` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `DreamingSectionProps` | `packages/client/src/sections/dreaming.tsx` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `SchedulePanelProps` (not exported; file-private) | `packages/client/src/sections/dreaming.tsx` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `IndexStatusSectionProps` | `packages/client/src/sections/indexStatus.tsx` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `VaultsSectionProps` | `packages/client/src/sections/vaults.tsx` | data shape | none (payload/record/options shape; producers answer object literals) | — (declare-site use only) | stays in declaring file (used, not implemented; Q1) |
| `ToastHandle` | `packages/client/src/toast.ts` | seam (UI closure) | closure-returned literal from `useToast()` (client/toast.ts) | — (declare-site use only) | stays in `packages/client/src/toast.ts` |

### Module augmentations (exempt, never move)

- `interface Events` — packages/events/src/host.ts:193-216: module augmentation of `@deepseek-ai/cordis`.
- `interface Context` — packages/service/src/index.ts:25-30: module augmentation of `@deepseek-ai/cordis`.

### Type aliases with seam or boundary roles (outside the implements rule; recorded)

- `GitRunner` (core/memory-git.ts:151): implemented by the `createGitRunner` closure
  (core) and injected fakes; stays next to its factory.
- `WatchFactory` / `WatchListener` (service/indexer.ts:207,197) and `ProbeFactory`
  (milvus/client.ts:101): stay with their files.
- `FeatureExtractor` (service/embedder.ts:38): the transformers.js cast target (Rule-2
  item 4). Justification for staying in embedder.ts: it is a callable alias (no
  `implements` is expressible for it), it has exactly one consuming file, and its cast
  site and loader (`loadAndProbe`, embedder.ts:143/283) live there.
- Scope aliases `MemoryToolScope` (tools/host.ts), `MemoryEventsScope` (events/host.ts),
  `SlotsScope` (client/plugin.ts), `ObsidianMemRouteScope` (ui/index.ts): scoped-inject
  casts; they travel with the interfaces their members name when those move.
- `DreamEngineResult` (service/dream.ts:254), `RawSearchRow` (search.ts:108),
  `JsonValue` (tools/host.ts), `CardRouteMethod`/`VaultRejectKind`/`RouteMethod`: union
  or alias types, not interfaces; no action.
- `LiteChild` (service/milvus/launcher.ts:89): an interface (not an alias) whose
  production implementation is external node `ChildProcess` objects. It is the one
  node-builtin mirror in the tier. Adjudication: stays in launcher.ts. The Q2
  boundary-file pattern targets host cordis/dsh and SDK objects; `ChildProcess` is a
  node builtin, the interface has a single consumer file, and no package boundary is
  crossed, so a standalone file would only add indirection.

## 3. Rule 2 — runtime-satisfied members and cast-forced boundaries

1. `SessionRegistryView.setThinkShotsPerTurn?` (packages/service/src/service.ts:243) — optional interface member; the only production class `SessionRegistry` declares the method required (packages/events/src/sessions.ts:477). The service call sites chain optionally: service.ts:1858 and service.ts:1892 (`sessionRegistryValue?.setThinkShotsPerTurn?.(...)`). The doc comment states why: "the live SessionRegistry grew this method after the view existed". Task 003 makes the member required and drops the chaining.
2. `this.searchClient() as unknown as SearchDependencies['client']` — service.ts:1009 and service.ts:1024. The Milvus SDK `MilvusClient` satisfies `SearchMilvus` at runtime only; the SDK class does not and cannot declare it. A2 exemption; TASK-004 moves `SearchMilvus` to the Milvus boundary file and the cast sites gain the wrapping note.
3. `this.client as unknown as IndexWriter` — service.ts:1990. Same SDK-client-wrapped-in-a- local-write-slice pattern.
4. `extractor as unknown as FeatureExtractor` — packages/service/src/embedder.ts:283. `FeatureExtractor` is a type alias of the transformers.js v4 pipeline call slice; the external pipeline is cast, never declared. Alias (no `implements` possible); stays next to its cast site (section 2 note).
5. `this.ctx.get('agents') as DreamAgentsGateway | undefined` — service.ts:1358. Reflection gateway: the host `agents` service is read structurally.
6. `this.ctx.get('agentDefaultModel') as DreamDefaultModelGateway | undefined` — service.ts:1361. Same pattern.
7. `scope as unknown as MemoryPromptScope` — packages/tools/src/index.ts:48. Scoped-inject scope cast (cordis hands `unknown`-typed scopes).
8. `scope as unknown as ObsidianMemRouteScope` — packages/ui/src/index.ts:997. Same pattern.
9. `logger as HookLogger` — packages/events/src/index.ts:78. Host logger object typed through the local mirror.
10. `ctx.get('schedule') as ScheduleGateway | undefined` — packages/ui/src/index.ts:618 (`scheduleGatewayOf`). Reflection gateway read, object returned unchanged.
11. `probeFor()` — packages/service/src/milvus/client.ts:106. Wraps a live SDK client in a locally-built `MilvusProbe` literal (`getVersion`/`checkHealth`/`connectPromise`/`close`): the members exist on the external substrate and the literal forwards them; no cast keyword.
12. Optional members that encode runtime presence, not API absence: `MilvusProbe.connectPromise?` (client.ts:96; "if the client exposes one"), `DreamAgentHandle.agent.session?` (dream.ts:408; "declared optional because the runtime may not carry it"), `DreamAgentPromptScope.systemPrompt?.section/suppressRuntimeContext?` (dream.ts:318; "every member is optional here because the seam may be absent at runtime"). These are documented-absent seams (host-side optional or feature-skewed); they stay optional.
13. events/host.ts payload mirrors (`AgentCreatedPayload`, `PreStepPayload`, `ToolExecutionMirror`, `ToolResultMirror`, ...) are satisfied by live host payload objects typed through the `declare module '@deepseek-ai/cordis'` Events augmentation (host.ts:193); no cast keywords, no local implementation. The augmentation itself is exempt (verification guidelines).
14. `Object.defineProperty(value, UNKNOWN_CONFIG_KEYS, ...)` — service/src/config.ts:720. Runtime-added symbol property on config objects; not an interface member. Recorded for completeness only; no action.

## 4. Explicitly-typed object-literal and closure seam implementations

Per the A3 answer these stay literals/closures; each gains a docblock naming the
interface it implements in TASK-006, and each interface sits next to its literal
already or moves per the section-2 adjudication (core-owned signatures
(`ManifestFs`, `VaultFs`, `FsProbe`) stay in core under the recorded direction
adjudications.

| Seam implementation | Kind | Interface satisfied | Substrate |
|---|---|---|---|
| `nodeServiceFs` (service/src/service.ts:329) | object literal | `ServiceFs` | node:fs |
| `nodeAuditFs` (service/src/audit.ts:261) | object literal | `AuditFs` | node:fs |
| `nodeIndexerFs` (service/src/indexer.ts:159) | object literal | `IndexerFs` | node:fs |
| `nodeManifestFs` (events/src/turnStart.ts:55) | object literal | `ManifestFs` | node:fs |
| `nodeIntentsFs` (events/src/thinkIntercept.ts:97) | object literal | `IntentsFs` | node:fs |
| `nodeWatchFactory` (service/src/indexer.ts:210) | arrow literal | `WatchFactory` (alias) | node:fs `fsWatch` |
| watcher literals `{ close }` (inside `nodeWatchFactory`) | object literals | `WatchHandle` | `FSWatcher` |
| `createEmbedder()` (service/src/embedder.ts:113) | closure factory | `Embedder` | transformers.js pipeline |
| `probeFor()` (service/src/milvus/client.ts:106) | closure factory | `MilvusProbe` | Milvus SDK client |
| `createGitRunner()` (core/src/memory-git.ts:193) | closure factory | `GitRunner` (alias) | `child_process` git argv |
| `vaultFs()` (service/src/service.ts:1946) | method returning literal | `VaultFs` | `this.fs` (`ServiceFs`) |
| `loadRegistry` `probe` literal (service/src/service.ts:1570) | object literal | `FsProbe` | `this.fs` |
| `useToast()` (client/src/toast.ts) | closure hook | `ToastHandle` | React state |
| `defineMemoryTool()` return (tools/src/toolkit.ts) | literal factory | `ToolDefinition` | spec argument |
| five `defineMemoryTool({...})` arguments (tools read/search/write/audit/dream) | parameter-typed literals | `MemoryToolSpec<V>` | tool modules |
| `ROUTES` array (ui/src/index.ts) | object literals | `RouteContract` | static route table |
| `buildRoutes()` registrations (ui/src/index.ts:938) | object literals | `WebServerRoute` | RouteDeps handlers |
| `errorEnvelope()` (ui/src/index.ts) | literal factory | `ErrorEnvelope` | static shape |
| `VaultGitManager({ log: this.log, ... })` (service/src/service.ts:545-555) | adapter literal | `VaultGitLog` | service logger slice |
| `scheduleRuns` `gateway()` (ui/src/index.ts:712) | accessor closure | (returns the external `ScheduleGateway` object unchanged) | host `schedule` service |
| `agentsGateway()` / `defaultAgentOptions()` closures (service/src/service.ts:1358-1361) | accessor closures | gateway accessors for `DreamDeps` | `ctx.get` reflection |
| `collectFreshSources()` outputs (events/src/toolkit.ts) | object literals | `FreshSource` | search results |
| `DreamScoring`/`ThinkWatcher`-style in-module state literals (dream.ts, thinkIntercept.ts) | private literals | private interfaces | module state |

## 5. Gate baselines (recorded verbatim; tree at `d228aea`, clean)

```
$ pnpm build
$ tsc -b --force && node scripts/build-client.mjs && node scripts/build-format.mjs && node scripts/verify-emit.mjs
wrote dsh/client.js (59263 bytes)
verify-emit: 264 tsc artifacts intact across 6 packages; 3 prompt carriers byte-exact
BUILD_EXIT=0

$ pnpm test
Test Files  54 passed | 1 skipped (55)
     Tests  1133 passed | 2 skipped (1135)
  Start at  02:05:47
  Duration  4.58s (import 55%, tests 33%, transform 11%, worker 1%)
TEST_EXIT=0

$ pnpm lint
$ eslint .
LINT_EXIT=0
```

The `git status --porcelain` check after the build stayed empty (lib carriers
already committed with their src). The live tier is excluded offline as usual
(1 skipped file = the RUN_LIVE gate).

## 6. Notes and pre-existing observations (no fixes made here)

- `packages/ui/src/index.ts:1008` re-exports `ObsidianMemStatus` (declared in
  service) and `ScheduleCatalogRow` (declared in ui) through a trailing
  `export type { ... }` block. `packages/client/src/api.ts:19` imports
  `ObsidianMemStatus` from `../../ui/lib/index.js` even though service owns it.
  This is the re-export-alias pattern the verification guidelines forbid for moved
  declarations; TASK-006 repoints the client status import to its producing package
  (already in that task list). The `ScheduleCatalogRow` row is ui-owned, so only the
  trailing-export style is unusual, not the direction. TASK-006 CLOSED:
  client/api.ts now type-imports `ObsidianMemStatus` from
  `packages/service/src/service.ts` through the service barrel; the ui trailing
  row keeps only ui-owned `ScheduleCatalogRow` (plus the `errorEnvelope` value
  export) and no longer names the service-owned type.
- Narrow logger slices are declared per consuming package on purpose: `HookLogger`
  (events/host.ts:273; info/warn/debug) and `RouteLogger` (ui/index.ts:277; warn/info)
  both mirror pieces of the host `ctx.logger(...)` object under different names and
  member sets. Deliberate per-package host slices (the "local structural mirror, never
  import dsh packages" canon); recorded so the sweep does not converge them.
- `MemoryGit` itself satisfies no plugin interface; its injectable collaborator is the
  `GitRunner` type alias. Its `MemoryGitOptions` is an options bag defaulted at
  construction (memory-git.ts:264).
- `SlotSpec` incidental satisfaction (9 classes incl. every `Error` subclass and the
  cordis `Service` subclass) is a real probe result; TASK-009 must key its sweep on
  intent (registration-site usage), not on probe passes, for the client boundary
  interfaces.
- Nothing in the tier implements `ErrorEnvelope`, `CardRoute`, `Chunk`, or the client
  section-props interfaces; they are payload/props shapes and the probe confirms zero
  class satisfactions for them.
- The plan's Phase-3 sweep inputs are now pinned: the intended `implements` additions
  are exactly `ObsidianMemService implements MemoryService, MemoryEventsService,
  RouteService` (TASK-002), `SessionRegistry implements SessionRegistryView`
  (TASK-003), `IndexerManager implements IndexerLike` and `MilvusLauncher implements
  MilvusLauncherLike` (TASK-005); no further intended pairs exist in the tier, so
  TASK-007/008/009 verify and extend placement only, adding no new clauses beyond the
  moved views.

## 7. TASK-010 — Phase 2 placement-move smell review (2026-11-15)

Review scope: the src/tests files of the five Phase 2 placement commits (796ecef,
bddd2ba, 44fbfe4, fb871a7, fd1f37d). Per the waiver precedent, docs commits and
byte-carrier `packages/*/lib` emits are not smell subjects; the review reads the
commits against the section-2 adjudication table, not for drift against the
section-2 declaration-site rows (those are the pre-move snapshot).

Method: the five diffs read line by line (non-comment added lines isolated), a
repo-wide scan for exported interface/type-alias names declared 2+ times in
`packages/*/src` (result: zero duplicates, so the moves left no residual copies),
and a scan of added src lines for new numeric literals (result: comments only,
zero new literals).

Class-by-class adjudications:

- **Multiple Sources of Truth** — WAIVED. Zero duplicate declarations survive
  (scan above). The three consumer views in service.ts share overlapping member
  signatures (`listVaults`, `search`, `ensureMemoryAccess`, `config.budgets.*`)
  by design: they are per-consumer projections pinned against one implementation
  through the single `implements` clause, so drift is a build error, not a
  second truth. `HookLogger` (events) vs `RouteLogger` (ui/host.ts) stay
  deliberate per-package host slices per the section-6 note.
- **Duplicate Code** — WAIVED. The five commits add zero method bodies: every
  code line is an import re-point, a moved type declaration, a barrel row, an
  `implements` clause, or the two `setThinkShotsPerTurn?.` → `.` call sites
  (TASK-003). Comments and docblocks carry the rest.
- **Bloaters** — WAIVED with a net-size note. service.ts: 2167 lines at the
  d228aea baseline vs 2240 at HEAD (the three Q1 views joined in TASK-002, the
  SessionRegistryView and the two `*Like` views left; per Q1 the views live
  with their single implementation). ui/index.ts shrank 1011 to 952 (boundary
  mirrors moved to ui/host.ts). Splitting service.ts further is outside this
  plan's scope; no class took on a second responsibility.
- **Data Clumps** — WAIVED. No new parameter lists were introduced; the moved
  interfaces declare members that already traveled together in the host objects
  they mirror (`ScheduleCreateBody`/`ScheduleCatalogRow` travel with
  `ScheduleGateway`, the recorded scope-alias rule).
- **Shotgun Edits** — WAIVED. Each commit is one logical move plus its required
  repoints, tests-tier imports, and lib carriers; the plan's dependency chain
  deliberately orders 002 → 003 → 005 on service.ts rather than scattering one
  move across commits.
- **Feature Envy** — WAIVED. No method bodies moved; the only cross-object
  sequences (`escalateCardSettings` rebasing the registry cap) are single
  calls into a collaborator the class owns a wired reference to.
- **Magic Numbers** — CLEAN. No new numeric literals in any of the five diffs'
  src lines.
- **Overengineering** — RESOLVED for one site; rest WAIVED. The A2 boundary
  files (milvus/client.ts additions, dream-gateways.ts, ui/host.ts,
  client/host.ts) are type-only by mandate of the answered questionnaire, not
  slim classes. The exception: `errorEnvelope` in ui/index.ts was value-exported
  from the ui barrel with zero consumers anywhere (src, both tests tiers, the
  `dsh/client.js` artifact; the client pins only `ROUTES`, `ROUTE_ERROR_CODES`,
  `ScheduleCatalogRow`) and a barrel docblock claiming card tests pin it, which
  nothing exercised. Dropped the `export { errorEnvelope }` row and corrected
  the barrel docblock; the function stays module-private. The pre-existing
  export dated to a9247b9 (the original routes commit), not to the Phase 2
  moves; TASK-006 recorded it out of scope and this task closes it.

Barrel-surface adjudications (the two questions handed to this task):

- `IndexerLike` / `MilvusLauncherLike` on the service barrel (service/index.ts,
  re-exported from their module homes since TASK-005) — KEEP. They are the
  member types of the barrel-published `ObsidianMemHooks` DI seam
  (`indexerFactory` / `launcherFactory`) and of `withObsidianMemHooks`, and the
  service package's exports map is `.` only, so a published consumer cannot
  deep-import the module homes; dropping the rows would leave the public DI
  contract referencing unnameable types. The "no compatibility re-export
  aliases" rule holds: the single declaration site is the implementation file,
  every in-repo importer (src and tests) names the module home directly, and
  the barrel re-exports from the new home, never an old one.
- `errorEnvelope` on the ui barrel — DROP (done, above). Not a member type of
  any exported interface; a pure module-internal helper whose export was dead
  surface behind a false justification.

Downstream: `packages/ui/lib/index.*` carriers ride this task's commit
(the barrel emit loses the `errorEnvelope` export row; no behavior change).

## 8. TASK-011 — composed Phase 2-3 end-state smell review (2026-11-15)

Scope (per the 5f7b6f7 re-pin): the Phase 3 commits 0cc4b04/250a8fd/328c6db
are docs-only, so the review subject is the CUMULATIVE code state the
movement left: every `packages/*/src` change in `796ecef..HEAD` (the six
Phase 2 code commits), read with fresh eyes against the same eight classes.
Section 7 is prior art extended, not repeated: there the units were five
placement diffs in isolation; here the unit is the composed end state.

Method (fresh scans over the landed tree at HEAD, not the per-commit diffs):

- Single-declaration scan: all exported `interface`/`type` names and all
  file-private `interface`/`type` names in `packages/*/src`, sorted,
  `uniq -d`: zero duplicates in both tiers, so no move left a residual
  copy and no name shadowing crept in.
- Home check: the 31 moved/renamed contract names (the three Q1 views,
  `SessionRegistryView`, the two `*Like` views, the four dream mirrors,
  the two SDK slices, the three tools prompt mirrors, the ten ui boundary
  shapes, the five client host shapes, plus `MilvusProbe`) each grep to
  exactly one declaration site, and each site is its section-2 adjudicated
  home. Spot-checked the stays too (`MemoryToolSpec` toolkit.ts,
  `FreshSource` toolkit.ts, `ServiceFs`/`AuditFs`/`IndexerFs`/`Embedder`
  at their seam files, the ui private `RouteDeps`/`RouteInput`/
  `RouteAnswer`/`ScheduleRuns`): all at home.
- Import-churn scan: every importer of each moved name (src + both tests
  tiers) resolves from the new home (service barrel for the Q1 views,
  core barrel for `SessionRegistryView`, `./milvus/client.js`,
  `./dream-gateways.js`, `./host.js` files); zero imports from an old
  declaration module. The moved-from files carry pointer comments
  (`prompt.ts`, `ui/index.ts` ×2, `plugin.ts`, `react.ts`,
  `primitives.tsx`, `dream.ts`).
- Added-lines scan over `796ecef..HEAD -- packages/**/src`: 165 added
  non-comment lines, all type declarations, member signatures, imports,
  barrel rows, class clauses, or closing braces; zero method bodies, zero
  numeric literals (literal-form grep clean).
- Coherence reads: service.ts (views at :337/:372/:408 directly above the
  class at :500 with the cross-referencing class docblock; imports name
  the new homes; the `setThinkShotsPerTurn` call sites at :1928/:1962 are
  required-member calls with the nullable receiver `?.` kept); all four
  implements sites read as intended with contract-naming docblocks
  (`SessionRegistry implements SessionRegistryView` sessions.ts:226,
  `ObsidianMemService implements MemoryService, MemoryEventsService,
  RouteService` service.ts:500-502, `IndexerManager implements
  IndexerLike` indexer.ts:864 beside its interface at :848,
  `MilvusLauncher implements MilvusLauncherLike` launcher.ts:180 beside
  its interface at :167); the six boundary files (tools/host.ts,
  events/host.ts, ui/host.ts, client/host.ts, milvus/client.ts,
  dream-gateways.ts) each open with a module docblock naming its
  boundary role; `core` stays framework-free (the only `@deepseek-ai`
  mentions in `packages/core/src` are "no @deepseek-ai imports" doc
  claims); `SessionRegistryView` (core/session-registry-view.ts) imports
  nothing.

Class-by-class adjudications (composed end state):

- **Multiple Sources of Truth** — WAIVED. The two-tier duplicate-name
  scan is zero, so each contract has exactly one declaration site at its
  adjudicated home; barrels re-export from the new homes only
  (`IndexerLike`/`MilvusLauncherLike` are the section-7 KEEP rows). The
  `config.budgets` object literal repeated across `MemoryService` and
  `MemoryEventsService` is per-consumer projection narrowing pinned to
  the one `implements` clause (section 7, unchanged). The host-agent
  mirror pair `LiveAgent` (events/host.ts) vs `DreamAgentHandle`
  (service/dream-gateways.ts) mirrors the same host object family through
  disjoint member slices in two packages; the shared-home alternative
  (service, since events → service is allowed) would widen events'
  coupling for zero drift protection; the per-package host-slice canon of
  the section-6 logger precedent governs.
- **Duplicate Code** — WAIVED. The added-lines scan adds zero method
  bodies across the whole movement; every new executable artifact is a
  type-level declaration or a repoint. The five `node*Fs` literals stay
  near-identical by the section-4 A3 answer (each is one module's narrow
  fs slice; convergence was explicitly declined).
- **Bloaters** — WAIVED. service.ts nets -24 lines inside the movement
  range (three views joined in TASK-002; `SessionRegistryView`,
  `IndexerLike`, `MilvusLauncherLike` left in TASK-003/005), landing at
  the 2240 section-7 recorded; ui/index.ts nets -40 to 952. No class or
  file gained a second responsibility from the moves.
- **Data Clumps** — WAIVED. No new parameter lists exist in the added
  lines. `ScheduleCatalogRow`/`ScheduleCreateBody` travel inside
  `ScheduleGateway`'s member signatures in ui/host.ts (the recorded
  scope-payload rule); `IndexChunkRow`/`RawSearchRow`/
  `SearchRouteDispatch` stayed with their producing modules and are
  type-imported by milvus/client.ts (no runtime edge under
  `verbatimModuleSyntax`). The class-private inline logger type at
  service.ts:532 is a third per-package logger slice beside `HookLogger`
  and `RouteLogger`; pre-existing, class-private, recorded, untouched.
- **Shotgun Edits** — WAIVED. Re-pinned to the end state: one home per
  contract means any future change to a moved contract touches exactly
  its declaring home plus its direct consumers, the shape the section-2
  adjudication selected for.
- **Feature Envy** — WAIVED. No behavior moved anywhere in the range; the
  boundary files declare no code paths.
- **Magic Numbers** — CLEAN. Zero numeric literals in the 165 added
  non-comment src lines of the whole range.
- **Overengineering** — WAIVED. The four files the plan created
  (session-registry-view.ts, dream-gateways.ts, ui/host.ts,
  client/host.ts) are type-only by the answered questionnaire (Q1's
  direction exception; Q2's boundary-file mandate), each consumed by
  every name it exports. The lone dead-surface find of the composed
  state, the `errorEnvelope` barrel export, was already RESOLVED by
  section 7; a fresh zero-consumer grep over src, both tests tiers, and
  the two dsh artifacts re-confirms the export row stayed deleted and
  finds no successor.

Composed-state coherence notes (no action):

- The ui and client boundary files each import `Context` from cordis for
  their scope aliases (`ObsidianMemRouteScope`, `SlotsScope`); that is
  the host framework boundary, allowed for mounted rows and for the
  tsc-built client source tier.
- The client deep-imports the service module homes for DTO types the
  service barrel does not publish (`service/lib/audit.js`,
  `service/lib/dream.js`, `service/lib/search.js` at api.ts:22-25).
  Pre-existing, relative paths, in the plan's "used, not implemented,
  stays with the producer" lane; the section-7 barrel analysis (bare
  published consumers) does not apply to it.
- `AuditView` (audit.ts:77) is a `typeof AUDIT_VIEWS[number]` union
  alias, not an interface; outside the implements rule.

Outcome: zero code changes from this review; the composed end state
passes all eight classes as WAIVED/CLEAN, with the two section-7
resolutions (`errorEnvelope` drop, logger-slice mirrors) re-confirmed.
Gates re-run at this tree unchanged (docs-only commit; see commit record).

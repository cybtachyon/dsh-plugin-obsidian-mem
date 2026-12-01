# TASK-005: Refactor pass over the plan's commits

Review the files touched by the previous 4 commits and identify the
following code risks:
 - **Multiple Sources of Truth**: Same calculations done in multiple places.
 - **Duplicate Code**: Nearly-identical code in multiple methods.
 - **Bloaters**: Too many things done in a single method or class.
 - **Data Clumps**: Single variables that travel in a group for multiple methods.
 - **Shotgun Edits**: Commits with singular changes that touch multiple files.
 - **Feature Envy**: Method where over 50% of the code manipulates a different class.
 - **Magic Numbers**: Literals without context in method bodies.
 - **Overengineering**: Methods with single lines of code or slim classes.
Then address and resolve each risk.

Watch specifically:
- The default-vault existence evidence (root + metadataDir) must have one
  named seam, not two inline `fs.exists` pairs reused between
  `loadRegistry()` and `provisionCore()`.
- The `source: 'default'` entry construction must have one home feeding
  both `loadRegistry()` inclusion and `provisionCore()` push.
- `status()` default-entry lookup (`find(v => v.source === 'default')`)
  must not be duplicated.
- TASK-002 carry-over (decide and resolve, do not wave): a hand-made or
  half-provisioned default tree (root + `.obsidian-mem/metadata/` exist,
  `.INTENTS.md` absent) now enters the registry as `source: 'default'`,
  and `provisionCore()` skips its branch, so `.INTENTS.md` never seeds.
  Prefer the small self-heal: in `provisionCore()`, when the first shared
  vault is a `default`-source entry that this process did not newly
  create, run the idempotent `seedIntentsFile` (no notice, no mkdirp, no
  push) so the plugin-owned default vault always carries its intents
  file. Pin the behavior with a service test. Update TASK-003's case
  "provisioning after a restart-time status poll adds no second default
  entry", which currently asserts no `.INTENTS.md` write on that path.
- TASK-003 carry-over to triage (resolve or wave with a reason):
  `addVault` mode `shared` runs `mkdirp` on the raw path + metadataDir
  BEFORE its duplicate check, so a refused duplicate still mutates disk,
  unlike the shape-refusal path's "refuses before touching disk"
  contract. Decide: move the duplicate check ahead of the mkdirps, or
  wave with a one-line reason in the commit body.
- Commit messages in scope: the four preceding TASK commits.

Definition of Done: risks triaged (resolved or explicitly waved with a
one-line reason in the commit body); full `pnpm test` + `pnpm build` +
`pnpm lint` green; lib/client emit committed together.

Dependencies: TASK-001..TASK-004.

## Triage as landed

- Default-vault existence evidence: RESOLVED. The root +
  `.obsidian-mem/metadata/` pair now lives in the one private seam
  `ObsidianMemService.provisionedDefaultPath()` (canonicalizes on the way
  out); `loadRegistry()` is its only caller and holds no inline
  `fs.exists` pair.
- `source: 'default'` entry construction: RESOLVED. The one shape is
  `ObsidianMemService.defaultVaultEntry(path)`, feeding both the
  `provisionCore()` fresh push and the `loadRegistry()` on-disk inclusion.
- `status()` default-entry lookup: RESOLVED (no duplication existed, and
  the self-heal would have created one). The one home is the module
  function `findDefaultVault(vaults)`; `status()` and `provisionCore()`
  ride it.
- TASK-002 carry-over, intents self-heal: RESOLVED as decided. When the
  provisionCore branch finds a default-source entry instead of a fresh
  tree, it runs the idempotent `seedIntentsFile` (seed-only-when-absent;
  no notice, no mkdirp, no push). Pinned by the updated "provisioning
  after a restart-time status poll adds no second default entry" case
  (seed write present, default-tree mkdirps absent, one default entry, no
  notice) plus the new "the provisioning self-heal never overwrites a
  user-edited .INTENTS.md" case. The TASK-003 doc carries the refinement.
- TASK-003 carry-over, addVault mkdirp-before-duplicate: RESOLVED. The
  duplicate decision (canonicalize + registry find) now runs before the
  mode branches touch disk, so a refused duplicate leaves zero
  mutations; the accepted-add entry path re-canonicalizes after the
  mkdirps so fresh trees still store the realpath. The TASK-003 pin
  "the on-disk default vault refuses card-side mutation before
  provisioning" tightened back to `h.fs.mutations` empty.
- Wave: the pre-check dedups a brand-new path on its raw spelling only
  (before the mkdirp that makes it realpathable); a re-add of a
  deleted-but-registered tree through a symlinked parent is the one
  spelling the pre-check cannot see, judged negligible against keeping
  every refusal disk-free.
- Other risk classes over the four commits (bloaters, data clumps, magic
  numbers, overengineering): nothing else to fix. The client TASK-004
  hint constant is re-spelled in its spec by the established
  copy-pinning idiom (same as the Budget B caption pins); kept.

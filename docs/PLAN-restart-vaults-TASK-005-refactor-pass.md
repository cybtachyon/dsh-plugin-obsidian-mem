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

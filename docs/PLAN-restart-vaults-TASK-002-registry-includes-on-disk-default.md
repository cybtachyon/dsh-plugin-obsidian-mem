# TASK-002: the registry view includes the on-disk provisioned default vault

Files: `packages/service/src/service.ts`,
`packages/core/src/constants.ts` / `packages/core/src/vaults.ts` reads
for the layout seams (`defaultVaultPath`, `metadataDir`). No core change
expected unless a leaf seam is missing.

Problem: the provisioned default vault is pushed into the registry only
inside `provisionCore()`, and `persistVaultsFile` deliberately stores only
`source === 'card'` entries. After a restart with no other shared vault,
the previously provisioned `~/.dsh/obsidian-mem` disappears from the card
until first memory use re-provisions it.

Change:
- In `loadRegistry()`, after merging settings + card entries, when
  `firstSharedVault(vaults) === null` and the default vault at
  `defaultVaultPath(this.homedir())` is already provisioned on disk (its
  root exists AND `metadataDir(path)` exists; use `this.fs.exists`),
  append the entry `{ path: canonicalize(defaultPath), mode: shared,
  globalFile: GLOBAL_MEMORY_FILE_DEFAULT, source: 'default' }`.
  Canonicalize exactly as `provisionCore()` does today.
- `provisionCore()`: with the inclusion above, its `firstSharedVault ===
  null` branch now runs only for a genuinely fresh install (no on-disk
  default tree), so it keeps pushing the fresh entry and setting
  `this.defaultVault` + `noticeText` there. Do not set `defaultVault` or
  the notice when the entry came from the on-disk inclusion: the user
  decided the banner fires on fresh provisioning only (restarts stay quiet).
- `status()`: `defaultVaultPath` becomes
  `this.defaultVault?.path ?? (registry default-source entry?.path ?? null)`.
  Keep `notice: this.defaultVault === null ? null : this.noticeText`
  (notice stays fresh-provisioning-only by construction).

Invariants to preserve:
- No duplicate registration when a card/settings vault already covers the
  default path (the `firstSharedVault === null` gate plus the existing
  seen-set dedupe).
- `listVaults()` (hence the card add/remove routes and VaultGitManager
  gates) now sees the on-disk default pre-provisioning; verify
  `addVault` refusing to shadow it stays correct (it dedupes by canonical
  path against the live registry).
- `loadRegistry()` still never writes (no persistVaultsFile call).

Definition of Done:
- A fresh-process harness with an on-disk default tree (seeded root +
  metadata dir, no vaults.json) answers `status().vaults` containing the
  `default` entry and `status().defaultVaultPath` set, while
  `status().notice` is null and `h.fs.mutations` is empty.
- After `ensureMemoryAccess()` on that harness, no second default entry is
  pushed (registry length unchanged) and the notice stays null.
- A fresh-install harness (nothing on disk) still gets the notice and the
  pushed default entry exactly as today.
- `pnpm build` green; lib emit committed in the same commit.

Dependencies: TASK-001.

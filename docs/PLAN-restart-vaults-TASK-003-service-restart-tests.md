# TASK-003: pin restart-time registry visibility in the service suite

File: `packages/service/tests/service.spec.ts` (the
`vault registry and vaults.json` and `status, placeholders, ...` suites).

Add cases (extend the existing harness; seed files via its fs fake):
1. "status shows card and settings vaults before any provisioning":
   seed `vaults.json` (one card vault, shared) into the state dir; before
   any `ensureMemoryAccess`, `status().vaults` contains it with source
   `card`; `state` is `inactive`; `h.fs.mutations` is empty (status stayed
   write-free).
2. "status shows the on-disk provisioned default vault before
   provisioning": seed default root + metadata dir; assert the
   `default`-source row, `defaultVaultPath` set, `notice` null,
   mutations empty.
3. "a card vault shadowing the default path suppresses the default row":
   vaults.json registers the default path itself; assert one row with
   source `card`, no duplicate `default` row.
4. "provisioning after a restart-time status poll adds no second default
   entry": poll status first, then `ensureMemoryAccess()`; registry has
   one default entry; `notice` is null for that restart process (fresh
   provisioning only); `state` reaches `ready`.
5. Keep the fresh-install notice test green: nothing on disk, first
   `ensureMemoryAccess()` answers the notice and the row.
6. "the on-disk default vault refuses card-side mutation before
   provisioning" (TASK-002 carry-over): with the default row visible
   pre-provisioning, `removeVault(defaultPath)` hits the
   `source === 'default'` protection refusal and
   `addVault(defaultPath)` hits the duplicate refusal, replacing the old
   "not registered" answers.
7. Audit existing pins that assume `status().vaults === []` or
   `defaultVaultPath === null` on harnesses whose fake fs DOES carry a
   seeded default tree or vaults.json (search the spec); update only where
   the new read-only visibility is the intended behavior.

Coverage as landed (`packages/service/tests/service.spec.ts`):

- Case 1: `status, placeholders, ...` > "status shows card and settings
  vaults before any provisioning".
- Case 2: already pinned by TASK-002 as "status shows an on-disk default
  vault before provisioning, writing nothing".
- Case 3: "a card vault shadowing the default path suppresses the default
  row" (card `shared` and `read-only` shapes; the read-only one is the case
  that reaches `loadRegistry`'s `seen` belt).
- Case 4: "provisioning after a restart-time status poll adds no second
  default entry".
- Case 5: `ensureMemoryAccess` > "provisions default vault, db, pre-warm,
  client-after-readiness, collection" and "status reports the live index
  once ready" stayed green.
- Case 6: `vault registry and vaults.json` > "the on-disk default vault
  refuses card-side mutation before provisioning".
- TASK-005 refinement of cases 4 and 6: case 4 now pins the provisionCore
  intents self-heal (the hand-made tree's missing `.INTENTS.md` gets seeded
  once, still no default-tree mkdirp, still one default entry, still no
  notice) plus "the provisioning self-heal never overwrites a user-edited
  .INTENTS.md"; case 6 tightened to `h.fs.mutations` empty, because the
  duplicate decision now precedes every mkdirp.
- Case 7: no existing pin needed changing. Only the two TASK-002 cases seed
  the default root plus its metadata dir; every other `listVaults()` /
  `status().vaults` / `defaultVaultPath` pin runs on a harness with no
  on-disk default tree, and the seeded-`vaults.json` cases never asserted a
  pre-provisioning `status().vaults` (`listVaults()` already loaded the
  registry before this plan). `cordis-mount.spec.ts` mounts under a scratch
  home, so its empty-registry pin stays honest.
- Mutation checks (no src change kept): disabling the `loadRegistry`
  default-row belt, dropping that belt's `seen` guard, and reading
  `this.registry` in `status()` each turn at least one of these cases red.

Definition of Done: `pnpm test` green; new cases named as above; no test
weakens the `fs.mutations` write-free contract.

Dependencies: TASK-001, TASK-002.

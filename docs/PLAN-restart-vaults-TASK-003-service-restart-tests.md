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
6. Audit existing pins that assume `status().vaults === []` or
   `defaultVaultPath === null` on harnesses whose fake fs DOES carry a
   seeded default tree or vaults.json (search the spec); update only where
   the new read-only visibility is the intended behavior.

Definition of Done: `pnpm test` green; new cases named as above; no test
weakens the `fs.mutations` write-free contract.

Dependencies: TASK-001, TASK-002.

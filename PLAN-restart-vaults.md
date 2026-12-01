# PLAN-restart-vaults: restore vault visibility after a fresh host restart

On a fresh DSH restart the Obsidian Mem card shows `inactive` and an empty
vault list until an agent calls a memory tool. The card renders its state
badge and vault rows solely from the polled `GET /obsidian-mem/status`
(`packages/client/src/cardRoot.tsx`). `ObsidianMemService.status()`
(`packages/service/src/service.ts`) reads the private `this.registry` field,
which is `null` until the first `loadRegistry()` call; activation is
side-effect free, so nothing calls it until `provisionCore()` runs behind
`ensureMemoryAccess`/`ensureWriteAccess`. Persisted vaults
(`<stateDir>/vaults.json`) stay invisible. The provisioned default vault is
also invisible because `persistVaultsFile` stores only `source === 'card'`
entries and the default entry is pushed only inside `provisionCore()`.

Resolution (decided with the user 2026-11-30):

- `status()` answers the registry through the read-only `loadRegistry()`
  seam (the same one `listVaults()` and `GET /obsidian-mem/vaults` use), so
  persisted vaults show after a restart. Status must still never write and
  never provision (`fs.mutations` stays empty; no Milvus, no mkdirp).
- `loadRegistry()` includes an already-provisioned default vault on disk
  (root + `.obsidian-mem/metadata/` both exist) as a `source: 'default'`
  entry when no shared vault is registered, matching the
  `firstSharedVault === null` gate `provisionCore()` applies today.
- `defaultVaultPath` is derived from the same registry view
  (`this.defaultVault?.path ?? registry default entry?.path ?? null`).
- The one-time "using the default memory vault" notice fires on a genuinely
  fresh provisioning only (user decision: restarts do not re-notice; the
  visible `default` row carries the information).
- Lazy start stays: the badge keeps `inactive` until first memory use
  (user decision: activation remains side-effect free; Milvus/uvx never
  start unasked). A client hint line makes `inactive` self-explanatory so
  the state is not mistaken for lost vaults.

## Verification guidelines

- Repo gates from AGENTS.md apply: `pnpm build` (tsc -b --force, client
  bundle, verify-emit), `pnpm test` (coverage floors 85/85/78/85),
  `pnpm lint`, `prek run --files <paths>` before each commit.
- After any `packages/client/src` change: rebuild so `dsh/client.js` is
  regenerated and committed; `grep -c "node:" dsh/client.js` must stay 1.
- Host-side semantics: `packages/*/lib` is tracked; commits carry the emit.
  Verification of the live card needs a host restart performed by the user
  (never restart the host from the agent); the profile install is the repo
  symlink, so build + committed lib + user restart is the deploy path.
- The `status is side-effect free before provisioning` service test must
  stay green including its `h.fs.mutations` empty assertion.

## Task dependencies

- TASK-001 and TASK-002 touch the same file (`service.ts`); run 001 first,
  002 builds on its `status()` shape.
- TASK-003 (service tests) depends on TASK-001 + TASK-002.
- TASK-004 (client copy + client rebuild) is independent of 001-003.
- TASK-005 (Refactor pass) depends on TASK-001..TASK-004.
- TASK-006 (full gates) depends on all.

## Questionnaire answers (2026-11-30)

1. Ready badge after fresh restart: **Keep lazy start.** Badge stays
   `inactive` until first memory use; vault rows plus an explanatory hint
   remove the confusion.
2. Default-vault notice banner: **Fresh provisioning only.** The notice
   appears only when the default vault tree is newly provisioned in this
   process; restarts with an on-disk default do not re-notice.

## Tasks

 - [x] [TASK-001-status-via-load-registry](docs/PLAN-restart-vaults-TASK-001-status-via-load-registry.md)
 - [x] [TASK-002-registry-includes-on-disk-default](docs/PLAN-restart-vaults-TASK-002-registry-includes-on-disk-default.md)
 - [x] [TASK-003-service-restart-tests](docs/PLAN-restart-vaults-TASK-003-service-restart-tests.md)
 - [x] [TASK-004-client-inactive-hint](docs/PLAN-restart-vaults-TASK-004-client-inactive-hint.md)
 - [ ] [TASK-005-refactor-pass](docs/PLAN-restart-vaults-TASK-005-refactor-pass.md)
 - [ ] [TASK-006-verify-gates](docs/PLAN-restart-vaults-TASK-006-verify-gates.md)

# TASK-013: Wire the milvus.uvxPath config key the error copy already promises

Found by the TASK-011 docs pass. Both launcher messages tell the user to set it:

- `packages/service/src/milvus/launcher.ts` readiness bail: "Fix or unset
  config.uvxPath, or install uv …"
- `ensureUvx` not-found copy: "copy uvx in place or set the uvxPath config".

Neither is actionable today. `uvxPath` exists only as
`MilvusLauncherConfig.uvxPath`, reachable through the service's
`launcherFactory` test seam. `validateConfig`'s `milvus` group admits
`mode`, `address`, `dbPath`, `readinessTimeoutMs` and drops `uvxPath` into
`UNKNOWN_CONFIG_KEYS` (warn-don't-die), and `startIndexStack` never forwards it.
The consequence lands exactly on the platform this plan targets: a Windows host
whose uv sits outside `PATH` and `%USERPROFILE%\.local\bin` has no way to point
the plugin at it.

Decision (user, 2026-12-02): wire the key, do not reword the copy.

Changes:

- `packages/service/src/config.ts`:
  - `ObsidianMemConfig.milvus` gains `uvxPath?: string`;
    `ObsidianMemResolvedConfig.milvus` gains `uvxPath: string`.
  - `defaults()` seeds `uvxPath: ''`, the same "unset" sentinel `dbPath` and
    `model.cacheDir` use, so the schema stays idempotent when cordis
    re-validates a resolved row.
  - `validateConfig`: add `uvxPath` to the `milvus` known-key list and validate
    it through the shared `stringOr` rule at path `['milvus', 'uvxPath']`.
  - `resolveServiceConfig`: expand `~` and absolutize a non-empty `uvxPath`
    through `expandHome`; `''` passes through as the unset sentinel. This is the
    only place `$HOME` enters, matching the existing layout discipline.
  - `uvxPath` stays out of `CARD_SETTINGS_KEYS`: like `milvus.mode`, `address`,
    and `readinessTimeoutMs` it is an infra knob, profile-row config only. State
    that in the `CARD_SETTINGS_KEYS` comment if the comment enumerates them.
- `packages/service/src/service.ts`, the `launcherFactory` call in
  `startIndexStack`: forward it with a conditional spread so
  `exactOptionalPropertyTypes` keeps the launcher's `uvxPath?: string` clean,
  the same shape as the existing `address` line:
  `...(this.config.milvus.uvxPath === '' ? {} : { uvxPath: this.config.milvus.uvxPath })`.
- `README.md`: the Configuration paragraph that currently describes the
  override's status quo becomes the plain `milvus.uvxPath` row, and the Technical
  Background step that names the probe order can point at the override.
- `AGENTS.md`: the Cross-platform prerequisites bullet gains one clause naming
  `milvus.uvxPath` as the profile-row escape hatch.

Definition of Done:

- `packages/service/tests/config.spec.ts`: a mounted `milvus.uvxPath` resolves
  to the given value; `''` and omitted resolve to `''`; a non-string reports one
  issue at `['milvus', 'uvxPath']` and keeps the default; a mounted row no
  longer lists `milvus.uvxPath` under `UNKNOWN_CONFIG_KEYS`; the shipped-defaults
  pin includes `uvxPath: ''` (use `toStrictEqual` for the default-shape pin, per
  the existing config-group rule).
- `resolveServiceConfig` test: `~/bin/uvx.exe` expands against the home and an
  absolute path passes through.
- `packages/service/tests/service.spec.ts`: the launcher factory options carry
  the forwarded `uvxPath` when configured and omit the key when it is `''`.
- `packages/service/src/milvus/launcher.ts` needs no change: its override branch
  is already verbatim. The two error copies become true as written.
- `pnpm build`, `pnpm lint`, `pnpm test`, `pnpm test:coverage` pass with the
  floors in `vitest.config.ts` unmoved.

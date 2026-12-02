# TASK-002: Add the one uvx resolver over the core candidate list

Create `packages/service/src/milvus/uv.ts` exporting the single `uvx` locator
that the launcher (TASK-003) and the service pre-warm (TASK-008) both call.

API to ship:

- `export interface ResolveUvxInput { platform: HostPlatform; env: NodeJS.ProcessEnv; home: string; isExecutable?: (path: string, platform: HostPlatform) => boolean }`
- `export function resolveUvx(input: ResolveUvxInput): string | null`
  Builds candidates with `uvCandidatePaths` from core (PATH split with
  `splitPathEntries(env.PATH ?? '', platform)`, home, platform, and
  `env.LOCALAPPDATA` as `localAppData`), probes each with the injected
  `isExecutable`, and returns the first hit.
- `export function defaultIsExecutable(): (path: string, platform: HostPlatform) => boolean`
  The only fs touch: `accessSync(path, constants.F_OK)` on Windows,
  `accessSync(path, constants.X_OK)` elsewhere, wrapped so any throw reads as
  `false`. State why in the comment: on Windows the check is existence of
  `uvx.exe` and `fs.constants.X_OK` carries no meaning there.

Definition of Done:

- `packages/service/tests/milvus-uv.spec.ts` (new file) asserts, with an
  injected `isExecutable` and `env`/`home`, that: a Linux PATH hit wins over
  `~/.local/bin`; a Windows host finds `uvx.exe` and never a bare `uvx`; a
  Windows host finds a WinGet-Links or scoop shim entry when PATH lacks uv; a
  missing uv reads as `null` with no throw; the default probe never throws for a
  nonexistent path.
- `pnpm build`, `pnpm lint`, `pnpm test` pass and the coverage floors hold.
- No `process.env`, `homedir()`, or `process.platform` read inside `uv.ts`:
  every fact arrives through the input.

# TASK-001: Add the pure host-platform prerequisite module to core

Create `packages/core/src/host-platform.ts`, the single place that turns a Node
platform string into host facts and OS-keyed prerequisite data. No `node:`
imports: platform, environment values, and home arrive as parameters, matching
core's env-free discipline. Export the module from `packages/core/src/index.ts`.

API to ship:

- `export type HostPlatform = 'linux' | 'windows' | 'macos'`
- `export const HOST_PLATFORM_BY_NODE_PLATFORM: Record<string, HostPlatform>`
  mirroring the reference osMap (`linux`, `win32`, `darwin`).
- `export function hostPlatform(nodePlatform: string): HostPlatform`
  (unknown values read as `linux`, like the reference `?? 'linux'`).
- `export function pathDelimiter(platform: HostPlatform): ';' | ':'` plus
  `export function splitPathEntries(pathValue: string, platform: HostPlatform): string[]`
  so PATH parsing never depends on the running host's `path.delimiter`.
- `export function uvExecutableNames(platform: HostPlatform): readonly string[]`
  (`['uvx.exe']` on Windows, `['uvx']` elsewhere).
- `export const UV_INSTALL_SCRIPT_UNIX = 'https://astral.sh/uv/install.sh'` and
  `export const UV_INSTALL_SCRIPT_WINDOWS = 'https://astral.sh/uv/install.ps1'`
  (replaces the launcher's `UV_INSTALL_SCRIPT`).
- `export interface UvInstallCommand { command: string; args: readonly string[]; manualHint: string }`
  and `export function uvInstallCommand(platform: HostPlatform): UvInstallCommand`.
  Windows: `command: 'powershell.exe'`,
  `args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', 'irm https://astral.sh/uv/install.ps1 | iex']`.
  Linux and macOS: `command: 'sh'`,
  `args: ['-c', 'curl -LsSf https://astral.sh/uv/install.sh | sh']`.
  `manualHint` carries the copy/paste one-liner for that OS, for error messages.
- `export function uvCandidateDirectories(input: { pathEntries: readonly string[]; home: string; platform: HostPlatform; localAppData?: string }): string[]`
  returning PATH entries first, then `~/.local/bin` (the uv installer target on
  every OS), then, on Windows only, `~\scoop\shims` and
  `%LOCALAPPDATA%\Microsoft\WinGet\Links` when `localAppData` is supplied.
  Join with the caller-supplied separators through a `joinPath` parameter or
  `node:path` in the caller: core must not import `node:path` for this, so the
  function returns directory fragments and the caller joins, or accept a
  `joinPath` callback. Pick one and state it in the doc comment.
- `export function uvCandidatePaths(input: same as uvCandidateDirectories plus nothing new): string[]`
  the directory list crossed with `uvExecutableNames(platform)`.

Definition of Done:

- `packages/core/tests/host-platform.spec.ts` covers: osMap for `win32`,
  `darwin`, `linux`, and an unknown value; PATH split on `;` versus `:`;
  candidate names on Windows versus POSIX; candidate directory order and
  de-duplication when a directory is already on PATH; `uvInstallCommand` for
  all three platforms (exact `command` plus `args`, and that Windows never
  names `sh` or `curl`).
- The module is exported from the core barrel and `pnpm build`, `pnpm lint`,
  and `pnpm test` pass; coverage floors in `vitest.config.ts` hold.

# TASK-003: Route the launcher's uvx resolution through resolveUvx

In `packages/service/src/milvus/launcher.ts`:

- Delete the private `findUvx()` (PATH plus a hardcoded `~/.local/bin` join) and
  call `resolveUvx` from `./uv.js` instead.
- Add `platform?: string` to `MilvusLauncherOptions` (default
  `process.platform`), store it as a `HostPlatform` through `hostPlatform()`,
  and pass it to `resolveUvx` and to the install command (TASK-004) and the kill
  path (TASK-007). Keep `env` and `homedir` options as they are.
- Keep the `config.uvxPath` override as the first branch of `ensureUvx()`: an
  explicit path is used as given, with no probe, exactly as today.
- Make the not-found error copy host-aware: it names `uvInstallCommand(platform).manualHint`
  for the host OS and the `uvxPath` config knob, and drops the current
  `curl ... | sh`-only recipe.

Definition of Done:

- `packages/service/tests/milvus-launcher.spec.ts` keeps its existing
  "finds uvx on PATH before probing ~/.local/bin" contract on Linux and gains a
  case that injects `platform: 'win32'`, an `env` whose PATH holds a
  `uvx.exe`-only directory, and asserts the spawn command is that
  `uvx.exe` path.
- A case asserts a `win32` host with no uv anywhere rejects with an error whose
  message names `install.ps1` (not `install.sh`) and mentions `uvxPath`.
- `grep -rn "findUvx" packages/service/src` prints nothing.
- `pnpm build`, `pnpm lint`, `pnpm test` pass; coverage floors hold.

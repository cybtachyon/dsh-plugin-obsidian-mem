# TASK-004: Run the OS-native uv installer instead of sh

In `packages/service/src/milvus/launcher.ts`, rewrite `installUv()` to spawn
`uvInstallCommand(this.platform)` from core through the existing injected
`LiteSpawner`, with argv rather than a shell line, so no `sh` and no
`shell: true` appears anywhere:

- Windows: `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass
  -Command "irm https://astral.sh/uv/install.ps1 | iex"`.
- Linux and macOS: `sh -c 'curl -LsSf https://astral.sh/uv/install.sh | sh'`.
- Delete the launcher's own `UV_INSTALL_SCRIPT` constant and re-export nothing
  in its place; consumers read core. If the constant is referenced outside the
  launcher, update the reference rather than keeping a duplicate.
- After a clean or failed installer exit, re-run `resolveUvx` and report the
  outcome; a fresh install into `~/.local/bin` is found without PATH surgery.
- Comment the why: the reference plugin keys its install blocks per OS because
  `sh` is not a Windows binary, and Windows uv ships `uvx.exe` from the
  PowerShell installer into `%USERPROFILE%\.local\bin`.

Definition of Done:

- Launcher tests assert the recorded spawn call for `platform: 'win32'` is
  `powershell.exe` with `install.ps1` in the args and never contains `sh -c`,
  and that the Linux call stays `sh` with `install.sh`.
- The existing "auto-installs uv when uvx is absent and reports offline on
  failure" test still passes with its updated command shape.
- `grep -rn "spawner('sh'\|spawn('sh'" packages/*/src` prints nothing.
- `pnpm build`, `pnpm lint`, `pnpm test` pass; coverage floors hold.

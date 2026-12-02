# TASK-010: Run the unit tier on the other host platforms in CI

`.github/workflows/ci.yml` runs one `ubuntu-latest` job, so a Windows-shaped
regression (the bug that motivated this plan) cannot be caught before release.

Changes (Q4 answer: both `windows-latest` and `macos-latest`):

- Add the answered runner jobs. Each runs the unit tier only: `pnpm install
  --frozen-lockfile`, `pnpm run lint` where it is shell-safe on that runner,
  `pnpm run typecheck`, `pnpm run build`, `pnpm test`. Skip
  `npm pack --dry-run` and `pnpm test:coverage` on the added runners so the
  coverage floors are enforced once, on Linux.
- Keep the existing `verify` job and its pin SHAs unchanged; new steps reuse the
  same pinned action versions.
- Fix whatever the unit tier surfaces on the added runner. Known candidates:
  `packages/service/tests/milvus-launcher.spec.ts` writes a `uvx` file and
  `chmodSync`s it (POSIX-mode dependent), and any test asserting a `/`-joined
  path. TASK-005 carry-in, same shape: the `'auto-installs uv when uvx is
  absent'` case expects the installer `command` `sh` without injecting
  `platform`, so a Windows host spawns the `powershell.exe` argv and the
  `sh` lookup finds nothing; inject `platform: 'linux'` there (every newer
  resolution case already injects). Make such tests platform-conditional or
  inject the seam instead of deleting the assertion.
- Lint the workflow with `jactionlint` from the repo root afterwards.

Definition of Done:

- The added job(s) exist, and `jactionlint` run from the repo root is clean.
- The unit tier's POSIX-only spots are gone or gated, with the reason in a
  comment.
- Report the local Linux run of the suite plus an explicit note about which
  assertions could not be executed on a real Windows/macOS host.
- `pnpm test`, `pnpm lint`, `pnpm build` pass locally.

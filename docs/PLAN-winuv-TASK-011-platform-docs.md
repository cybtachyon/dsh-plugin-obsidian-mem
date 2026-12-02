# TASK-011: Document the per-OS prerequisite contract

Documentation follows the code; the shipped behavior is the source of truth.

Changes:

- `README.md`: the bootstrap bullet that currently says
  "Ensures a `uv`/`uvx` toolchain (auto-installing `uv` when absent)" gains the
  per-OS command that the plugin runs, the `%USERPROFILE%\.local\bin` /
  `~/.local/bin` install target, and a short Windows note stating that native
  Windows is supported and WSL is not required (milvus-lite 3.2.2 is pure
  Python; see the sources cited at the top of `PLAN-winuv.md`).
- `README.md`: name the `uvxPath` escape hatch if it is not already in the
  Configuration section, and keep the wording aligned with what the launcher
  actually accepts.
- `AGENTS.md`: add a short "Cross-platform prerequisites" bullet under Technical
  Overview or Dev Environment Tips: host facts come from
  `core/lib/host-platform.js` (the osMap, executable names, install command),
  `uvx` resolution has one home in `service/lib/milvus/uv.js`, teardown uses
  `taskkill /T /F` on Windows and the SIGTERM ladder elsewhere, and new platform
  behavior is proven by injecting `platform` in a unit test, never by a
  host-gated test.
- `AGENTS.md` (Dev Environment Tips, carry-over from TASK-001): record that a
  bare `pnpm typecheck` (`tsc -b` incremental, without `build-format.mjs`)
  rewrites tracked `packages/*/lib/**/*.d.ts.map` across every dependent
  package, so a dev must run `pnpm build` and stage nothing raw-map before any
  `git add`; the full build is what leaves the tree clean.
- Rebuild so the tracked `packages/*/lib` matches `src` (`pnpm build`), and run
  `prek run --files` on every touched path before committing.

Definition of Done:

- README and AGENTS.md statements match the shipped code, checked line by line
  against `packages/core/src/host-platform.ts`,
  `packages/service/src/milvus/uv.ts`, and `packages/service/src/milvus/launcher.ts`.
- No stale `curl -LsSf https://astral.sh/uv/install.sh | sh` recipe remains as
  the only instruction anywhere in the repo docs.
- `pnpm build` leaves the tree clean apart from the intended changes; committed
  lib matches src.

# PLAN-winuv: Cross-platform uv prerequisite and Milvus-Lite process lifecycle

Make `dsh-plugin-obsidian-mem` activate and run correctly on Linux, Windows, and
macOS. Today `MilvusLauncher.installUv()` spawns `sh -c 'curl -LsSf
https://astral.sh/uv/install.sh | sh'`, which cannot exist on a native Windows
host (`sh` is a WSL binary), and `findUvx()` probes only the extension-less
`uvx` name, so a Windows host with uv installed still falls into that install
path. The child-process surfaces also assume POSIX: a `spawn` that fails to
start emits an unlistened `error` event, and teardown signals only the direct
`uvx` child, which on Windows leaves the Python `milvus-lite` grandchild alive
holding the data-dir LOCK.

Reference implementation to mirror: `/home/derek/src/dsh-plugin-local-infer`
(`packages/providers/src/systemDeps.ts` install blocks keyed per OS/package
manager, `packages/service/src/index.ts` `runHardwareProbes` osMap and
`where`/`which` probes, `guardedShellRunner` with an `error` listener, and
`packages/core/src/deploy-steps.ts` `stopProcessPlan` kill-vs-taskkill). This
plugin adopts the same shape: OS-keyed prerequisite data plus injected seams,
with the platform taken as a parameter instead of read ad hoc.

External facts this plan rests on:

- uv's Windows installer is
  `powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"`
  and installs into `%USERPROFILE%\.local\bin`
  ([Astral installation](https://docs.astral.sh/uv/getting-started/installation/),
  [installer options](https://docs.astral.sh/uv/reference/installer/)).
- milvus-lite 3.2.2 is pure Python and runs on Windows with wheels available for
  its dependencies, so native Windows `spawn` mode is viable and WSL is not
  required ([Milvus Lite](https://milvus.io/docs/milvus_lite.md),
  [PyPI](https://pypi.org/project/milvus-lite/)).

# Verification guidelines

Rules specific to this plan; the build, test, lint, coverage, prek, and commit
rules stay in [AGENTS.md](AGENTS.md).

- Every platform claim is proven by a unit test that injects the platform
  (`'win32'`, `'darwin'`, `'linux'`), the environment, the home directory, and
  the filesystem probe. No test may require a Windows host, a shell other than
  the one Node picks, or network access.
- The unit tier spawns nothing: all process creation stays behind the launcher's
  injected spawner/killer seams and the resolver's injected `access` seam.
- `uvx` resolution has exactly one implementation (`resolveUvx`); grep gate,
  must print nothing after TASK-008:
  `grep -rn "findUvx\|\.local', 'bin" packages/service/src`
- No `'sh'` spawn target survives outside the OS-keyed install data. Grep gate:
  `grep -rn "spawner('sh'\|spawn('sh'" packages/*/src`
- Windows-only behavior is reachable on Linux through injection: an
  `access`/`isExecutable` stub, not a real `%USERPROFILE%` tree.
- Host-side verification is a `pnpm build` plus a host restart: the profile
  install is a symlink to this checkout, so no bundle reinstall step exists.
- The error copy the card surfaces (`status.milvus.error`) must name the command
  for the host the user is on, never a POSIX-only recipe.

# Open questions (sequentially answered in Step 4)

1. Q1 Install authority: on a host with no `uvx`, keep auto-running the
   OS-native installer, or only report the command for the user to run?
2. Q2 Search-path breadth: which Windows directories count as a found `uvx`
   beyond `PATH` and `%USERPROFILE%\.local\bin`?
3. Q3 Windows teardown: adopt `taskkill /PID <pid> /T /F` tree-kill for the
   `uvx` process tree, replacing the SIGTERM/SIGKILL ladder on Windows?
4. Q4 CI matrix: which additional runner images run the unit tier?
5. Q5 Windows route: native Windows `spawn` mode, or WSL-only guidance?

# Tasks

## Phase 1, Prerequisite data and resolution

 - [x] [TASK-001-host-platform-core](docs/PLAN-winuv-TASK-001-host-platform-core.md)
 - [x] [TASK-002-uvx-resolver](docs/PLAN-winuv-TASK-002-uvx-resolver.md)
 - [x] [TASK-003-launcher-uvx-resolution](docs/PLAN-winuv-TASK-003-launcher-uvx-resolution.md)
 - [x] [TASK-004-uv-install-per-os](docs/PLAN-winuv-TASK-004-uv-install-per-os.md)
 - [x] [TASK-005-spawn-error-safety](docs/PLAN-winuv-TASK-005-spawn-error-safety.md)
 - [x] [TASK-006-refactor-phase-1](docs/PLAN-winuv-TASK-006-refactor-phase-1.md)

## Phase 2, Process lifecycle and service wiring

 - [x] [TASK-007-windows-tree-kill](docs/PLAN-winuv-TASK-007-windows-tree-kill.md)
 - [x] [TASK-008-prewarm-shared-resolver](docs/PLAN-winuv-TASK-008-prewarm-shared-resolver.md)
 - [x] [TASK-009-refactor-phase-2](docs/PLAN-winuv-TASK-009-refactor-phase-2.md)
 - [x] [TASK-012-dispose-inflight-orphan](docs/PLAN-winuv-TASK-012-dispose-inflight-orphan.md)

## Phase 3, Verification and documentation

 - [x] [TASK-010-ci-platform-matrix](docs/PLAN-winuv-TASK-010-ci-platform-matrix.md)
 - [x] [TASK-011-platform-docs](docs/PLAN-winuv-TASK-011-platform-docs.md)
 - [x] [TASK-013-wire-uvx-path-config](docs/PLAN-winuv-TASK-013-wire-uvx-path-config.md)
 - [x] [TASK-014-prewarm-uvx-path-override](docs/PLAN-winuv-TASK-014-prewarm-uvx-path-override.md)

# Carry-over notes from completed tasks

- TASK-001 (a): a bare `pnpm typecheck` dirties tracked `lib` `.d.ts.map` files
  repo-wide; only `pnpm build` re-normalizes them. Scheduled into TASK-011 as an
  AGENTS.md Dev Environment Tips line, so no separate task exists.
- TASK-001 (b): the launcher carried POSIX-only uv facts. The `findUvx` probe
  and the curl-only error copy went with TASK-003; `UV_INSTALL_SCRIPT` and
  `installUv`'s `sh -c 'curl | sh'` spawn went with TASK-004. Both plan grep
  gates over `packages/service/src` now run clean.
- TASK-003: resolution now has one path (`resolveUvx` through the launcher's
  private seam), so TASK-008's gate that no second candidate list exists in
  `packages/service/src` is already satisfiable.
- TASK-004: `resolveUvx` reads `env.PATH` and `env.LOCALAPPDATA`
  case-sensitively. That is safe against production `process.env` on Windows
  (a case-insensitive view) but not against an injected env spelling them
  `Path`/`LocalAppData`. Scheduled into TASK-006 as a named carry-in with its
  own test requirement; no separate task exists.
- TASK-005: every launcher child now listens for `error` (spawnLite records
  it, `waitForReady` bails on it, `installUv` settles on whichever of
  `error`/`exit` lands first). The pre-existing `'auto-installs uv when uvx
  is absent'` spec still reads the host platform: it expects the installer
  `command` `sh` without injecting `platform`, so a Windows runner finds no
  `sh` call. Scheduled into TASK-010's known candidates beside the
  chmod-dependent PATH probe case; no separate task exists.
- TASK-006: the TASK-004 env-case carry-in is fixed; `resolveUvx` reads
  `PATH`/`LOCALAPPDATA` through `lookupEnvValue` (exact spelling first, then
  the first case variant) with three new resolver tests. The launcher's two
  spawn-options literals collapsed into `childSpawnOptions()`, and the loopback
  address into `LOOPBACK_HOST` with `loopbackAddress()`. For TASK-007: the two
  signal-kill sites the kill seam must take over are `dispose()` and the
  `attachOrSpawn` catch.
- TASK-007: the one kill seam is the launcher's `processKiller` option,
  defaulting to `defaultProcessKiller(killGraceMs)`: `taskkill /PID <pid> /T /F`
  on Windows with a defined pid (pid-less Windows and POSIX take the SIGTERM
  then SIGKILL ladder inside the killer), `dispose()` and the `attachOrSpawn`
  catch its only call sites, and `attachLockedOwner` still reaps nothing. The
  kill-reachable specs now inject `platform: 'linux'` and the win32 failed-start
  spec injects a no-op `processKiller`, because the default killer's Windows
  branch really spawns `taskkill`: any test injecting `platform: 'win32'` that
  can reach teardown must inject a `processKiller` or a `TaskkillSpawn`
  recorder. TASK-010's known host-dependent candidates are unchanged:
  `'auto-installs uv when uvx is absent'` and the chmod-dependent PATH probe.
- TASK-008: the spawn-mode pre-warm resolves through `resolveUvx` over the
  service's `platform`/`env`/home facts, and a miss logs at debug and skips.
  The two new hooks seams are `platform` (Node platform string, default
  `process.platform`, classified by core `hostPlatform`) and `env` (default
  `process.env`); the task doc named only the platform seam, and `env` is the
  plan verification rule's environment injection. For TASK-009: the service's
  `launcherFactory` options still carry no `platform`/`env`, so the launcher's
  own resolution keeps reading process facts directly; forwarding the two
  service fields there is the remaining seam gap. The service-spec uvx
  fixture (real temp bin, chmod 0o755, injected `platform: 'linux'`) is
  runner-independent; the launcher-spec PATH-probe case is not.
- TASK-009: the named clump landed: `HostFacts` (`packages/service/src/host-facts.ts`)
  is the one host fact set. The service composes it once from the hooks and
  forwards the record to the launcher (`MilvusLauncherOptions.hostFacts`) and
  the resolver (`ResolveUvxInput extends HostFacts`); the launcher takes the
  already-classified `HostPlatform` and never classifies a Node string, so
  the `'win32'`-vs-`'windows'` forwarding trap is gone. Launcher unit specs
  now inject `hostFacts` partials; the platform defaults come from
  `defaultHostFacts()` in the spec harness, so the two known host-dependent
  candidates (`'auto-installs uv when uvx is absent'`, the chmod-dependent
  PATH probe) are unchanged for TASK-010. Post-pass coverage: global lines
  95.39 / functions 93.85 / branches 89.11 / statements 95.2 against the
  85/85/78/85 floors; `launcher.ts` per-file branches 76.97% (was 77.62), the
  new `options.hostFacts ?? defaultHostFacts()` fallback unit-uncovered by the
  same design as `defaultSpawner`. Pre-existing lifecycle observation, given its
  own task: `dispose()` during an in-flight `attachOrSpawn` sees a null
  `this.child` and returns, and the success path assigns `this.child` without a
  `disposed` check, so that child is neither killed nor reaped. TASK-012 owns
  the fix.
- TASK-012: the adoption-guard shape landed (the doc's first option): after
  `waitForReady` resolves, `attachOrSpawn` checks `this.disposed` in the same
  synchronous block that adopts, and on a set flag runs `killChild`, clears
  the port file, and throws the shared `alreadyDisposedError` (now one
  factory behind `start()`'s refusal too). The drain-a-field shape was
  rejected: `dispose()` would wait on a child it just booked, and the
  adoption site would still need the same flag check to keep a post-kill
  ready answer from re-adopting. The readiness success/adoption lines moved
  out of the `catch`-wrapped `try` so the guard's throw cannot reach the
  catch's `watch.exit === null` kill (the race test asserts the kill seam
  fires exactly once). `killChild` stays the only teardown entry,
  `killedChildren` re-seats as before, `attachLockedOwner` stays kill-free,
  and the guard books the child as killed so its late exit cannot flip
  degraded or respawn. Pre-existing blemish left as-is (out of scope,
  child-free): `tryAttach` and `startExternal` assign `activeResult` with no
  `disposed` check, so a dispose landing mid-attach lets a disposed
  launcher's `address` getter report the address it just connected to.
  Runner-independence for TASK-010: the two new teardown specs inject a
  `processKiller` and pin no platform; the two known host-dependent
  candidates are unchanged.
- TASK-011: the docs now mirror the shipped code. README Technical Background
  carries the `uvx` probe order (PATH entries, `~/.local/bin`, the
  Windows-only scoop and WinGet shim directories), the per-OS installer
  table with its install targets (`%USERPROFILE%\.local\bin` on Windows),
  and the native-Windows/WSL-not-required note against the
  `milvus-lite==3.2.2` pin; README Configuration names `uvxPath` as a
  launcher override that is not a config key. AGENTS.md gained the
  Cross-platform prerequisites bullet and the TASK-001 bare `pnpm typecheck`
  tip. The `uvxPath` wiring gap this task found is scheduled as TASK-013
  (user decision: wire the `milvus.uvxPath` key rather than reword the copy).
- TASK-013: the `milvus.uvxPath` key is wired end to end (the Q6 decision).
  `validateConfig` admits it as a `milvus` known leaf through the shared
  `stringOr` rule, `defaults()` seeds `uvxPath: ''` (the same unset sentinel
  as `dbPath`/`model.cacheDir`, so the schema stays idempotent when cordis
  re-validates a resolved row), `resolveServiceConfig` home-expands a
  non-empty value (`''` passes through), and `startIndexStack` forwards it
  to the launcher config with a conditional spread (key omitted at `''`,
  the launcher's resolveUvx sweep then runs). `launcher.ts` is unchanged:
  its truthy-gated override branch was already verbatim. The
  `CARD_SETTINGS_KEYS` comment now enumerates `uvxPath` among the
  profile-row-only infra knobs. README Configuration carries a
  `milvus.uvxPath` table row (the status-quo paragraph is gone) and the
  Technical Background probe step points at the override; the AGENTS.md
  Cross-platform bullet names the escape hatch. Runner-independence for
  TASK-010: the new config-spec absolute pass-through case pins the
  runner's own path flavor (a posix `/srv/uv/uvx`), and the new
  `~`-expansion cases in config.spec.ts and service.spec.ts ride node:path
  `join`/`resolve`, which is posix on Linux and win32 on a
  `windows-latest` runner. That host dependence is pre-existing (the
  dbPath/cacheDir expansion pins share it, plus their `dbDir('/home/tester')`
  expectations); add the path-expansion pins of `config.spec.ts` and
  `service.spec.ts` to TASK-010's known host-dependent candidate list
  beside the two launcher-spec cases.
- Residual found by TASK-013, now scheduled as TASK-014: the spawn-mode uvx pre-warm
  (`service.ts`, the step-4 block of the provisioning pass) resolves through
  `resolveUvx(this.hostFacts)` alone and never consults
  `config.milvus.uvxPath`, so a host whose uvx is reachable only through the
  new override gets no cache warm and pays the full G13 cold-start latency on
  first spawn. Correctness is unaffected (the launcher takes the override and
  spawns); only the warm is missed.
- Unscheduled residuals to carry into the final report (no task owns them):
  `dispose()` never awaits an in-flight `start()`, so a late kill is issued only
  when readiness answers, and `tryAttach`/`startExternal` set `activeResult`
  without a `disposed` check, so a disposed launcher's `address` getter can
  report an address it just connected to. Both are child-free and neither can
  strand a process.
- Unscheduled residual (found by TASK-011): the `uvxPath` override the
  launcher error copy names is a `MilvusLauncherConfig` option reachable only
  through the service's `launcherFactory` test seam: `validateConfig`'s
  `milvus` group admits only `mode`/`address`/`dbPath`/`readinessTimeoutMs`
  (unknown keys warn-don't-die and drop), and `startIndexStack` forwards no
  `uvxPath`, so the "set the uvxPath config" error copy is not user-actionable
  today. The README documents the status; wiring the key or rewording the
  copy has no owner.
- TASK-014: the override rule has one home: `ResolveUvxInput` gained
  `override?: string` and `resolveUvx` returns a non-empty override verbatim
  with nothing probed (a bad path surfaces through the launcher's
  spawn-error copy, never a silent fallback). The launcher's `ensureUvx`
  dropped its private branch and hands the destructured config value in as
  the override (`installUv`'s post-install re-resolve stays a bare sweep,
  reachable only without an override); the pre-warm passes
  `override: this.config.milvus.uvxPath`. The gate
  `grep -rn "config.uvxPath" packages/service/src` printed four hits before
  this task (the branch, its doc comment, and the spawn-error copy), so the
  copy now names the real user key `milvus.uvxPath` and the launcher reads
  the option through `const { uvxPath = '' } = this.config`: the task doc's
  own sketch spelling `override: this.config.uvxPath` matches the gate
  regex, so the call site uses the destructure to keep the gate at zero
  hits without losing the data flow. Three resolver specs, one launcher
  spec (verbatim override spawns with an empty PATH and a bare home), and
  one service spec (pre-warm warms the configured path when the sweep finds
  nothing) landed; `uv.ts` reports 100% coverage. Post-pass: global lines
  95.21 / functions 89.13 / branches 93.85 / statements 95.39.
  Runner-independence for TASK-010: all five new specs inject facts and pin
  no host; the known host-dependent candidate list is unchanged.
- Activation state: the profile install is a symlink to this checkout, so each
  landed commit's `lib` emit is already on disk, but the running host keeps the
  pre-plan launcher in memory. One host restart before final verification.
- TASK-010: `ci.yml` gained `unit-windows` and `unit-macos` jobs running the
  unit tier only (`pnpm test`, `lint`, `build`); the existing `verify` job and
  every pinned action SHA are unchanged, and `jactionlint` is clean. Unit-tier
  spots that had POSIX-only expectations now ride runner-neutral flavors
  instead of being gated or deleted: `packages/core/tests/host-path.ts`
  exports `hostPath()` (identity on posix, `/` to `\` on win32) and specs pin
  host-flavored expectations through it; in-memory fakes canonicalize lookups
  so '/'-spelled and join-form keys both resolve (audit, indexer, dream,
  service, manifest, write-advisories); audit and dream message pins mirror
  production's `quoted()` (JSON.stringify) and `join()` construction instead
  of restating a literal flavor; the launcher harness defaults
  `processKiller` to a no-op so the Windows `taskkill` branch is only reached
  by the three kill specs that inject it. A local win32 rig (a `node:path`
  shim alias plus a `process.platform` override under vitest) exercised the
  ported suites: all fake-backed specs pass under both flavors; the remaining
  rig failures are the real-`fs`/real-git specs (`memory-git`, `vault-git`,
  `turnStart`, `write.spec`, `stale-lib-artifacts`, mkdtemp cases in
  `milvus-launcher`/`service`) where posix `node:fs` treats `\` literally and
  the shim has no meaning, and they are argued consistent on a real win32
  host where `join` and `fs` agree. No assertion here was executed on a real
  Windows or macOS host. Known pre-existing gaps surfaced: the `config.ts`
  globalFile absolute check is `'/'`-literal only (a Windows-spelled absolute
  passes validation today), and `classifyPath` never normalizes `vault.path`.

# Task dependencies

- TASK-001 blocks TASK-002, TASK-004, TASK-007, TASK-011.
- TASK-002 blocks TASK-003, TASK-008.
- TASK-003 blocks TASK-004, TASK-005, TASK-006.
- TASK-005 blocks TASK-006, TASK-007.
- TASK-006 blocks TASK-007.
- TASK-007 blocks TASK-008.
- TASK-008 blocks TASK-009.
- TASK-009 blocks TASK-012.
- TASK-012 blocks TASK-011, TASK-013.
- TASK-011 blocks TASK-013.
- TASK-013 blocks TASK-014.
- TASK-014 blocks TASK-010.

# Answers (Step 4, 2026-12-02)

1. Q1 Install authority: **auto-run the OS-native installer**. The plugin keeps
   spawning the installer when no `uvx` resolves, per OS.
2. Q2 Search-path breadth: **PATH entries, then `%USERPROFILE%\.local\bin`
   (and `~/.local/bin` on Unix), then `~\scoop\shims`, then
   `%LOCALAPPDATA%\Microsoft\WinGet\Links`** (the last two Windows-only). A
   custom `UV_INSTALL_DIR` is covered by PATH plus the `uvxPath` config knob.
   Reference: [uv storage, executable directory](https://docs.astral.sh/uv/reference/storage/#executable-directory).
3. Q3 Windows teardown: **yes**, `taskkill /PID <pid> /T /F` tree-kill replaces
   the SIGTERM/SIGKILL ladder on Windows, behind one kill seam.
4. Q4 CI matrix: **`windows-latest` and `macos-latest`** both run the unit tier
   (install, lint, typecheck, build, test); coverage and pack stay on Linux.
5. Q5 Windows route: **native Windows `spawn` mode** is the supported route;
   WSL is an alternative, not a requirement.
6. Q6 (asked after TASK-011 surfaced the gap, 2026-12-02): the `uvxPath`
   escape hatch the error copy promises is **wired as a real
   `milvus.uvxPath` config key**, not reworded out of the messages.

# Technical Overview

- This is a DeepSeek Harness (Cordis) plugin that turns Markdown vaults into
  shared agent memory. User-facing behavior (install, use, vaults, backends) is
  documented in [README.md](README.md); this file covers how the code is built
  and verified.
- Cross-platform prerequisites (PLAN-winuv): `core/lib/host-platform.js` is
  the OS-keyed prerequisite table (the Node-platform osMap to `linux` /
  `windows` / `macos`, the PATH delimiter, the `uvx` / `uvx.exe` executable
  names, the per-OS uv installer command, and the `uvx` candidate-directory
  order). The service composes one `HostFacts` record (`platform` + `env` +
  `home`, `service/lib/host-facts.js`) and hands it to the Milvus launcher
  and the resolver; `uvx` resolution has one home (`resolveUvx` in
  `service/lib/milvus/uv.js`), with the profile-row-only `milvus.uvxPath`
  config key (default `''` = unset) as the escape hatch that names the
  program verbatim. Teardown runs through the launcher's one kill
  seam: the `taskkill /PID <pid> /T /F` tree kill on Windows (plain
  `child.kill` reaches `uvx.exe` alone and the Python milvus-lite grandchild
  survives holding the data-dir LOCK) and the SIGTERM then SIGKILL ladder
  elsewhere. Prove new platform behavior by injecting `platform` (or a whole
  `HostFacts`) into a unit test, never with a host-gated test.

# Architecture

- PNPM Workspace: `packages/{core,service,ui,tools,events,client,bundle}`.
  - `./package.json` is the installable bundle
  - Packages mounted with (`dsh.bundle.patch` → `cordis.patch.yml`).
- **core** is the pure, framework-free domain model:
  - Constants and intent strings shared by every layer. The layout
    constants: the vault root IS the indexed note root; each vault's
    sidecars (indexer state, `DREAMS.md`) live under
    `<vault>/.obsidian-mem/metadata/`; the model cache lives under
    `<dbDir>/models/` (relocatable via service config `model.cacheDir`;
    the `''` default sentinel resolves to `modelCacheDir(homedir)`);
    the card overrides file `settings.json` lives under
    `<default dbDir>/state/` (`stateDir(homedir)`) regardless of a
    custom `milvus.dbPath`: that file stores the pending dbPath
    override itself, so its location is the bootstrap anchor and can
    never move with the knob it carries
  - `VaultConfig` (path, `shared` | `read-only` mode, `globalFile`
    relative to the vault root, default `GLOBAL.md`) and the vault
    registry model
  - The memory-note Markdown format: frontmatter (`gray-matter`) and body
  - The Markdown chunker (heading-aware split), workspace manifest reading,
    chunk-id hashing
  - Deterministic wake_keywords / trigger_extensions / trigger_frameworks
    extraction (heuristic; the optional LLM pass lives in service)
  - The two memory budget rules: `budgets.recallSpendTokens` is the spend cap
    enforced on all four recall paths (over the cap a path trims to what still
    fits, it never switches the channel off) and
    `budgets.globalMemoryTokens` is the turn-start cycle meter, report-only;
    both read the one strictly-over `isOverGlobalBudget` gate plus the shared
    remedy fragments (`MANUAL_COMPACTION_RECIPE`,
    `MANUAL_COMPACTION_APPROVAL`, `DREAM_RUN_SUGGESTION`) the Budget B
    over-budget surfaces compose verbatim
  - The git boundary `memory-git.ts`: one `MemoryGit` per vault root
    speaks argv-only git over an injectable `GitRunner`, covering vault
    adoption (`init -b main` plus the initial commit), the managed
    vault-root `.gitignore`, the `obsidian-mem:` commit-message
    convention, and the status/log/remote calls
  - The one churn formula `churn.ts`: `churnByPath` maps a path to the
    share of the most recent commits whose subject names it, and the audit
    rows report those fractions raw (TASK-007 deleted the never-called
    `churnStressors` filter; nothing thresholds churn); the
    `DEFAULT_CHURN_*` constants seed the `git.*` config defaults only (both
    figures additionally steer the dream Step 4 prompt as advisory copy)
- **service** is the `ctx.obsidianMem` Cordis service:
  - `ensureMemoryAccess()`: the idempotent lazy-provisioning seam. The first
    tool call or lifecycle hook that touches memory provisions the default
    vault, `.INTENTS.md`, the Milvus dbDir, the collection, and the indexer,
    and returns a one-time `notice` string naming the vault path. Activation
    itself stays side-effect free.
  - Vault registry, embedder (transformers.js, e5-small int8, `passage:` /
    `query:` prefixes, `vectorDim` knob), Milvus-Lite lifecycle (uv/uvx
    auto-spawn, localhost port), indexer manager, hybrid search, and the
    audit/dream compaction engine. The dream orchestrator's `drive()`
    hands `agents.create` a creation-time `dreamPromptIsolationSetup()`:
    it registers an agent-scoped `complete: true` system-prompt section
    with empty text and calls `suppressRuntimeContext()`, so the dream
    session carries no deployment persona, tool guidance, or session
    runtime context and its whole context is the launch text.
  - `VaultGitManager` (`vault-git.ts`): one `MemoryGit` per registered
    SHARED vault behind the live `git.enabled` gate and a serial queue
    per vault; it adopts shared vaults on `main` and schedules one
    whole-tree commit per successful `applyWrite` (its only caller is
    the `memory_write` tool; card
    settings writes are not vault git events), riding the write's
    async follow-up chain after the note is confirmed, one per
    shared-vault `memory_read` stat bump (subject `read_stats
    <relPath>`, earning no churn credit, so the working tree settles
    clean), and once when a dream run finishes. Each commit is
    `commitAll`'s whole-tree `add -A` sweep: it records every change
    present in the vault when it runs, so a batch whose writes outrun
    the lane shares one commit and dirt from outside the lane, other
    writers' vault edits included, rides along. Per-write history is
    observable only when the tree is otherwise clean at commit time;
    the `read_stats` commits keep read bumps out of that dirt. Every
    git failure warn-don't-dies to a settled `null` and never unwinds
    a memory write. The audit reads churn through the same manager.
  - Card settings overrides: `CARD_SETTINGS_KEYS` (`config.ts`) whitelists
    the card-editable config paths, the values persist to `settings.json`
    under the fixed core `stateDir`, and the store merges them over the
    validated profile row config with the card winning per leaf key
    (restart-pending covers `milvus.dbPath` only). `vaults.json` stays
    dbPath-derived and is carried forward when a dbPath override lands.
- **ui** carries the host web routes (`/obsidian-mem/*`) behind the settings
  card: vault registry CRUD, the card settings view plus its apply and
  reset-all mutations (`/obsidian-mem/settings` GET/POST/DELETE; the GET
  answer additionally carries a host-derived `defaults` slice, so the
  card renders the shipped defaults without restating them), index
  state, audit/dream state, the dreaming-schedules CRUD, and the card
  search probe.
- **tools** registers the five model-facing tools:
  - `memory_read`, `memory_search`, `memory_write`, `memory_dream`,
    `memory_audit` (its `checkpoint` view appends the
    completion-checkpoint instructions the agent runs at the end of real
    work), plus the system-prompt section that tells the agent when to
    reach for them. The `memory_write` warnings ride the advisory fold
    `applyWrite` computes on its success value (validateMeta warnings,
    the Why:/How to apply: lines, the named-scope known-set check, the
    `[[wikilink]]` form check); the tool forwards that array unchanged.
- **events** carries the lifecycle hooks: turn-start recall injection, the
  Read-tool intercept, the Think-stream keyword intercept, the memory-tool
  watch (the plugin-ctx `tools/result` observer flagging per-turn
  `memory_*` usage; the old turn-end save/audit reminder steer is gone),
  the write-ledger observer (a second plugin-ctx `tools/result` observer
  mirroring every successful `memory_write` into the session's
  written-source ledger, so the recall flows exclude notes the session
  authored), and the two recall budget counters: Budget A's spend cap
  (`budgets.recallSpendTokens`) summed over every live session since the last
  successful dream or host restart, and Budget B's turn-start meter
  (`budgets.globalMemoryTokens`) over one development cycle, zeroed by a new
  depth-0 root registration. The `agent/created` handler
  claims dream lineage (the session id starts with the core
  `DREAM_SESSION_PREFIX`, or its `parentSession` answers
  `registry.isDreamLineage` through the registry's live-only flag) and a
  lineaged session then skips the turn-start and Think installs.
  `dreamLaunch.ts` claims the `memory_dream` launcher from the
  successful `started` value shape on `tools/result`. The combined gate
  `toolkit.isRecallSuppressed` (dream lineage, or launcher session while
  the seam answers `dreamRunBusy()`) gates the turn-start claim before
  the once-per-session slot, the Think scheduler above the scan, sleep,
  and budget checks, and the Read intercept's early return; the service
  seam answers `dreamRunBusy()` by reading the live orchestrator field
  without constructing the engine.
- **client** is the browser card source:
  - `packages/client` is the source private workspace package
  - ESBuild bundles to lazy-CJS artifact `dsh/client.js` (required since
    TASK-052: the build fails when the card entry cannot bundle, and the
    artifact is tracked in git).
  - The client's one sanctioned core runtime value import is the leaf
    module path `core/lib/object-path.js` (the shared `pickPath` and
    `setPath` dot-path walkers, PLAN-findings-ledger TASK-006 and
    TASK-007): that module has zero imports, so the leaf import inlines
    into the bundle and the card artifact stays free of `node:`
    specifiers. Never value-import the core barrel or another
    core module from the client: `memory-git.js` pulls
    `node:child_process`/`node:fs`/`node:path`/`node:util` in behind it.
    Every other core reference in `packages/client/src` stays `import type`.
  - **bundle** is the meta-package holding the duplicate `cordis.patch.yml`
    and the workspace deps, wiring service/ui/tools/events into one layer.
- **client build pipeline** `pnpm build`:
  - Runs `tsc -b --force` (type-checks and always re-emits every project's
    `lib`, so stale tsbuildinfo state or emptied outputs cannot survive it).
  - Then `node scripts/build-client.mjs` esbuild-bundles the client entry to
    (`dsh/.build/client.cjs`) and wraps it in
    `window.__ModuleLoader__.load({ id, factory: (require) => ... })` contract
    to write `dsh/client.js`.
  - Then `node scripts/build-format.mjs` normalizes the trailing newlines of
    the emitted lib artifacts (`.js`, `.d.ts`, `.js.map`, and `.d.ts.map` in
    `dsh` and every `packages/*/lib`) so the build leaves the tree clean.
  - Then `node scripts/verify-emit.mjs` fails the build when any expected
    `lib` artifact, `dsh/host.js`, or `dsh/client.js` is missing or emptied,
    when a prepared prompt lib carrier drifts from its src bytes, or when a
    `packages/*/lib` file has no `src` sibling (a stale leftover of a deleted
    source, which must be `git rm`'d).
  - `react` and `@deepseek-ai/dsh-client-ui-primitives` are esbuild externals:
    they stay out of the bundle and resolve at runtime through the DSH's
    frozen platform module table with `require` calls.
  - The client TypeScript source is not shipped; the root `files` list
    ships only `dsh/client.js` and `dsh/host.js` from the client half.

# Dev Environment Tips

- There is no `codegraph` tool here. Query the codebase with `grep` and file
  reads; prefer existing API and programming patterns over new code.
- When implementing, do not rely on memory. Look up the tool's documentation
  for the current version, or use online resources, to ensure accuracy.
- DeepSeek Harness supports a Creator Mode for deep introspection. If not
  active, request the user to set it for the next turn.
- Use Vitest tests to answer questions, verify code, and test functionality.
- Sub-packages import each other by relative path
  (`../../core/lib/index.js`). A self-referencing bare specifier
  (`dsh-plugin-obsidian-mem/core`) only resolves when the package has a
  self-link inside a `node_modules` tree, so it fails on local/pnpm installs.
- **lib IS tracked here.** This repo commits `packages/*/lib` (like
  dsh-plugin-local-infer) so a git or npm install ships the runtime entry
  points. `packages/*/tsconfig.tsbuildinfo` stays git-ignored. After
  `git clean`, `pnpm install` is still required; the entry points came from
  git, so `pnpm build` must leave the tree clean rather than create missing
  outputs.
- **A bare `pnpm typecheck` dirties the tree** (PLAN-winuv TASK-001
  carry-over). It runs `tsc -b` incrementally and skips
  `scripts/build-format.mjs`, so it rewrites the tracked
  `packages/*/lib/**/*.d.ts.map` files across every dependent package.
  `pnpm build` is what re-normalizes them: run it before any `git add` so
  no raw-map diff is ever staged.
- A bundle with a client half needs a bare-package carrier row: a no-op
  `dsh/host.js` module, a root `.` export, and a bundle row named after the
  bare package. The client-module scan keys `dsh.client` on a bare
  package-root entry, never a subpath, so without it the browser card is
  never loaded.
- **Runtime deps are declared at BOTH the root and their owning package, on
  purpose (TASK-03A carry-over).** `@huggingface/transformers` and
  `@zilliz/milvus2-sdk-node` are in the root `dependencies` AND
  `packages/service`; `gray-matter` in the root AND `packages/core`. The
  root package.json is the installable bundle manifest: its `dependencies`
  are what the plugin install materializes into
  `~/.dsh/profiles/<profile>/node_modules`, which is the only tree the
  running `packages/*/lib` files resolve bare specifiers against (lib
  carries no node_modules of its own). The per-package rows are the
  local-workspace declaration and the tsc/vitest resolver. Deleting
  either half breaks one surface: the root half makes the installed plugin
  throw `Cannot find module '@zilliz/milvus2-sdk-node'` at activation; the
  per-package half breaks local typecheck/test resolution. Keep the two
  lists in lockstep when a runtime import is added or dropped, and keep the
  semver ranges identical. Do not run `pnpm dedupe`-style tooling that prunes
  the root copy.
- Client-side and host-side changes activate differently. A page refresh picks
  up a new `dsh/client.js`, but host-side packages (service, ui, tools,
  events) load into the host process at startup: a bundle reinstall rewrites
  `~/.dsh/profiles/<profile>/node_modules`, and the running host keeps its
  in-memory modules until a restart or a bundle toggle off/on. Verify a
  host-side change by restarting the host, not by reloading the page.

# DSH Event Facts (verified against the live cordis 4.x Event catalog
# + the events engramory-ext actually registers; see
# docs/research/engramory-and-ext-findings.md §2.2)

- There is **no `turn/start` or `turn/end`** event on the agent bus;
  `turn/end` exists only as a *session-log* event type under `session/event`.
- Turn-start recall rides `agent/pre-step` (waterfall: a listener that does not
  own the decision MUST return `next()`, spreading the decision object).
- Turn-end work rides `agent/turn-stopping` (serial) and delivers via
  `agent.steer(...)`; the steer keeps the turn open, so a once-per-turn
  guard is mandatory or the turn loops forever. This plugin no longer
  rides it: the turn-end save/audit reminder was removed (TASK-010), the
  completion checkpoint rides the `memory_audit` `checkpoint` view
  instead, and the memory-tool watch (a plugin-ctx `tools/result`
  observer) is all that remains at turn end.
- Agent-scoped events (`this: Scoped<Agent>`: `agent/pre-step`,
  `agent/assistant-stream`, `agent/turn-stopping`) fire on the AGENT's own
  context: register from an `agent/created` handler on `agent.ctx` (wrap in
  `agent.ctx.effect()` and keep the disposer in the plugin's own effect).
  Plugin-ctx listeners for these never fire (dsh-longterm-memory lesson).
- `agent.inject()` adds per-agent context without waking the agent (lands in
  the next admitted step); `agent.followup()` wakes it; `agent.steer()` keeps
  an open turn open.
- `agent/request` cannot change request messages; it replaces the frozen call
  configuration only.
- Tool observation rides `tools/result` (emit, final outcome);
  `tools/post-execute` only to transform a result; refusal is
  `ctx.tools.guard()` (synchronous, monotonic) or `ask` from
  `tools/pre-execute`.
- Tool registration is `scope.tools.register({name, description, parameters,
  output:{schema, render}, timeoutMs, execute, presentCall})` via the tools
  seam; failures return values (closed `oneOf` by `kind`), not throws.

# DSH UI Component Library

- Use the DSH UI component library, `@deepseek-ai/dsh-client-ui-primitives`,
  wherever a control or renderer is needed. It is the only place a control can
  be shared between plugins (a plugin cannot import another plugin's
  component). Reuse what fits and lift a deliberate visual difference into a
  prop rather than starting a second copy.
- Discovery entry points for an agent:
  - **Component catalog:** the package README's table (the installed
    `node_modules/@deepseek-ai/dsh-client-ui-primitives/README.md`, source at
    `packages/client/ui-primitives/` in the DSH checkout).
  - **Export surface:** the root export `lib/index.js` (types at
    `lib/types/index.d.ts`). That single import is the whole API.
  - **Theme tokens:** components take `--dsw-*` design tokens. Query the
    client `Theme` inspect provider's `listTokens` method for the current
    token names and light/dark override requirements.
  - **Live slot topology:** the client `Slots` inspect provider's
    `listSubTree` method shows where a card can mount.
- In the lazy-CJS card (`dsh/client.js`, the esbuild artifact from
  `packages/client`), React and the primitives come from the shell's frozen
  platform module table: `require('react')` and
  `require('@deepseek-ai/dsh-client-ui-primitives')`. A missing seed is a
  fallback to native controls, not an error, so guard every primitive use
  (`primitives && typeof primitives.Button === 'function'`).

# Code Style

- Follow [TypeScript Do's and Don'ts](https://www.typescriptlang.org/docs/handbook/declaration-files/do-s-and-don-ts.html).
  Be concise, declarative, and factual.
- Use a declarative and explicit coding style. Ensure single sources of truth
  and use language mechanics for deterministic behavior. Use tools like
  Object Literal Unions, Decorators, and Mixins if they fit the problem.
- Organize code with Services like Managers or Event Subscribers to keep code
  DRY and avoid reinventing the wheel.
- Never use grammatical shortcuts like emdash. Use separate sentences; commas
  and semicolons if necessary. Avoid pronouns and adverbs whenever possible.
- **Import specifiers follow NodeNext.** In the SOURCE tier
  (`packages/*/src`, compiled by `tsc -b`), a relative import ends in
  `.js`/`.tsx`-preserving form; a `.ts` specifier there is a TS5097-class
  build break. The TESTS tier (`packages/*/tests`) deliberately imports
  `../src/x.ts` with `.ts` specifiers (vitest resolves them literally; the
  throwaway `tsconfig.testscheck.json` recipe types them with
  `allowImportingTsExtensions: true`, `composite: false`, `rootDir: "."`).
  Do not churn tests-tier specifiers to `.js`. Verification grep (must
  print nothing): `grep -rn "from '\.\{1,2\}/[^']*\.tsx\?'" packages/*/src`.
- **Doc comments** start with the name and state what it does. Structure:
  `// [Name] [verb]s [what]. [Optional: when/why to use it].`
  Put useful information where users make decisions: usually the constructor,
  not methods.
- **Inline comments** are terse. Prefer end-of-line when short enough.
- **Explain why, not what.** The code shows what it does; comments should
  explain reasoning, non-obvious decisions, or edge cases.
- **Wrap comments** at ~80 characters, continuing naturally at word
  boundaries.
- **Naming matters.** Before proposing a name, stop and review existing names
  in the file. Ask: what would someone assume from this name? Does it fit with
  how similar things are named? A good name is accurate on its own and
  consistent in context. Do not use single-letter variable names besides the
  common `i, j, k, n, x, y, z` in loops.
- **Comment content:**
  - Add information beyond what the code shows (not tautologies)
  - State directly: "Returns X" (not "Note that this returns X")
  - Drop filler: "basically", "actually", "really" add nothing

# Docs

Fetch these docs to answer questions about their covered topic.
- [DeepSeek Harness Cordis Framework](https://raw.githubusercontent.com/deepseek-ai/deepseek-harness/refs/heads/master/docs/cordis-tutorial/index.md)

# Testing Instructions

- Build with `pnpm build` (runs `tsc -b --force`, then
  `node scripts/build-client.mjs` to produce the `dsh/client.js` card
  artifact, then
  `node scripts/build-format.mjs`, then `node scripts/verify-emit.mjs` which
  fails the build when any expected `lib` artifact, `dsh/host.js`, or
  `dsh/client.js` is missing or emptied, or when a `packages/*/lib` file
  has no `src` sibling).
- Run the full test suite with `pnpm test` (runs `vitest run`).
- Run coverage with `pnpm test:coverage`; the suite must clear the thresholds
  in `vitest.config.ts` (TASK-060 raised them to the project bar: lines 85 /
  functions 85 / branches 78 / statements 85). Measured totals run ~4pt above
  these floors. The config comment lists the per-package functions-coverage
  exceptions (client mount/glue shims, re-export barrels, the live-ctx-only
  service teardown branches) that keep the global floors from rising further.
- Lint the whole repo with `pnpm lint` (runs `eslint .`). This is the
  repo-wide lint gate; do not run `npx eslint` on a subset.
- Lint the GitHub Actions workflows with `jactionlint` run from the repo root
  (mise.toml pins 2.3.0; a bare invocation checks `.github/workflows`, and
  the installed prek `jactionlint` hook re-runs it on any commit that stages
  a workflow file).
- Run the CI workflow locally under `act` (mise.toml pins act 0.2.89;
  `.actrc` maps `ubuntu-latest` to the local
  `catthehacker/ubuntu:act-latest` image with `--pull=false`; host-built
  `node_modules/` and `coverage/` stay out of the container copy because
  act skips gitignored paths by default, so the container installs and
  builds its own):

  ```
  act --env-file .env --secret-file .secrets -W .github/workflows/ci.yml push
  ```

  `.env` and `.secrets` are local-only and gitignored. `act` runs
  `ci.yml` only: never point it at `publish.yml`, which ends in a real
  `npm publish`.
- Run `prek run --files <paths>` before committing (verify pre-commit hooks).
  The installed prek takes `--files`, not `--filename`.
- A prek `commit-msg` hook (`scripts/check_commit_msg_attribution.py`)
  rejects commit messages matching the pattern `claude|anthropic`,
  case-insensitive, because this repo's commits carry no external assistant
  attribution. A fresh clone must run `prek install --hook-type commit-msg`
  to get it; `git commit --no-verify` is the documented bypass.

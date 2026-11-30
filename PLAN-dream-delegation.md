# PLAN-dream-delegation

Objective: give the dreaming agent launched by
`packages/service/src/dream.ts` access to the `subagent` and `send_message`
tools so it can carry out `DEFAULT_DREAM_PROMPT` Step 2 Cognitive Abstraction
("Launch a subagent and ask it to reason about the scenario") and steer its
children, instead of only ever seeing the host-plane tool set.

## Verified findings (installed dsh 0.2.1-alpha.3, profile `web`)

- A dream session's `request/header` tool list proves the defect: the dream
  agent sees exactly 8 tools (`memory_audit`, `memory_dream`, `memory_read`,
  `memory_search`, `memory_write`, `read_page`, `working_directory`,
  `x_search`). No `subagent`, no `send_message`
  (`~/.dsh/sessions/--home-derek-.dsh-obsidian-mem-db--/dream-c5c533ab-*/`).
- Cause: the `dsh-web-app` bundle patch disables the `dsh-base` root rows
  `tool-subagent-control`, `tool-subagent-list-agents`, `tool-subagent`,
  `tool-subagent-fork`, `tool-bash`, `tool-fs`, `tool-todo`, and others
  ("the Web surface disables them here and lets each session mount a preset
  instead"). The `subagents` service and its `spawn`/`fork` providers STAY
  host-plane, so only the model-facing tool registrations are missing.
- The `agentPreset: "standard"` header on GUI session records proves the
  host mechanism: GUI sessions bind a preset whose `delegation` group mounts
  `@deepseek-ai/dsh-tool-subagent-control` (registers `send_message` and
  `interrupt_agent`), `@deepseek-ai/dsh-tool-subagent`
  (`provider: spawn`, `toolName: subagent`), and siblings.
- The binding seam is `AgentPresetRegistry` (`ctx.get('agentPresets')`, a
  host-plane row `agent-preset-registry`): `register(definition)` is the
  declaring-plugin seam (`PresetDefinition = { id, name?, description?,
  order?, plugins: rows[] }`, returns an async disposer), and
  `mount(agentCtx, id)` binds an unpublished Agent to the preset revision
  from inside the `agents.create` `setup` callback (the exact pattern
  `dsh-api-session-controller.composeAgent` uses).
- Children spawned by the dream agent inherit the parent's preset revision
  (`dsh-subagent` falls back to `composedPreset(parent.ctx)`), so a Step 2
  reasoning child gets the same delegation face and zero file/shell tools,
  matching the prompt's "must not result in any real change to the file
  system".
- Prompt isolation is compatible: `complete: true` affects prompt text only;
  preset-registered tool schemas still reach the model in the request tools
  list. `suppressRuntimeContext()` drops the preset tools' optional runtime
  contexts (for example `tool:subagent:depth`).
- `DEFAULT_DREAM_PROMPT` needs no change: it already mandates launching a
  subagent (Step 2 item 3), and the seeded `dream-prompt.md` is seed-once so
  live installs keep their bytes either way.

## Design

1. A new reflection mirror `DreamAgentPresetsGateway` in
   `packages/service/src/dream-gateways.ts` (never a typed host import) for
   the `agentPresets` service seam: `register(definition)` and
   `mount(agentCtx, id)`.
2. `dream.ts` owns the preset identity and definition
   (`DREAM_AGENT_PRESET_ID`, `dreamAgentPresetDefinition()`) declaring
   exactly three delegation rows: `@deepseek-ai/dsh-tool-subagent-control`,
   `@deepseek-ai/dsh-tool-subagent-control/list-agents`, and
   `@deepseek-ai/dsh-tool-subagent` (`provider: spawn`,
   `toolName: 'subagent'`).
3. `DreamOrchestrator` registers the preset once, lazily, best-effort
   (memoized), and when registered, the `setup` it hands `agents.create`
   composes: isolation section first, then `await presets.mount(agentCtx,
   DREAM_AGENT_PRESET_ID)`; a mount failure logs and lets the run launch
   preset-free (today's behavior).
4. `service.ts` wires `agentPresetsGateway: () => this.ctx.get('agentPresets')`
   as a reflection cast, beside the existing `agents`/`agentDefaultModel`
   casts.

`blockedReason()` stays independent of the preset: delegation is an upgrade,
never a launch precondition.

## Verification guidelines

- Gates per AGENTS.md: `pnpm build`, `pnpm test`, `pnpm lint`,
  `prek run --files <paths>` before each commit. `packages/*/lib` is tracked;
  the build must leave the tree clean.
- NodeNext grep: `grep -rn "from '\.\{1,2\}/[^']*\.tsx\?'" packages/*/src`
  prints nothing.
- Host boundary grep (must print nothing): no `@deepseek-ai/dsh-agent-preset`
  or `@deepseek-ai/dsh-tool-subagent` import appears in `packages/*/src`;
  the preset rows are strings the HOST loader resolves.
- Host-side change: after shipping, restart DSH, run `memory_dream`
  `operation: "run"`, then read the newest `dream-*` transcript's first
  `request/header` with `zstd -dc` and expect `subagent` and `send_message`
  in `header.tools`.

## Open questions

See the Questionnaire section below for the recorded answers.

- Q1: Preset shape: register a dedicated minimal `obsidian-mem-dream`
  preset (appears in the GUI preset roster, mountable by anyone) versus
  mounting the deployment default preset for the dream agent (brings bash,
  fs, todo, workflow, and more, against the "work only through the memory
  tools" rule).
- Q2: Delegation tool face: the `tool-subagent-control` row registers
  `send_message` AND `interrupt_agent` together (one package, no way to
  take one without the other). Also mount `tool-subagent-list-agents`
  (`list_agents`) so the dream agent can enumerate children, or keep the
  face minimal?
- Q3: Degradation: when the `agentPresets` seam is absent (older host) or
  register/mount fails, launch the dream agent preset-free as today and log
  (recommended), or fail the run?

## Questionnaire (answers)

- Q1 (preset shape): Dedicated minimal preset. The plugin registers
  `obsidian-mem-dream` (display name "Obsidian Mem: dreaming") containing
  only the delegation rows and mounts it at dream launch. Its appearance in
  the GUI preset roster is accepted.
- Q2 (tool face): Add `list_agents`. The preset declares three rows:
  `tool-subagent-control` (registers `send_message` + `interrupt_agent`),
  `tool-subagent-control/list-agents` (registers `list_agents`), and
  `tool-subagent` (`provider: 'spawn'`, `toolName: 'subagent'`, no
  `modelSelectionSettings`).
- Q3 (degradation): Degrade and log. Absent seam, failed registration, or
  failed mount launches the dream agent preset-free as today with one
  logged reason; delegation is an upgrade, never a launch precondition.

## Micro-tasks

### Phase 1: Host-boundary contracts

 - [x] [TASK-001-presets-gateway-mirror](docs/PLAN-dream-delegation-TASK-001-presets-gateway-mirror.md)
 - [x] [TASK-002-preset-identity-and-definition](docs/PLAN-dream-delegation-TASK-002-preset-identity-and-definition.md)

### Phase 2: Launch composition

 - [x] [TASK-003-orchestrator-preset-registration](docs/PLAN-dream-delegation-TASK-003-orchestrator-preset-registration.md)
 - [x] [TASK-004-setup-mount-and-service-wiring](docs/PLAN-dream-delegation-TASK-004-setup-mount-and-service-wiring.md)

### Phase 3: Tests and refactor

 - [x] [TASK-005-delegation-launch-specs](docs/PLAN-dream-delegation-TASK-005-delegation-launch-specs.md)
 - [x] [TASK-006-refactor-delegation-launch](docs/PLAN-dream-delegation-TASK-006-refactor-delegation-launch.md)

### Phase 4: Verification

 - [ ] [TASK-007-gate-sweep](docs/PLAN-dream-delegation-TASK-007-gate-sweep.md)

## Task dependencies

- TASK-002 depends on TASK-001 (the definition types against the mirror).
- TASK-003 depends on TASK-002 (registers the definition it names).
- TASK-004 depends on TASK-003 (composes the mount on the registration
  state) and lands the `service.ts` seam wiring.
- TASK-005 depends on TASK-004 (specs drive the composed launch path).
- TASK-006 depends on TASK-004 (reviews the code commits of Phases 1-2).
- TASK-007 depends on all previous tasks.

# TASK-002: Preset identity and definition in dream.ts

In `packages/service/src/dream.ts`, beside the existing `dreamPromptIsolationSetup`:

- `DREAM_AGENT_PRESET_ID` (string constant, the exact id chosen in the plan
  Questionnaire Q1 answer: `obsidian-mem-dream`).
- `dreamAgentPresetDefinition(): DreamAgentPresetDefinition` returning the
  declaration (single home for the row strings; the packages are resolved by
  the HOST plugin loader from the profile tree, this file never imports
  them). Rows per Questionnaire Q2 answer (three):
  - `{ id: 'tool-subagent-control', name: '@deepseek-ai/dsh-tool-subagent-control' }`
    (registers `send_message` and `interrupt_agent`);
  - `{ id: 'tool-subagent-list-agents', name: '@deepseek-ai/dsh-tool-subagent-control/list-agents' }`
    (registers `list_agents`);
  - `{ id: 'tool-subagent', name: '@deepseek-ai/dsh-tool-subagent',
    config: { provider: 'spawn', toolName: 'subagent' } }`
    (NO `modelSelectionSettings`: it would require the host
    `subagentModelSelection` service and is not wanted for dream runs).
  The definition carries a display `name` and `description` (it appears in
  the GUI preset roster) and a high `order` so it sorts after the shipped
  presets.
- Widen `DreamDeps` with `agentPresetsGateway?: () => DreamAgentPresetsGateway | undefined`
  and import the mirror from `./dream-gateways.js`. Do not consume it yet
  (TASK-003 does); a missing dep must keep every current call site compiling.

Doc comments: state WHY (Web profile disables the root delegation rows;
presets are the host's per-agent tool composition seam; children inherit the
mounted revision, which keeps Step 2 reasoning children read-only).

## Definition of Done

- Both symbols exported from `dream.ts`; `DreamDeps` gains the optional seam.
- `pnpm build` exits 0, tree clean; `pnpm lint` exits 0; the host-boundary
  grep prints nothing.
- Existing `pnpm test packages/service` stays green (no behavior change yet).
- Commit (`feat(service): ... (PLAN-dream-delegation TASK-002)`), check the
  box.

Depends on: TASK-001.

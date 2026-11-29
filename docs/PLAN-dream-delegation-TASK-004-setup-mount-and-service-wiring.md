# TASK-004: Setup mount and service wiring

Two touchpoints complete the launch composition:

1. `packages/service/src/dream.ts`, `drive()`:
   - `await this.ensureDelegationPreset()` before `gateway.create(...)`
     (register must precede `mount`, which resolves the registered id).
   - Replace `setup: dreamPromptIsolationSetup()` with a composed callback:
     first run the existing isolation setup verbatim (complete section then
     `suppressRuntimeContext`), then, only when the preset state is `ready`,
     `await presets.mount(agentCtx, DREAM_AGENT_PRESET_ID)`. Wrap the mount
     in try/catch: a mount failure `deps.log`s the reason and the agent
     launches preset-free (a setup throw would fail the launch; it must
     never). Keep the ordering comment current: mount happens in the same
     creation-time scope as the isolation section, before first assembly.
   - Keep `dreamPromptIsolationSetup()` exported unchanged for its existing
     tests; the composition lives in a small private method or a local
     `dreamLaunchSetup(...)` factory, whichever keeps `drive()` readable.
2. `packages/service/src/service.ts`, `dreamEngine()`: add
   `agentPresetsGateway: () => this.ctx.get('agentPresets') as DreamAgentPresetsGateway | undefined`
   beside the existing `agentsGateway` / `defaultAgentOptions` reflection
   casts, with a comment naming why it is optional (hosts without the
   `agent-preset-registry` row answer undefined and keep the old launch).

## Definition of Done

- A run with no `agentPresetsGateway` dep, or with the gateway answering
  undefined, launches exactly as before (isolation-only setup, no mount).
- `pnpm build` exits 0, tree clean; `pnpm lint` exits 0; NodeNext grep
  prints nothing.
- Existing `pnpm test packages/service` green.
- Commit (`feat(service): ... (PLAN-dream-delegation TASK-004)`), check the
  box.

Depends on: TASK-003.

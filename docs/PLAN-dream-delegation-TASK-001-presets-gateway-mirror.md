# TASK-001: DreamAgentPresetsGateway mirror

Add to `packages/service/src/dream-gateways.ts` the local structural mirror
of the host `agentPresets` service (`AgentPresetRegistry`), reached only
through `ctx.get('agentPresets')` reflection (never a typed import, PLAN
TASK-031 canon; precedent: the existing `DreamAgentsGateway` /
`DreamDefaultModelGateway` mirrors in the same file).

Shape (verified against installed `@deepseek-ai/dsh-agent-preset-registry`
0.2.1-alpha.3):

- `register(definition: DreamAgentPresetDefinition): Promise<() => unknown>`
  : registers and eagerly activates a preset declaration, answers an async
  unregister disposer.
- `mount(agentCtx: DreamAgentPromptScope, id: string): Promise<unknown>`:
  binds an unpublished Agent's setup-time context to the preset revision.
- A local `DreamAgentPresetDefinition` mirror:
  `{ id: string, name?: string, description?: string, order?: number,
  plugins: readonly { id?: string, name: string, config?: Record<string, unknown> }[] }`.

Doc comments follow the house style (name first, what it does, when used;
record the host-side evidence: register is the declaring-plugin seam, mount
runs inside the `agents.create` `setup` callback per
`dsh-api-session-controller.composeAgent`).

## Definition of Done

- The two exported types exist in `dream-gateways.ts`; no imports from any
  `@deepseek-ai/*` package appear anywhere in `packages/*/src`.
- `pnpm build` exits 0 and leaves the tree clean (`packages/*/lib` tracked).
- `pnpm lint` exits 0.
- `prek run --files packages/service/src/dream-gateways.ts
  packages/service/lib/dream-gateways.d.ts` (and any re-emitted files) green.
- Commit the task (message style: `feat(service): ... (PLAN-dream-delegation
  TASK-001)`), then check the box in `PLAN-dream-delegation.md`.

Depends on: none.

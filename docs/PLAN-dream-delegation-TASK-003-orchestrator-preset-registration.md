# TASK-003: Orchestrator preset registration seam

In `packages/service/src/dream.ts`, `DreamOrchestrator` gains the lazy,
best-effort registration of the delegation preset:

- A private state (`'unset' | 'ready' | 'unavailable'`) plus
  `private async ensureDelegationPreset(): Promise<boolean>`:
  1. `unset`: read `this.deps.agentPresetsGateway?.()`; undefined answers
     false and parks the state at `unavailable`.
  2. Present: `await gateway.register(dreamAgentPresetDefinition())`, hold
     the returned disposer on the instance, park at `ready`, answer true.
  3. A rejecting or throwing register answers false, parks at
     `unavailable`, and `this.deps.log`s a one-line reason through
     `describeError`.
- Memoized: register runs at most once per orchestrator instance; every
  later call answers the parked value without touching the gateway.
- The preset is an upgrade, never a precondition: `startRun` /
  `blockedReason` keep their current refusals only for the existing reasons
  (no agents gateway, no provider/model route). A preset failure must never
  throw out of the launch path.

Wiring the mount into the `agents.create` `setup` callback is TASK-004; this
task stops at the seam and its state machine (keep the diff reviewable).

## Definition of Done

- `ensureDelegationPreset` is private, memoized, never throws.
- `pnpm build` exits 0, tree clean; `pnpm lint` exits 0.
- Existing `pnpm test packages/service` green (specs land in TASK-005).
- Commit (`feat(service): ... (PLAN-dream-delegation TASK-003)`), check the
  box.

Depends on: TASK-002.

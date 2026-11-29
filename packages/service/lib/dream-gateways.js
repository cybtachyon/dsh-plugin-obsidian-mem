/**
 * DreamGateways is the dream boundary file: the local structural mirrors of
 * the external host objects the dreaming engine reaches only through
 * reflection (`ctx.get('agents')`, `ctx.get('agentDefaultModel')`,
 * `ctx.get('agentPresets')`) and through the live agent objects those
 * services hand back. The owners are host cordis/dsh services, never typed
 * and never imported (PLAN TASK-031 canon), so these mirrors live in this
 * dedicated file beside the cast sites' contract, per the A2 host-boundary
 * pattern (PLAN-explicit-interfaces TASK-004; precedent:
 * packages/tools/src/host.ts).
 * The reflection casts ride single-type assertions in service.ts: the host
 * objects answer these shapes structurally at runtime.
 * @module dsh-plugin-obsidian-mem/service/dream-gateways
 */
export {};
//# sourceMappingURL=dream-gateways.js.map

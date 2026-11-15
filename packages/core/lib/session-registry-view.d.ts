/**
 * SessionRegistryView: the contract slice the service holds of the
 * events-owned per-session memory registry (PLAN-explicit-interfaces
 * TASK-003). Home adjudication (TASK-001 inventory): the only production
 * implementation is events' `SessionRegistry`, and the service consumes
 * the contract, so with the package direction events → service neither
 * package can host the other's import; core is the closest compliant
 * common ancestor. Pure data signatures, core-safe.
 * @module dsh-plugin-obsidian-mem/core/session-registry-view
 */
/**
 * SessionRegistryView is the minimal slice the service needs of the
 * per-session memory registry (TASK-040 seam). The events package owns and
 * constructs the registry instance; the service only holds the wired
 * reference, so the package dependency stays events → service, never back.
 * TASK-045 reads recall usage through it inside globalMemoryIndex; a
 * successful dream zeroes it through resetRecallUsage (TASK-002), so the
 * summed number means "tokens injected since the last successful dream or
 * host restart".
 */
export interface SessionRegistryView {
    /** Sums the recall tokens injected across every session the registry knows. */
    totalRecallTokensUsed(): number;
    /** Zeroes every live session's recall counter; wired to the dream ok path. */
    resetRecallUsage(): void;
    /**
     * Rebases the per-turn Think cap to a newly applied
     * budgets.thinkShotsPerTurn (TASK-004 live apply). Required: the live
     * SessionRegistry is the only production implementation and declares the
     * method, so the version-skew optional chaining is retired.
     */
    setThinkShotsPerTurn(shots: number): void;
}
//# sourceMappingURL=session-registry-view.d.ts.map

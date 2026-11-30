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
 * The service reads both budget meters through it (PLAN-budget-split
 * TASK-004): totalRecallTokensUsed is Budget A's spend, and
 * turnStartTokensUsedTotal is Budget B's, each on its own window. The
 * Budget B cycle reset is deliberately not on this slice: it is a method
 * the events package owns and calls directly when a new root session
 * registers (TASK-006), and the service never triggers it.
 */
export interface SessionRegistryView {
    /**
     * Sums the recall tokens injected across every session the registry
     * knows: Budget A's spend over all four recall paths, measured on the
     * window of the live counters since the last successful dream or host
     * restart zeroed them (TASK-045; knob budgets.recallSpendTokens).
     */
    totalRecallTokensUsed(): number;
    /**
     * Zeroes every live session's recall counter: the Budget A window
     * reset, wired to the dream ok path. It leaves the Budget B turn-start
     * counters untouched.
     */
    resetRecallUsage(): void;
    /**
     * Sums the live per-session turn-start-channel counters over the
     * current development cycle, a depth-0 root plus its subagents:
     * Budget B's meter (knob budgets.globalMemoryTokens, report-only).
     * The window rolls over when events registers a new root session; no
     * reset path crosses this view.
     */
    turnStartTokensUsedTotal(): number;
    /**
     * Rebases the per-turn Think cap to a newly applied
     * budgets.thinkShotsPerTurn (TASK-004 live apply). Required: the live
     * SessionRegistry is the only production implementation and declares the
     * method, so the version-skew optional chaining is retired.
     */
    setThinkShotsPerTurn(shots: number): void;
}
//# sourceMappingURL=session-registry-view.d.ts.map

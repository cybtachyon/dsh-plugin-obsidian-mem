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
export {};
//# sourceMappingURL=session-registry-view.js.map

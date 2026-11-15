/**
 * HostShapes is the client package's boundary file: the local structural
 * mirrors of the shell-provided modules and host services the browser card
 * consumes (PLAN-explicit-interfaces TASK-004, the A2 host-boundary
 * pattern; precedent: packages/tools/src/host.ts). React and
 * @deepseek-ai/dsh-client-ui-primitives are runtime externals resolved
 * from the shell's frozen platform module table (their full types are not
 * compile dependencies), and the `slots` service is dsh-specific, absent
 * from the cordis Context type, so the card names only the members it
 * calls.
 * @module dsh-plugin-obsidian-mem/client/host
 */
export {};
//# sourceMappingURL=host.js.map

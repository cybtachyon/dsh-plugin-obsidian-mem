/**
 * HostContract is the ui package's boundary file: the local structural
 * mirrors of the external objects the `/obsidian-mem/*` route module
 * handles and reads (PLAN-explicit-interfaces TASK-004, the A2
 * host-boundary pattern; precedent: packages/tools/src/host.ts). The
 * request/response objects arrive from the host web server as node
 * `http.IncomingMessage`/`http.ServerResponse`; the `connection`,
 * `schedule`, and `webServer` services are host cordis objects reached
 * structurally or by reflection (`Reflect.get`, `ctx.get('schedule')`),
 * never imported (the "local structural mirror, never import dsh
 * packages" canon). The named-logger slice the routes log failures
 * through mirrors `ctx.logger('obsidian-mem')`.
 * @module dsh-plugin-obsidian-mem/ui/host
 */
export {};
//# sourceMappingURL=host.js.map

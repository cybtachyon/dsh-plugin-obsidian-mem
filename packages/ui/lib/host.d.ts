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
import type { Context } from '@deepseek-ai/cordis';
import type { RouteService } from '../../service/lib/index.js';
/** IncomingLike is the request slice the handlers read; the web server hands a node IncomingMessage. */
export interface IncomingLike extends AsyncIterable<Buffer> {
    method: string;
    url: string;
    headers: Readonly<Record<string, string | undefined>>;
    /** Abandon the body stream past the ceiling (the open-in-app drain rule). */
    destroy(): void;
}
/** OutgoingLike is the response slice the handlers write (the node ServerResponse's used members). */
export interface OutgoingLike {
    writeHead(status: number, headers?: Record<string, string>): OutgoingLike;
    end(body?: string): void;
}
/** ConnectionGateway is the composition's `connection` service, read structurally. */
export interface ConnectionGateway {
    /** Answer the status that rejects this request, or undefined when it is trusted. */
    requestRejection(req: IncomingLike): number | undefined;
}
/** WebServerService is the host route table; dsh-specific, so the Context type is narrowed locally. */
export interface WebServerService {
    register(route: WebServerRoute): () => void;
}
/** WebServerRoute is one exact-match registration; it owns every method of its path. */
export interface WebServerRoute {
    readonly kind: 'exact';
    readonly path: string;
    readonly name: string;
    handler(req: IncomingLike, res: OutgoingLike): void | Promise<void>;
}
/** RouteLogger is the named-logger slice the routes log failures through. */
export interface RouteLogger {
    warn(message: string): void;
    info(message: string): void;
}
/** ScheduleCatalogRow is the catalog-entry slice the routes read (structurally typed; the schedule package stays a reflection-only peer). */
export interface ScheduleCatalogRow {
    id: string;
    title: string;
    prompt: string;
    kind: string;
    scheduledAt: string;
    sessionId: string;
    status?: 'active' | 'inactive';
}
/** ScheduleCreateBody is the `create` request as @deepseek-ai/dsh-schedule declares it (title required, exactly one timing). */
export type ScheduleCreateBody = {
    prompt: string;
    title: string;
} & ({
    every_seconds: number;
    cron?: never;
} | {
    cron: {
        expression: string;
        time_zone: string;
    };
    every_seconds?: never;
});
/** ScheduleGateway is the trio the `schedule_create` tool calls, read through `ctx.get('schedule')`. */
export interface ScheduleGateway {
    create(sessionId: string, request: ScheduleCreateBody): Promise<unknown>;
    catalog(): Promise<ScheduleCatalogRow[]>;
    delete(request: {
        sessionId: string;
        id: string;
    }): Promise<{
        deleted: boolean;
    }>;
}
/** Scoped context narrowed to the two services {@link apply} waits for. */
export type ObsidianMemRouteScope = Context & {
    webServer: WebServerService;
    obsidianMem: RouteService;
};
//# sourceMappingURL=host.d.ts.map

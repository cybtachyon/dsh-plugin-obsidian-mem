/**
 * The host web routes for the Obsidian Mem settings card: the JSON API under
 * `/obsidian-mem/*` the browser card (TASK-051) calls to manage the vault
 * registry, read index/audit/dream state, edit dreaming triggers, edit the
 * Configuration pane's whitelisted settings, and probe search. Response
 * discipline has one home: every handler first asks the composition's
 * `connection` service for a rejection when one is reachable, then
 * dispatches on the request method against the path's declared method
 * map (405 with the declared methods as `allow`), then reads a non-GET body
 * as application/json under a 64 KiB ceiling (415 / 413 / 400), then answers
 * JSON with `cache-control: no-store`. Handlers never throw and never leak a
 * stack: failures answer `{ error: { code, message } }` with the status the
 * condition deserves (400/404/409 validation, protection, and conflicts; 503
 * structurally-unavailable backends; 500 genuinely unexpected failures).
 *
 * One route record owns every method of its path: the host webServer keys its
 * route table by (kind, path) and THROWS on a duplicate (research doc §2.12;
 * ext lost its whole route scope at boot to three registrations of one path),
 * so the registration builds exactly one record per path from the exported
 * {@link ROUTES} contract and holds the records by a scope effect so a bundle
 * switch off unregisters them before a switch on re-registers.
 *
 * The dreaming triggers (Q4 split: the card's Dreaming section manages DSH
 * schedule tasks; the plugin runs no timer of its own) go through the
 * reflection gateway `ctx.get('schedule')`, the same trio the
 * `schedule_create` tool calls — verified against the installed
 * @deepseek-ai/dsh-schedule 0.2.1-alpha.3 lib on 2026-11-12:
 * `create(sessionId, request)`, `catalog()`, `delete({ sessionId, id })`.
 * Ownership is the namespaced title: this plugin's entries carry
 * `obsidian-mem dream:<id>`, the list filters that prefix, and a delete
 * proves the tag against the live catalog per request. Honest limitation
 * (research §2.12): a foreign entry titled exactly this is visible and
 * removable here too. Without the service all three answer 503
 * `schedule_unavailable`; the row config's persisted
 * `config.dreaming.schedules` definitions echo in the catalog read for
 * read-only display (applying those as live tasks is a profile-config
 * action, not a card one).
 * @module dsh-plugin-obsidian-mem/ui
 */
import type { Context } from '@deepseek-ai/cordis';
import type { RouteService } from '../../service/lib/index.js';
import type { ObsidianMemRouteScope, RouteLogger, ScheduleCatalogRow, WebServerRoute } from './host.js';
/** The methods the route template dispatches. */
export type RouteMethod = 'GET' | 'POST' | 'DELETE';
/** RouteContract is one line of the card-facing API contract TASK-051 fetches against. */
export interface RouteContract {
    readonly method: RouteMethod;
    /** Exact-match pathname on the host web server, no trailing slash. */
    readonly path: string;
    /** What the endpoint answers, including its success payload shape. */
    readonly description: string;
}
/**
 * ROUTES are RouteContract rows over the static route table: the single
 * card contract, every `/obsidian-mem/*` endpoint with
 * its method and answer shape. The registration derives its route records
 * (paths plus method maps) from this list, and the card and its tests import
 * it, so the fetched paths and the registered paths cannot drift.
 */
export declare const ROUTES: readonly RouteContract[];
/** ROUTE_ERROR_CODES is the stable envelope-code vocabulary every error answer uses. */
export declare const ROUTE_ERROR_CODES: {
    readonly invalidJsonBody: "invalid_json_body";
    readonly unsupportedMediaType: "unsupported_media_type";
    readonly payloadTooLarge: "payload_too_large";
    readonly vaultInvalid: "vault_invalid";
    readonly vaultConflict: "vault_conflict";
    readonly vaultProtected: "vault_protected";
    readonly vaultNotFound: "vault_not_found";
    readonly settingsInvalid: "settings_invalid";
    readonly settingsBusy: "settings_busy";
    readonly auditInvalidView: "audit_invalid_view";
    readonly auditInvalidLimit: "audit_invalid_limit";
    readonly auditFailed: "audit_failed";
    readonly dreamUnavailable: "dream_unavailable";
    readonly dreamBusy: "dream_busy";
    readonly dreamFailed: "dream_failed";
    readonly scheduleUnavailable: "schedule_unavailable";
    readonly scheduleInvalid: "schedule_invalid";
    readonly scheduleNotFound: "schedule_not_found";
    readonly scheduleFailed: "schedule_failed";
    readonly searchInvalid: "search_invalid";
    readonly indexOffline: "index_offline";
    readonly searchFailed: "search_failed";
    readonly internalError: "internal_error";
};
/** ErrorEnvelope is the one error answer shape every route shares. */
export interface ErrorEnvelope {
    error: {
        code: string;
        message: string;
    };
}
/** errorEnvelope as ErrorEnvelope over a static shape: builds the `{ error: { code, message } }` answer. */
declare function errorEnvelope(code: string, message: string): ErrorEnvelope;
/**
 * RouteError is a route failure that carries its own status and stable code,
 * so a domain refusal (a protected vault, a rejected schedule rule) answers
 * as itself instead of a blanket 500.
 */
export declare class RouteError extends Error {
    readonly status: number;
    readonly code: string;
    constructor(status: number, code: string, message: string);
}
/** RouteDeps carries what a handler run needs. */
interface RouteDeps {
    readonly ctx: Context;
    readonly service: RouteService;
    readonly log: RouteLogger;
}
/**
 * BuildRoutes turns {@link ROUTES} into one {@link WebServerRoute} record
 * per path (each literal built by {@link defineRoute}): the
 * contract's methods (in contract order, which becomes the `allow` header)
 * joined through the {@link routeHandlers} map. An endpoint the handlers do
 * not cover throws at build time, which cordis reports as the ui fiber
 * failing, never as a half-mounted route table.
 */
export declare function buildRoutes(deps: RouteDeps): WebServerRoute[];
/**
 * RegisterObsidianMemRoutes mounts every route record under one scope effect
 * so a bundle switch off unregisters them before a switch on re-registers
 * (the local-infer / ext route-holding idiom).
 */
export declare function registerObsidianMemRoutes(scope: ObsidianMemRouteScope, ctx: Context): void;
export declare const name = "obsidian-mem-ui";
/** Static wait for the seam (mirrors the tools/events rows); webServer joins as a scoped inject so a headless profile never mounts the routes. */
export declare const inject: string[];
/**
 * Mount the `/obsidian-mem/*` routes. The scoped inject waits for `webServer`
 * plus the seam, so a profile without the web carrier keeps the service and
 * tools untouched; the `connection` trust fence is read by reflection inside
 * the handlers when the composition carries one.
 */
export declare function apply(ctx: Context): void;
/**
 * The shared error envelope factory plus the dreaming trigger trio's
 * catalog row shape the card mirrors; exported so the card tests pin them
 * against the routes. The status payload comes from its producing package
 * (service), not this barrel (TASK-006 repoint).
 */
export { errorEnvelope };
export type { ScheduleCatalogRow };
declare const plugin: {
    name: string;
    inject: string[];
    apply: typeof apply;
};
export default plugin;
//# sourceMappingURL=index.d.ts.map

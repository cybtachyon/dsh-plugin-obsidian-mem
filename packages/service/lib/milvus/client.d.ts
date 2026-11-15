/**
 * Client builds the long-lived @zilliz/milvus2-sdk-node connections for the
 * obsidian-mem service: the production MilvusClient factory plus the probe
 * shape the launcher uses for attach/readiness checks.
 *
 * This file is also the Milvus boundary: the local structural slices of the
 * external SDK client (MilvusProbe, SearchMilvus, IndexWriter) are declared
 * here, beside the client factory that produces the objects they mirror
 * (PLAN-explicit-interfaces TASK-004, the A2 boundary-file pattern). The SDK
 * classes never declare them; callers reach them through documented
 * `as unknown as` casts.
 *
 * The SDK resolves on server errors instead of throwing, so every response
 * must pass assertOk (milvus/ok.ts) before its payload is trusted.
 * @module dsh-plugin-obsidian-mem/service/milvus/client
 */
import { MilvusClient } from '@zilliz/milvus2-sdk-node';
import type { IndexChunkRow } from '../indexer.js';
import type { RawSearchRow, SearchRouteDispatch } from '../search.js';
/** Default gRPC request budget for plugin calls, in ms. */
export declare const MILVUS_REQUEST_TIMEOUT_MS = 60000;
/**
 * PROBE_TIMEOUT_MS bounds one launcher probe: an attach or readiness check
 * must fail fast enough that the poll loop keeps its own cadence, and
 * launcher.ts defaults probeTimeoutMs to this same number.
 */
export declare const PROBE_TIMEOUT_MS = 2000;
/**
 * CreateMilvusClient constructs a client for a host:port gRPC address
 * (Milvus-Lite binds 127.0.0.1; lite has no auth, so no token is ever
 * sent). Keepalive pings are suppressed (see KEEPALIVE_SUPPRESSION).
 * Consistency is pinned Strong at createCollection and on the
 * read calls (SDK 3.0.6 ClientConfig has no client-level
 * consistency_level field), telemetry is opted out (3.0.x enables it by
 * default), and the pool stays small: one local process is the whole
 * audience.
 */
export declare function createMilvusClient(address: string, timeoutMs?: number): MilvusClient;
/**
 * ReadyMilvusClient connects, then handshake-verifies the server: SDK
 * 3.0.6 has no waitForMilvusReady, so connectPromise + checkHealth +
 * getVersion is the verified replacement (findings §4.1, §5.2.4).
 */
export declare function readyMilvusClient(address: string, timeoutMs?: number): Promise<MilvusClient>;
/**
 * SearchMilvus is the client slice search needs (count + search); the SDK
 * MilvusClient satisfies it at runtime only, so the service casts the whole
 * client to it at the search call sites.
 */
export interface SearchMilvus {
    count(request: {
        collection_name: string;
    }): Promise<{
        data?: number;
        status?: unknown;
    }>;
    search(request: SearchRouteDispatch): Promise<{
        results?: RawSearchRow[];
        status?: unknown;
    }>;
}
/** IndexWriter is the write slice of a Milvus client the indexer needs. */
export interface IndexWriter {
    insert(request: {
        collection_name: string;
        data: IndexChunkRow[];
    }): Promise<unknown>;
    delete(request: {
        collection_name: string;
        ids: number[];
    }): Promise<unknown>;
}
/**
 * MilvusProbe is the launcher-facing slice of a client: version and health
 * only. Unit tests inject stub probes; production uses ProbeFor.
 */
export interface MilvusProbe {
    /** Answers the server version, e.g. `milvus_lite-3.2.2`. */
    getVersion(): Promise<{
        version: string;
    }>;
    /** Reports gRPC-level health; not the same as TCP accept. */
    checkHealth(): Promise<{
        isHealthy: boolean;
    }>;
    /** Resolves when the gRPC channel is established, if the client exposes one. */
    readonly connectPromise?: Promise<unknown>;
    /** Releases the connection pool. */
    close(): void | Promise<void>;
}
/** ProbeFactory opens a short-lived probe against host:port. */
export type ProbeFactory = (address: string) => MilvusProbe;
/**
 * ProbeFor as MilvusProbe over a live Milvus SDK client: opens a real
 * short-timeout probe client for launcher attach checks and readiness
 * polling; the returned literal forwards the SDK client's version, health,
 * connectPromise, and close members (no cast keyword).
 */
export declare function probeFor(address: string, timeoutMs?: number): MilvusProbe;
//# sourceMappingURL=client.d.ts.map

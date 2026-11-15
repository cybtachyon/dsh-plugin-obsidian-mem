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
import type { Context } from '@deepseek-ai/cordis';
/**
 * ReactLike is the react surface the card calls. The full react type is a
 * runtime external, not a compile dependency, so the card names only what it
 * calls: the classic transform's createElement and Fragment, plus the hooks
 * the sections use.
 */
export interface ReactLike {
    createElement(type: unknown, props: unknown, ...children: unknown[]): unknown;
    Fragment: unknown;
    useState<S>(initial: S | (() => S)): [S, (next: S | ((prev: S) => S)) => void];
    useRef<T>(initialValue: T): {
        current: T;
    };
    useEffect(effect: () => void | (() => void), deps?: readonly unknown[]): void;
}
/**
 * The primitives seed surface the card draws from. A member that is not a
 * function (or a missing seed) falls back to the native control. Names match
 * the installed package's exports (0.2.1-alpha.3 README component table).
 */
export interface PrimitivesModule {
    Button?: unknown;
    Input?: unknown;
    Tag?: unknown;
    StateDot?: unknown;
    Toast?: unknown;
    SegmentedControl?: unknown;
}
/**
 * The slots service is dsh-specific and absent from the cordis Context type,
 * so the card narrows the scoped context to the members it needs.
 */
export interface SlotsService {
    /**
     * Wait until the named slot is declared, then run the body. The host calls
     * the body as a plain function (the working plugins register this way), so
     * a generator body is never driven and its register would not run.
     */
    inject(name: string, body: () => void): void;
    /** Register a component into the named slot; returns the registration handle. */
    register(spec: SlotSpec, component: unknown): unknown;
}
/** The slot registration spec: the slot name plus the host-specific keys. */
export interface SlotSpec {
    name: string;
    key?: string;
    id?: string;
    order?: number;
}
export type SlotsScope = Context & {
    slots: SlotsService;
};
//# sourceMappingURL=host.d.ts.map

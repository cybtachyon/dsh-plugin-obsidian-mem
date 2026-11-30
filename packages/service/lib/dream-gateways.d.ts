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
import type { DreamAgentRoute } from './dream.js';
/**
 * DreamAgentPromptScope is the local structural mirror of the agent-context
 * slice the launch `setup` composes (never a typed agents import). In the
 * host contract, `section()` registers in the calling context's scope, a
 * `complete: true` section makes prompt assembly restore that exact
 * section as the SOLE prompt section, and `suppressRuntimeContext()`
 * removes the optional dynamic runtime-context contributions of that
 * scope. Every member is optional here because the seam may be absent at
 * runtime, and the setup guards each hop.
 */
export interface DreamAgentPromptScope {
    systemPrompt?: {
        section(options: {
            name: string;
            order: number;
            interpolate?: boolean;
            complete?: boolean;
            text: string;
        }): unknown;
        suppressRuntimeContext?(): unknown;
    };
}
/** The reflection-gateway slice of the host `agents` service (never typed). */
export interface DreamAgentsGateway {
    create(options: {
        sessionId: string;
        agentOptions?: DreamAgentRoute;
        /**
         * Durable session metadata forwarded unchanged to
         * `sessions.create().meta`: the validated absolute `cwd` decides the
         * persisted transcript bucket and is what makes the session
         * GUI-addressable (PLAN-dream-meta-cwd).
         */
        meta?: {
            cwd?: string;
        };
        /**
         * Creation-time composition of the agent's scoped world before
         * publication (PLAN-dream-isolation TASK-002, the 0.2.1-alpha.3
         * `CreateAgentOptions.setup` seam): everything registered through
         * the agent context exists before the first prompt assembly.
         * Forwarded unchanged; a gateway that ignores the option launches
         * exactly as before (it is additive). Async is allowed because the
         * host `AgentSetup` type is awaitable (dsh-agent index.d.ts: `create`
         * awaits setup before publication, PLAN-dream-delegation TASK-004);
         * our setup resolves to void, never an `AgentSetupCommit`.
         */
        setup?: (agentCtx: DreamAgentPromptScope) => void | Promise<unknown>;
    }): Promise<DreamAgentHandle>;
}
/**
 * The reflection-gateway slice of the host `agentDefaultModel` service
 * (never typed; TASK-002 wiring). The structural shape matches the
 * `dsh-headless` `ctx.get("agentDefaultModel").currentSelection():
 * ModelSelection` (a live selection always answers both halves; the optional
 * fields let the resolver treat a partial answer as unresolved).
 */
export interface DreamDefaultModelGateway {
    currentSelection(): DreamAgentRoute;
}
/**
 * DreamAgentPresetDefinition is the local structural mirror of the host
 * `PresetDefinition` the `agentPresets` registry accepts (installed
 * `@deepseek-ai/dsh-agent-preset-registry` 0.2.1-alpha.3,
 * lib/types/definition.d.ts): identity and display fields plus the child
 * Cordis plugin rows the HOST loader resolves. The host row widens
 * `EntryOptions` (loader `config` is `any`, plus optional `group`,
 * `disabled`, `inject` members); this mirror keeps only the members a
 * declaring plugin actually sends, so the plugin never speaks the loader's
 * full vocabulary. PLAN-dream-delegation TASK-001.
 */
export interface DreamAgentPresetDefinition {
    id: string;
    name?: string;
    description?: string;
    order?: number;
    plugins: readonly {
        id?: string;
        name: string;
        config?: Record<string, unknown>;
    }[];
}
/**
 * DreamAgentPresetsGateway is the reflection-gateway slice of the host
 * `agentPresets` service (`AgentPresetRegistry`, never typed;
 * PLAN-dream-delegation TASK-001). Host-side evidence, 0.2.1-alpha.3:
 * `register(definition)` is the declaring-plugin seam, registering and
 * eagerly activating a preset declaration and answering an async
 * unregister disposer the declaring plugin owns; `mount(ctx, id)` binds an
 * unpublished Agent to the current preset revision and runs inside the
 * `agents.create` `setup` callback, the exact pattern
 * `dsh-api-session-controller.composeAgent` uses, so its context parameter
 * rides the `DreamAgentPromptScope` mirror above. Both answers are
 * `unknown`: the dream launcher consumes settlement, not return values.
 */
export interface DreamAgentPresetsGateway {
    register(definition: DreamAgentPresetDefinition): Promise<() => unknown>;
    mount(agentCtx: DreamAgentPromptScope, id: string): Promise<unknown>;
}
/**
 * DreamLaunchUserMessage is the local structural mirror of the launch
 * payload the host `Agent.followup` takes and persists verbatim as the
 * session's durable `user/message` record: the `@deepseek-ai/dsh-agent`
 * runtime-types declares `followup(message: UserMessage)`, and the
 * `@deepseek-ai/dsh-llm` `UserMessage`/`MessageBase` carries exactly `id`
 * + `role` + `content` + a producer-declared `source`. The `source`
 * declares the plugin notice form the recall injections already send
 * (packages/events/src/host.ts `InjectedMessageSource`;
 * PLAN-dream-transcript-fix decision 2 renders the dream launch as a
 * plugin notice). Identity is mandatory, not decoration: the cold-load
 * validator throws "lacks an identified message" for a `user/message`
 * event without a non-empty `id` and `role`, and that one record fails
 * validation for the WHOLE stored session (the 13 corrupt shipped
 * dream transcripts all died on the unidentified launch prompt).
 */
export interface DreamLaunchUserMessage {
    readonly id: string;
    readonly role: 'user';
    readonly content: readonly {
        readonly type: 'text';
        readonly text: string;
    }[];
    readonly source: {
        readonly kind: 'plugin:obsidian-mem';
        readonly form: 'notice';
        readonly summary: string;
    };
}
/** The host agent handle `agents.create` resolves; a live object mirror. */
export interface DreamAgentHandle {
    agent: {
        followup(message: DreamLaunchUserMessage): unknown;
        whenIdle(): Promise<void>;
        /**
         * Structural slice of the live agent's `readonly session: Session`
         * (`@deepseek-ai/dsh-agent` runtime-types): `ownEvents()` returns this
         * session's records. Declared optional because the runtime may not
         * carry it; a missing slice logs a warning, never a silent pass
         * (dream-launch TASK-003). `ownEvents()` is `@deprecated` in the
         * installed `@deepseek-ai/dsh-session` (0.2.1-alpha.3), like every
         * synchronous session-event read there, and no non-deprecated
         * same-scope read exists; a host removal lands here as the
         * missing-slice warning (dream-launch TASK-005 adjudication).
         */
        session?: {
            ownEvents(): readonly {
                type: string;
                data?: unknown;
            }[];
        };
    };
    dispose(): Promise<void> | void;
}
//# sourceMappingURL=dream-gateways.d.ts.map

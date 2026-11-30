/**
 * `memory_dream`: the model-facing face of the service-side dreaming
 * orchestrator (TASK-035). `plan` maps the deterministic
 * {@link DreamPlan} into the closed value; `run` launches the background
 * dream agent and answers as soon as the single-flight guard is armed,
 * attaching the swallowing catch to `done` (the engine logs its own
 * failures; the tool never awaits the run inline). The three `log_*`
 * operations maintain the DREAMS.md diary (PLAN-dream-log-ops); their
 * `contents` passes through verbatim. Busy, blocked, and log-guard
 * rejections arrive as `dream_running` / `dream_blocked` /
 * `log_read_required` / `log_stale` kind values, never throws.
 * @module dsh-plugin-obsidian-mem/tools/dream
 */
import { DREAM_RUN_SUGGESTION, MANUAL_COMPACTION_APPROVAL, MANUAL_COMPACTION_RECIPE, TOOL_MEMORY_DREAM, } from '../../core/lib/index.js';
import { BUDGET_CYCLE_WINDOW, budgetCycleUsage } from '../../service/lib/audit.js';
import { DreamBlockedError, DreamBusyError, DreamLogReadRequiredError, DreamLogStaleError } from '../../service/lib/dream.js';
import { asRecord, optionalEnum, optionalString } from './host.js';
import { BudgetSectionSchema, defineMemoryTool, failedValue, makePresentCall, mapBudgetSection, NullableStringSchema, } from './toolkit.js';
/** A launched run only waits for the agents gateway; plan is pure math. */
export const DREAM_TIMEOUT_MS = 300_000;
/**
 * The description the model sees for `memory_dream`. The tool carries the
 * usage timing and the scheduling note itself: there is no system-prompt
 * injection variant for dreaming (task canon).
 */
export const DREAM_DESCRIPTION = 'Plan or perform memory compaction over the memory vaults. Operation \'plan\' (the default) is deterministic analysis with no model call: it returns a ranked candidate list (global notes when the global memory budget is over budget, never-read and unread-since-last-dream notes, near-duplicate clusters, oversized timeline notes), a numbered work plan of concrete memory_read and memory_write steps with file paths, and the global budget math. Operation \'run\' launches a dedicated dream agent that carries out such a plan through the memory tools (merges near-duplicates, retires notes with archive=true, appends to the DREAMS.md diary) and returns immediately: the run continues in the background and the next memory_audit shows its findings. Operations \'log_read\', \'log_append\', and \'log_edit\' read and maintain that DREAMS.md diary directly. Use at the end of significant work or when memory_audit reports the global memory budget over. Automated dreaming can be scheduled: ask the user whether they want a DSH schedule or timer trigger for memory_dream (managed in the Obsidian Mem settings card).';
/** Parameter schema; the default and the per-operation rules live on them. */
export const DREAM_PARAMETERS = {
    type: 'object',
    additionalProperties: false,
    properties: {
        operation: {
            type: 'string',
            enum: ['plan', 'run', 'log_edit', 'log_read', 'log_append'],
            description: '\'plan\' returns the deterministic work plan without a model call (default); \'run\' launches the background dream agent to carry out that plan. Only one run can be in flight at a time. \'log_read\' returns the dream log text and is the read step for \'log_edit\', which replaces the whole log with contents and needs a preceding log_read of the current bytes; \'log_append\' appends contents to the log.',
        },
        model: {
            type: 'string',
            description: 'For \'run\' only: model id override for the dream agent, replacing the session default model for this run. Ignored by \'plan\'.',
        },
        contents: {
            type: 'string',
            description: 'The string to write (log_edit replaces the whole dream log with it) or append (log_append adds it to the log). Applies only to those two operations; ignored by plan, run, and log_read.',
        },
    },
};
const CANDIDATE_SCHEMA = {
    type: 'object',
    additionalProperties: false,
    required: ['path', 'vault_path', 'mode', 'reasons', 'read_count', 'last_read_at', 'size_bytes'],
    properties: {
        path: { type: 'string' },
        vault_path: { type: 'string' },
        mode: { type: 'string', enum: ['shared', 'read-only'] },
        reasons: { type: 'array', items: { type: 'string' } },
        read_count: { type: 'integer' },
        last_read_at: { type: 'string' },
        size_bytes: { type: 'integer' },
    },
};
/** Closed output union keyed on kind. */
export const DREAM_OUTPUT = {
    oneOf: [
        {
            type: 'object',
            additionalProperties: false,
            required: ['kind', 'generated_at', 'last_dream_at', 'prompt', 'plan', 'candidates', 'clusters', 'stats', 'budget', 'skipped'],
            properties: {
                kind: { type: 'string', const: 'plan' },
                generated_at: { type: 'string' },
                last_dream_at: NullableStringSchema,
                prompt: { type: 'string' },
                plan: { type: 'string' },
                candidates: { type: 'array', items: CANDIDATE_SCHEMA },
                clusters: { type: 'array', items: { type: 'array', items: { type: 'string' } } },
                stats: {
                    type: 'object',
                    additionalProperties: false,
                    required: ['notes', 'global_notes', 'oversized', 'stale_or_unread', 'total_bytes'],
                    properties: {
                        notes: { type: 'integer' },
                        global_notes: { type: 'integer' },
                        oversized: { type: 'integer' },
                        stale_or_unread: { type: 'integer' },
                        total_bytes: { type: 'integer' },
                    },
                },
                budget: BudgetSectionSchema,
                skipped: { type: 'array', items: { type: 'string' } },
            },
        },
        {
            type: 'object',
            additionalProperties: false,
            required: ['kind', 'run_id', 'message'],
            properties: {
                kind: { type: 'string', const: 'started' },
                run_id: { type: 'string' },
                message: { type: 'string' },
            },
        },
        {
            type: 'object',
            additionalProperties: false,
            required: ['kind', 'message'],
            properties: {
                kind: { type: 'string', const: 'dream_running' },
                message: { type: 'string' },
            },
        },
        {
            type: 'object',
            additionalProperties: false,
            required: ['kind', 'message'],
            properties: {
                kind: { type: 'string', const: 'dream_blocked' },
                message: { type: 'string' },
            },
        },
        {
            type: 'object',
            additionalProperties: false,
            required: ['kind', 'path', 'contents'],
            properties: {
                kind: { type: 'string', const: 'log_read' },
                path: { type: 'string' },
                contents: { type: 'string' },
            },
        },
        {
            type: 'object',
            additionalProperties: false,
            required: ['kind', 'path', 'message'],
            properties: {
                kind: { type: 'string', const: 'log_edited' },
                path: { type: 'string' },
                message: { type: 'string' },
            },
        },
        {
            type: 'object',
            additionalProperties: false,
            required: ['kind', 'path', 'message'],
            properties: {
                kind: { type: 'string', const: 'log_appended' },
                path: { type: 'string' },
                message: { type: 'string' },
            },
        },
        {
            type: 'object',
            additionalProperties: false,
            required: ['kind', 'message'],
            properties: {
                kind: { type: 'string', const: 'log_read_required' },
                message: { type: 'string' },
            },
        },
        {
            type: 'object',
            additionalProperties: false,
            required: ['kind', 'message'],
            properties: {
                kind: { type: 'string', const: 'log_stale' },
                message: { type: 'string' },
            },
        },
        {
            type: 'object',
            additionalProperties: false,
            required: ['kind', 'message'],
            properties: {
                kind: { type: 'string', const: 'failed' },
                message: { type: 'string' },
            },
        },
    ],
};
const DREAM_OPERATIONS = ['plan', 'run', 'log_edit', 'log_read', 'log_append'];
/** Execute one memory_dream call; guard rejections become kind values. */
export async function executeDream(service, args) {
    const raw = asRecord(args);
    const operation = optionalEnum(raw, 'operation', DREAM_OPERATIONS);
    const model = optionalString(raw, 'model');
    // Raw read, not optionalString: it trims, and log text must pass
    // through byte-exact (PLAN-dream-log-ops).
    const contents = typeof raw['contents'] === 'string' ? raw['contents'] : undefined;
    if ((operation === 'log_edit' || operation === 'log_append') && contents === undefined) {
        return failedValue(TOOL_MEMORY_DREAM, new Error('contents must be a string'));
    }
    const request = {
        ...(operation === undefined ? {} : { operation }),
        ...(model === undefined ? {} : { model }),
        ...(contents === undefined ? {} : { contents }),
    };
    try {
        const result = await service.dream(request);
        return mapResult(result);
    }
    catch (error) {
        if (error instanceof DreamBusyError) {
            return { kind: 'dream_running', message: error.message };
        }
        if (error instanceof DreamBlockedError) {
            return { kind: 'dream_blocked', message: error.message };
        }
        if (error instanceof DreamLogReadRequiredError) {
            return { kind: 'log_read_required', message: error.message };
        }
        if (error instanceof DreamLogStaleError) {
            return { kind: 'log_stale', message: error.message };
        }
        return failedValue(TOOL_MEMORY_DREAM, error);
    }
}
function mapResult(result) {
    if (result.operation === 'plan') {
        return mapPlan(result.plan);
    }
    if (result.operation === 'log_read') {
        return { kind: 'log_read', path: result.path, contents: result.contents };
    }
    if (result.operation === 'log_edit') {
        return { kind: 'log_edited', path: result.path, message: result.message };
    }
    if (result.operation === 'log_append') {
        return { kind: 'log_appended', path: result.path, message: result.message };
    }
    // The run continues without this call: the engine logs its own failures,
    // and an unwatched rejection of `done` would surface as a host-level
    // unhandled rejection. Attach the swallow, keep the summary for nothing.
    result.done.then(() => undefined, () => undefined);
    return {
        kind: 'started',
        run_id: result.id,
        message: 'the dream agent is running in the background; its steps land in the DREAMS.md diary and its findings in the next memory_audit',
    };
}
// Plan -> model value: camelCase becomes snake_case and ms stamps become
// ISO strings, matching the memory_audit value conventions.
function mapPlan(plan) {
    return {
        kind: 'plan',
        generated_at: new Date(plan.generatedAt).toISOString(),
        last_dream_at: plan.lastDreamAt === null ? null : new Date(plan.lastDreamAt).toISOString(),
        prompt: plan.prompt,
        plan: plan.plan,
        candidates: plan.candidates.map((candidate) => ({
            path: candidate.path,
            vault_path: candidate.vaultPath,
            mode: candidate.mode,
            reasons: [...candidate.reasons],
            read_count: candidate.readCount,
            last_read_at: candidate.lastReadAt,
            size_bytes: candidate.sizeBytes,
        })),
        clusters: plan.clusters.map((cluster) => [...cluster]),
        stats: {
            notes: plan.stats.notes,
            global_notes: plan.stats.globalNotes,
            oversized: plan.stats.oversized,
            stale_or_unread: plan.stats.staleOrUnread,
            total_bytes: plan.stats.totalBytes,
        },
        budget: mapBudgetSection(plan.budget),
        skipped: [...plan.skipped],
    };
}
/** Model-facing rendering of one memory_dream value. */
export function renderDream(value) {
    if (value.kind === 'log_read') {
        // Header then the verbatim log; the body stays byte-exact.
        return `memory_dream log_read ${value.path} (${String(value.contents.length)} chars):\n${value.contents}`;
    }
    if (value.kind !== 'plan') {
        return value.message;
    }
    const lines = [
        `memory_dream plan at ${value.generated_at}`
            + ` (last dream: ${value.last_dream_at ?? 'never'};`
            + ` ${String(value.stats.notes)} live notes, ${String(value.stats.stale_or_unread)} stale or never-read,`
            + ` ${String(value.stats.oversized)} oversized, ${String(value.clusters.length)} near-duplicate clusters)`,
        '',
        'Work plan:',
        value.plan,
    ];
    // Budget B's numbers carry the cycle window clause the audit report and
    // the service dream plan compose from the same source (PLAN-budget-split
    // TASK-010/011); the headroom line names the live global note count
    // before the clause, which ends in its own reset sentence.
    const usage = budgetCycleUsage(value.budget.used_tokens, value.budget.budget_tokens);
    if (value.budget.over_budget) {
        if (value.budget.protected_only) {
            lines.push('', `OVER BUDGET: ${usage}; compaction cannot help: every live global note is a protected vault global file; with the user's approval, tighten these files by hand to reclaim budget:`);
            lines.push(...value.budget.global_note_paths.map((path) => `- ${path}`));
        }
        else {
            lines.push('', `OVER BUDGET: ${usage}; ${String(value.budget.global_note_count)} live global notes inject, compactable least-read first:`);
            lines.push(...value.budget.compactable_global_note_paths.map((path) => `- ${path}`));
            lines.push(`As the lighter remedy, compact just these notes: ${MANUAL_COMPACTION_RECIPE}; ${MANUAL_COMPACTION_APPROVAL}. ${DREAM_RUN_SUGGESTION}`);
        }
    }
    else if (value.budget.measured) {
        lines.push('', `Budget headroom: ${String(value.budget.global_note_count)} live global notes, ${usage}.`);
    }
    else {
        lines.push('', `No turn-start memory injected ${BUDGET_CYCLE_WINDOW} (configured budget ${String(value.budget.budget_tokens)} tokens).`);
    }
    if (value.candidates.length > 0) {
        lines.push('', `Candidates (${String(value.candidates.length)}):`);
        for (const candidate of value.candidates) {
            const read = candidate.last_read_at === '' ? 'never read' : `read ${candidate.last_read_at} (${String(candidate.read_count)}x)`;
            lines.push(`- ${candidate.path} [${candidate.mode}] (${candidate.reasons.join(', ')}; ${read})`);
        }
    }
    if (value.skipped.length > 0) {
        lines.push('', 'Skipped checks:');
        lines.push(...value.skipped.map((skip) => `- ${skip}`));
    }
    lines.push('', `Prompt: ${value.prompt.length} chars (editable at the plugin dream-prompt.md; omitted here).`);
    return lines.join('\n');
}
/** Build the memory_dream ToolDefinition from its MemoryToolSpec literal for one service seam. */
export function createDreamTool(service) {
    return defineMemoryTool({
        name: TOOL_MEMORY_DREAM,
        description: DREAM_DESCRIPTION,
        parameters: DREAM_PARAMETERS,
        output: DREAM_OUTPUT,
        timeoutMs: DREAM_TIMEOUT_MS,
        execute: async (args) => await executeDream(service, args),
        render: renderDream,
        presentCall: makePresentCall({
            tool: TOOL_MEMORY_DREAM,
            kind: (operation) => operation === 'run' ? 'execute' : 'other',
            field: 'operation',
            fallback: 'plan',
        }),
    });
}
//# sourceMappingURL=dream.js.map

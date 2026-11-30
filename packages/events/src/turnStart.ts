/**
 * Turn-start recall injection (TASK-041). The listener rides
 * `agent/pre-step` (there is no turn/start event): registered on the
 * AGENT's own context from the plugin's `agent/created` handler (AGENTS.md
 * "DSH Event Facts"), it fires the flow once per session at the first step
 * the session is first seen at. The waterfall discipline is absolute: every
 * path through the handler ends in `await next()` with the decision spread,
 * so this listener can never reject or reshape a step, and all recall work
 * is fire-and-forget (`agent.inject()` lands the context at the next step
 * boundary without waking the agent; blocking the waterfall behind a
 * cold-starting index would stall the loop).
 *
 * The flow: ensureMemoryAccess (the one-time default-vault notice is
 * injected first), the Budget A headroom (PLAN-budget-split TASK-007:
 * `budgets.recallSpendTokens` minus `registry.totalRecallTokensUsed`),
 * TASK-014's pinned injection of each shared vault's global memory file
 * clamped to that headroom, one workspace manifest scan at the agent's
 * session cwd, search over the first user text alone (the
 * manifest text feeds only the guidance line; the TASK-015 A/B measured
 * its contamination of both search routes), whole-block fit trim against
 * `budgets.turnStartRecallTokens` and the headroom the pinned step left,
 * the once-per-session source filter, `core.wrapRecalled` envelopes (defang
 * included), the memory_search guidance line (dropped whole before any
 * memory when it no longer fits the headroom), the split token charging
 * (the channel subtotal through `addTurnStartTokens`, the provision notice
 * through `addRecallTokens`), and the once-per-session mark that keeps a
 * pinned global file out of the search recall below. Budget B
 * (`budgets.globalMemoryTokens`) appears nowhere here: firing it never
 * removes memory, it only raises the compaction recommendation on the
 * audit, card, and dream surfaces.
 * @module dsh-plugin-obsidian-mem/events/turnStart
 */

import { readdirSync, readFileSync } from 'node:fs'
import { approxCharsForTokens, approxTokens, scanManifest, wrapRecalled } from '../../core/lib/index.js'
import type { ManifestFs, WorkspaceManifest } from '../../core/lib/index.js'
import { describeError } from '../../service/lib/errors.js'
import type { MemoryEventsService } from '../../service/lib/index.js'
import type { MemorySearchResult } from '../../service/lib/search.js'
import type { HookLogger, LiveAgent, PreStepListener, PreStepPayload, StepMessage } from './host.js'
import { firstUserText } from './host.js'
import { sourceKeyFor, type SessionRegistry } from './sessions.js'
import {
  collectFreshSources,
  deliverProvisionNotice,
  type FreshSource,
  fireAndForget,
  injectNotice,
  isRecallSuppressed,
  logSearchFailure,
  markSourceInjected,
  messageIdFactory,
  retainProvisionNotice,
  runGuarded,
  sessionWorkspaceCwd,
} from './toolkit.js'

/**
 * nodeManifestFs as ManifestFs over node:fs sync reads; unreadable paths
 * answer null (skip). The interface stays core-owned (TASK-006 A3
 * direction adjudication: core's scanWorkspace signature owns it).
 */
export const nodeManifestFs: ManifestFs = {
  listDirectory(path) {
    try {
      return readdirSync(path, { withFileTypes: true })
        .map((entry) => ({ name: entry.name, directory: entry.isDirectory() }))
    } catch {
      return null
    }
  },
  readFile(path) {
    try {
      return readFileSync(path, 'utf8')
    } catch {
      return null
    }
  },
}

/** Constructor dependencies; `manifestFs` and `newMessageId` are test seams. */
export interface TurnStartDeps {
  agent: LiveAgent
  memory: MemoryEventsService
  registry: SessionRegistry
  logger: HookLogger
  manifestFs?: ManifestFs
  newMessageId?: () => string
}

/**
 * InstallTurnStart registers the per-agent `agent/pre-step` observer and
 * answers its disposer (the caller keeps it in the plugin's own effect per
 * AGENTS.md Event Facts). The registration itself happens on the agent's
 * context, inside the caller's `agent.ctx.effect()`.
 */
export function installTurnStart(deps: TurnStartDeps): () => void {
  const listener: PreStepListener = async (payload, next) => {
    // Observation only: a broken recall gate never touches the decision.
    runGuarded(deps.logger, 'turn-start recall gate', () => {
      claimTurnStart(deps, payload)
    })
    const decision = await next()
    return { ...decision }
  }
  const off = deps.agent.ctx.on('agent/pre-step', listener)
  return () => { off() }
}

// Synchronous claim: per-turn bookkeeping, then the once-per-session slot.
// Marking done BEFORE the async work prevents a second step from starting a
// parallel recall while the first is still searching. The payload travels
// whole; its agent/turn/step/messages fields are a group in every use here.
function claimTurnStart(deps: TurnStartDeps, payload: PreStepPayload): void {
  const sessionId = String(payload.agent.id)
  // The first user text rides into the registry's per-turn bookkeeping
  // (TASK-010 retired the turn-end guard that once read it; the field
  // stays recorded and observable).
  deps.registry.noteTurn(sessionId, payload.turn, firstUserText(payload.messages))
  if (payload.step !== 1 || deps.registry.isTurnStartDone(sessionId)) {
    return
  }
  // Dream-work suppression (PLAN-dream-isolation TASK-006): the gate runs
  // BEFORE the slot is claimed, so a suppressed turn-start leaves
  // turnStartDone false and recall stays eligible for a later turn once
  // the launch window closes.
  if (isRecallSuppressed(sessionId, deps)) {
    return
  }
  deps.registry.markTurnStartDone(sessionId)
  fireAndForget(
    deps.logger,
    'turn-start recall',
    runTurnStartRecall(deps, sessionId, payload.messages),
  )
}

/** RunTurnStartRecall is the whole once-per-session flow, errors contained. */
async function runTurnStartRecall(
  deps: TurnStartDeps,
  sessionId: string,
  messages: readonly StepMessage[],
): Promise<void> {
  const { memory, registry } = deps
  const newId = messageIdFactory(deps)

  // Step 0: lazy provisioning; the trigger call answers the one-time
  // default-vault notice, which reads first, exactly once. The notice sits
  // in the registry's pending slot until a flow injects it (TASK-046
  // carry-over: a skip here must not swallow it).
  retainProvisionNotice(registry, await memory.ensureMemoryAccess())
  const noticeTokens = deliverProvisionNotice(deps.agent, newId, registry)

  // Budget A headroom (PLAN-budget-split TASK-007): what this flow may
  // still inject, shared by the pinned, search, and guidance steps. There
  // is no over-budget early return any more (the TASK-045 gate this
  // replaces): every step trims to what still fits and the flow always
  // runs to its charging step, so the over-limit consequence is a smaller
  // package, never a switched-off channel. The notice's own tokens are not
  // in the sum yet (this flow charges at the end), so they do not eat into
  // the headroom, as before the split.
  const spendHeadroom = memory.config.budgets.recallSpendTokens - registry.totalRecallTokensUsed()

  // TASK-014: pinned session-start injection of each shared vault's global
  // memory file, clamped to the Budget A headroom (its existing
  // character-slice cap, unchanged per Q-TRIM).
  const pinnedTokens = injectPinnedGlobalMemory(deps, sessionId, newId, spendHeadroom)
  let channelTokens = pinnedTokens

  // Step 1: one manifest scan for the session, at the agent's workspace.
  const cwd = sessionWorkspaceCwd(deps.agent)
  const manifest = cwd === null
    ? null
    : scanManifestSafe(cwd, deps.manifestFs ?? nodeManifestFs, deps.logger)

  // Steps 2-3: search the first user text alone, budget-fit trim against
  // the turn-start recall budget and the headroom the pinned step left.
  // The manifest text stays out of the query: the TASK-015 A/B
  // (docs/PLAN-milvus-tuning-TASK-015-manifest-text-ab.md) measured its
  // token soup pulling generic-process notes into the dual-route band
  // and displacing in-domain rows (P@6 0.417 vs 0.267). The manifest
  // still feeds the guidance line below, unchanged.
  const kept = await budgetedRecallSources(
    deps,
    sessionId,
    firstUserText(messages),
    Math.min(memory.config.budgets.turnStartRecallTokens, spendHeadroom - pinnedTokens),
  )

  // Recall bodies first, so the guidance line reads last.
  for (const item of kept) {
    channelTokens += injectNotice(deps.agent, newId(), 'obsidian-mem: turn-start recall', [item.block])
    markSourceInjected(registry, sessionId, item)
  }
  if (manifest !== null) {
    const guidance = guidanceLine(manifest)
    // Q-TRIM: the guidance line is the first thing dropped when the
    // headroom runs out; it is never taken at the cost of memory.
    if (guidance !== '' && approxTokens(guidance) <= spendHeadroom - channelTokens) {
      channelTokens += injectNotice(deps.agent, newId(), 'obsidian-mem: memory_search guidance', [guidance])
    }
  }
  // The turn-start channel (pinned + recall + guidance) charges both
  // meters through one call; the provision notice is not memory, so it
  // charges Budget A only. When nothing fits these same calls charge
  // exactly what landed, which is then nothing.
  registry.addTurnStartTokens(sessionId, channelTokens)
  if (noticeTokens > 0) {
    registry.addRecallTokens(sessionId, noticeTokens)
  }
}

// BudgetedRecallSources answers the search-recall blocks to inject:
// search the query at the turn-start searchTopK, drop sources this
// session already injected, then keep the top-ranked prefix while whole
// blocks fit the `fitTokens` budget the caller computed (Q-TRIM: a block
// that does not fit is dropped whole, never half). A failed search is
// logged and answers empty; an empty query (a session opening on
// non-text) searches nothing.
async function budgetedRecallSources(
  deps: TurnStartDeps,
  sessionId: string,
  query: string,
  fitTokens: number,
): Promise<FreshSource[]> {
  if (query === '') {
    return []
  }
  let results: MemorySearchResult[]
  try {
    results = await deps.memory.search({ query, topK: deps.memory.config.budgets.searchTopK })
  } catch (error: unknown) {
    logSearchFailure({ logger: deps.logger, label: 'turn-start recall', error })
    results = []
  }
  const kept: FreshSource[] = []
  let used = 0
  for (const item of collectFreshSources(deps.registry, sessionId, results)) {
    const cost = approxTokens(item.block)
    if (used + cost > fitTokens) {
      break
    }
    used += cost
    kept.push(item)
  }
  return kept
}

/**
 * InjectPinnedGlobalMemory injects each shared vault's global memory file
 * (TASK-014) clamped to the flow's Budget A headroom, marks every injected
 * source, and answers the injected token total for the flow's accounting.
 * When the headroom has nothing to give (<= 0) the pin injects nothing and
 * answers 0; the sources are still read (consulting the service is side-
 * effect free, and the trim-to-fit flow keeps every step uniform). The cap
 * is loop-invariant because this flow's own usage reaches the registry only
 * through the charging step below, so every pinned file is clamped to the
 * same headroom. The source mark is fingerprint-less on purpose: that is
 * the registry's session-wide block form, and the search recall in the flow
 * below computes its fingerprint from the indexed updated_at, which the raw
 * file read here cannot know.
 */
function injectPinnedGlobalMemory(
  deps: TurnStartDeps,
  sessionId: string,
  newId: () => string,
  headroomTokens: number,
): number {
  const sources = deps.memory.globalMemorySources()
  if (headroomTokens <= 0) {
    return 0
  }
  const cap = approxCharsForTokens(headroomTokens)
  let injectedTokens = 0
  for (const source of sources) {
    const body = source.content.length > cap ? source.content.slice(0, cap) : source.content
    injectedTokens += injectNotice(
      deps.agent,
      newId(),
      'obsidian-mem: pinned global memory',
      [wrapRecalled(source.path, body)],
    )
    deps.registry.markInjected(sessionId, sourceKeyFor({ vault: source.vaultPath, source_path: source.path }))
  }
  return injectedTokens
}

/** GuidanceLine names the discovered file types, languages, frameworks. */
export function guidanceLine(manifest: WorkspaceManifest): string {
  const discovered = [
    ...manifest.topExtensions.map((extension) => `.${extension}`),
    ...manifest.languages,
    ...manifest.frameworks,
  ].filter((value, index, all) => all.indexOf(value) === index)
  if (discovered.length === 0) {
    return ''
  }
  return 'Use memory_search for the file types, coding languages, or frameworks '
    + `you discover in this workspace: ${discovered.join(', ')}.`
}

/** ScanManifestSafe bounds one workspace walk; a broken tree answers null. */
function scanManifestSafe(
  cwd: string,
  fsLike: ManifestFs,
  logger: HookLogger,
): WorkspaceManifest | null {
  try {
    return scanManifest(cwd, fsLike)
  } catch (error: unknown) {
    logger.warn(`workspace manifest scan failed (skipped): ${describeError(error)}`)
    return null
  }
}

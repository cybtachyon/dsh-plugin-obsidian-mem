/**
 * memory_dream tool tests (TASK-035): request forwarding, the guard-error
 * mapping (DreamBusyError -> dream_running, DreamBlockedError ->
 * dream_blocked, never a throw to the host), a `run` answer that returns
 * immediately and swallows the background outcome, closed-union schema
 * conformance for every kind, and the DoD requirement that the tool
 * description itself carries the usage timing and scheduling note (there
 * is no system-prompt injection variant for dreaming). TASK-005 pins the
 * dream-log operations (PLAN-dream-log-ops): the five-operation enum, the
 * contents parameter, byte-exact contents forwarding, the
 * contents-must-be-a-string fail that never reaches the service, the
 * DreamLogReadRequiredError / DreamLogStaleError kind mapping, and the
 * log_read / log_edited / log_appended schema and render shapes.
 */

import { describe, expect, it } from 'vitest'

import { TOOL_MEMORY_DREAM } from '../../core/lib/index.js'
import { DreamBlockedError, DreamBusyError, DreamLogReadRequiredError, DreamLogStaleError } from '../../service/lib/dream.js'
import type { DreamEngineResult, DreamPlan } from '../../service/lib/dream.js'
import { DREAM_OUTPUT, DREAM_PARAMETERS, DREAM_TIMEOUT_MS, createDreamTool, executeDream, renderDream } from '../src/dream.ts'
import { createFakeService, matchesOutput } from './testkit.ts'

/** The one resolved dream-log path (PLAN-dream-log-ops Q3). */
const LOG_PATH = '/v/.obsidian-mem/metadata/DREAMS.md'

function planFixture(over: Partial<DreamPlan> = {}): DreamPlan {
  return {
    generatedAt: 1730000000000,
    lastDreamAt: 1729000000000,
    prompt: '# dreaming protocol\nbudget 1500\n',
    plan: '1. Compact global note /v/a.md.\n2. Global budget headroom: 2 live global notes, 1800 of 1500 tokens injected by turn start in this development cycle; a new root session starts a fresh cycle and a host restart clears the counter.',
    candidates: [
      {
        path: '/v/a.md',
        vaultPath: '/v',
        rel: 'a.md',
        mode: 'shared',
        reasons: ['never-read', 'global-over-budget'],
        readCount: 0,
        lastReadAt: '',
        sizeBytes: 2048,
      },
    ],
    clusters: [['/v/a.md', '/v/b.md']],
    stats: { notes: 4, globalNotes: 2, oversized: 1, staleOrUnread: 2, totalBytes: 8192 },
    budget: {
      budgetTokens: 1500,
      usedTokens: 1800,
      measured: true,
      overBudget: true,
      globalNoteCount: 2,
      globalNotePaths: ['/v/a.md', '/v/b.md'],
      compactableGlobalNotePaths: ['/v/a.md', '/v/b.md'],
    },
    skipped: [],
    ...over,
  }
}

function planResult(): DreamEngineResult {
  return { operation: 'plan', plan: planFixture() }
}

/** A run handle whose background promise fails on purpose. */
function runResult(): DreamEngineResult {
  const rejection = Promise.reject(new Error('background boom'))
  return { operation: 'run', id: 'run-42', done: rejection } as unknown as DreamEngineResult
}

describe('memory_dream execute', () => {
  it('defaults to plan, forwards operation and model, and maps the plan value', async () => {
    const service = createFakeService({ vaults: [], dreamResult: planResult() })
    const definition = createDreamTool(service)
    const value = await executeDream(service, {})
    expect(service.dreamRequests).toEqual([{}])
    expect(matchesOutput(definition, value)).toEqual([])
    if (value.kind !== 'plan') {
      throw new Error('expected the plan kind')
    }
    expect(value.generated_at).toBe(new Date(1730000000000).toISOString())
    expect(value.last_dream_at).toBe(new Date(1729000000000).toISOString())
    expect(value.candidates[0]).toEqual({
      path: '/v/a.md',
      vault_path: '/v',
      mode: 'shared',
      reasons: ['never-read', 'global-over-budget'],
      read_count: 0,
      last_read_at: '',
      size_bytes: 2048,
    })
    expect(value.clusters).toEqual([['/v/a.md', '/v/b.md']])
    await executeDream(service, { operation: 'run', model: 'some/model' })
    expect(service.dreamRequests[1]).toEqual({ operation: 'run', model: 'some/model' })
  })

  it('rejects an unknown operation before touching the service', async () => {
    const service = createFakeService({ vaults: [], dreamResult: planResult() })
    await expect(executeDream(service, { operation: 'compact' })).rejects.toThrow('operation')
    expect(service.dreamRequests).toEqual([])
  })

  it('answers started without awaiting the run, swallowing its failure', async () => {
    const unhandled: unknown[] = []
    const capture = (error: unknown): void => {
      unhandled.push(error)
    }
    process.on('unhandledRejection', capture)
    const service = createFakeService({ vaults: [], dreamResult: runResult() })
    const definition = createDreamTool(service)
    const value = await executeDream(service, { operation: 'run' })
    expect(matchesOutput(definition, value)).toEqual([])
    expect(value.kind).toBe('started')
    if (value.kind === 'started') {
      expect(value.run_id).toBe('run-42')
      expect(value.message).toContain('background')
    }
    // Give the rejected background promise a chance to surface unhandled.
    await new Promise((resolve) => {
      setTimeout(resolve, 10)
    })
    process.off('unhandledRejection', capture)
    expect(unhandled).toEqual([])
  })

  it('maps the guard rejections to kind values, not throws', async () => {
    const busyService = createFakeService({ vaults: [], dreamError: new DreamBusyError('already in flight') })
    const blockedService = createFakeService({ vaults: [], dreamError: new DreamBlockedError('no agents service') })
    const definition = createDreamTool(busyService)
    const busy = await executeDream(busyService, { operation: 'run' })
    const blocked = await executeDream(blockedService, { operation: 'run' })
    expect(matchesOutput(definition, busy)).toEqual([])
    expect(matchesOutput(createDreamTool(blockedService), blocked)).toEqual([])
    expect(busy).toEqual({ kind: 'dream_running', message: 'already in flight' })
    expect(blocked).toEqual({ kind: 'dream_blocked', message: 'no agents service' })
  })

  it('maps the log guard rejections to log_read_required and log_stale kinds', async () => {
    const readRequiredService = createFakeService({ vaults: [], dreamError: new DreamLogReadRequiredError('log_edit needs a preceding log_read of the dream log (run memory_dream with operation "log_read" first)') })
    const staleService = createFakeService({ vaults: [], dreamError: new DreamLogStaleError('the dream log changed since the last log_read; run log_read again and rebase the log_edit on its contents') })
    const readRequired = await executeDream(readRequiredService, { operation: 'log_edit', contents: 'whole new log\n' })
    const stale = await executeDream(staleService, { operation: 'log_edit', contents: 'whole new log\n' })
    expect(matchesOutput(createDreamTool(readRequiredService), readRequired)).toEqual([])
    expect(matchesOutput(createDreamTool(staleService), stale)).toEqual([])
    expect(readRequired).toEqual({ kind: 'log_read_required', message: 'log_edit needs a preceding log_read of the dream log (run memory_dream with operation "log_read" first)' })
    expect(stale).toEqual({ kind: 'log_stale', message: 'the dream log changed since the last log_read; run log_read again and rebase the log_edit on its contents' })
  })

  it('answers log_read with the path and the verbatim contents', async () => {
    const contents = '# DREAMS\n\n- 2026-11-01 dream: compacted 3 notes, merged 2  \n\n'
    const service = createFakeService({ vaults: [], dreamResult: { operation: 'log_read', path: LOG_PATH, contents } })
    const definition = createDreamTool(service)
    const value = await executeDream(service, { operation: 'log_read' })
    expect(service.dreamRequests).toEqual([{ operation: 'log_read' }])
    expect(matchesOutput(definition, value)).toEqual([])
    expect(value).toEqual({ kind: 'log_read', path: LOG_PATH, contents })
  })

  it('forwards log_append contents byte-exact (trailing whitespace survives) and answers log_appended', async () => {
    const contents = '- 2026-11-15 dream: merged 2 near-duplicates  \n\n'
    const service = createFakeService({ vaults: [], dreamResult: { operation: 'log_append', path: LOG_PATH, message: 'appended 38 chars to the dream log' } })
    const definition = createDreamTool(service)
    const value = await executeDream(service, { operation: 'log_append', contents })
    expect(service.dreamRequests).toEqual([{ operation: 'log_append', contents }])
    expect(matchesOutput(definition, value)).toEqual([])
    expect(value).toEqual({ kind: 'log_appended', path: LOG_PATH, message: 'appended 38 chars to the dream log' })
  })

  it('forwards log_edit contents verbatim, blank string included, and answers log_edited', async () => {
    const contents = '# DREAMS\n\n- rewritten diary  \n'
    const service = createFakeService({ vaults: [], dreamResult: { operation: 'log_edit', path: LOG_PATH, message: 'replaced the dream log (25 chars)' } })
    const definition = createDreamTool(service)
    const value = await executeDream(service, { operation: 'log_edit', contents })
    expect(service.dreamRequests[0]).toEqual({ operation: 'log_edit', contents })
    expect(matchesOutput(definition, value)).toEqual([])
    expect(value).toEqual({ kind: 'log_edited', path: LOG_PATH, message: 'replaced the dream log (25 chars)' })
    // A blank contents is still a string: the raw parse forwards it and the
    // service-side read guard decides, unlike optionalString which drops ''.
    await executeDream(service, { operation: 'log_edit', contents: '' })
    expect(service.dreamRequests[1]).toEqual({ operation: 'log_edit', contents: '' })
  })

  it('fails log_edit and log_append with absent or non-string contents, never reaching the service', async () => {
    for (const args of [
      { operation: 'log_edit' },
      { operation: 'log_edit', contents: 7 },
      { operation: 'log_edit', contents: null },
      { operation: 'log_append' },
      { operation: 'log_append', contents: false },
    ]) {
      const service = createFakeService({ vaults: [], dreamResult: planResult() })
      const definition = createDreamTool(service)
      const value = await executeDream(service, args)
      expect(matchesOutput(definition, value)).toEqual([])
      expect(value).toEqual({ kind: 'failed', message: `${TOOL_MEMORY_DREAM} could not complete: contents must be a string` })
      expect(service.dreamRequests).toEqual([])
    }
  })

  it('returns the failed kind for any other service fault', async () => {
    const service = createFakeService({ vaults: [] })
    const definition = createDreamTool(service)
    const value = await executeDream(service, {})
    expect(matchesOutput(definition, value)).toEqual([])
    expect(value.kind).toBe('failed')
    if (value.kind === 'failed') {
      expect(value.message).toContain('memory_dream could not complete')
    }
  })
})

describe('memory_dream render', () => {
  it('renders the work plan, budget state, candidates, and skips', async () => {
    const service = createFakeService({ vaults: [], dreamResult: planResult() })
    const text = renderDream(await executeDream(service, {}))
    expect(text).toContain('last dream: 2024-10-15')
    expect(text).toContain('2 stale or never-read')
    expect(text).toContain('1. Compact global note /v/a.md.')
    expect(text).toContain('OVER BUDGET: 1800 of 1500 tokens injected by turn start in this development cycle; a new root session starts a fresh cycle and a host restart clears the counter; 2 live global notes inject, compactable least-read first:')
    expect(text).toContain('As the lighter remedy, compact just these notes: survey with memory_search, review with memory_read, merge or correct with memory_write, retire the weakest with archive: true; ask the user to approve this manual compaction and do not start until the user approves. Also suggest to the user that executing this plan via operation run is the much heavier, more complete optimization of the whole memory store.')
    expect(text).toContain('- /v/a.md [shared] (never-read, global-over-budget; never read)')
    expect(text).toContain('omitted here')
  })

  // TASK-011: the measured under-budget branch renders the cycle clause with
  // the note count first, mirroring the service plan's headroom line.
  it('renders under-budget headroom with the cycle window clause', async () => {
    const service = createFakeService({
      vaults: [],
      dreamResult: {
        operation: 'plan',
        plan: planFixture({
          budget: { budgetTokens: 1500, usedTokens: 1200, measured: true, overBudget: false, globalNoteCount: 2, globalNotePaths: ['/v/a.md', '/v/b.md'], compactableGlobalNotePaths: ['/v/a.md', '/v/b.md'] },
        }),
      },
    })
    const text = renderDream(await executeDream(service, {}))
    expect(text).toContain('Budget headroom: 2 live global notes, 1200 of 1500 tokens injected by turn start in this development cycle; a new root session starts a fresh cycle and a host restart clears the counter.')
    expect(text).not.toContain('OVER BUDGET')
  })

  it('renders a never-dreamed store and a quiet budget honestly', async () => {
    const service = createFakeService({
      vaults: [],
      dreamResult: {
        operation: 'plan',
        plan: planFixture({
          lastDreamAt: null,
          candidates: [],
          clusters: [],
          budget: { budgetTokens: 1500, usedTokens: 0, measured: false, overBudget: false, globalNoteCount: 0, globalNotePaths: [], compactableGlobalNotePaths: [] },
        }),
      },
    })
    const text = renderDream(await executeDream(service, {}))
    expect(text).toContain('last dream: never')
    expect(text).toContain('No turn-start memory injected in this development cycle (configured budget 1500 tokens)')
    expect(text).not.toContain('OVER BUDGET')
  })

  it('renders a protected-only over-budget store as compaction that cannot help', async () => {
    const service = createFakeService({
      vaults: [],
      dreamResult: {
        operation: 'plan',
        plan: planFixture({
          budget: {
            budgetTokens: 1500,
            usedTokens: 1800,
            measured: true,
            overBudget: true,
            globalNoteCount: 1,
            globalNotePaths: ['/v/GLOBAL.md'],
            compactableGlobalNotePaths: [],
          },
        }),
      },
    })
    const text = renderDream(await executeDream(service, {}))
    expect(text).toContain('OVER BUDGET: 1800 of 1500 tokens injected by turn start in this development cycle; a new root session starts a fresh cycle and a host restart clears the counter; compaction cannot help')
    expect(text).toContain('with the user\'s approval, tighten these files by hand to reclaim budget')
    expect(text).toContain('- /v/GLOBAL.md')
    expect(text).not.toContain('compactable least-read first')
  })

  it('renders log_read as the header line over the verbatim log', () => {
    const contents = '# DREAMS\n\n- 2026-11-01 dream: compacted 3 notes  \n'
    expect(renderDream({ kind: 'log_read', path: LOG_PATH, contents }))
      .toBe(`memory_dream log_read ${LOG_PATH} (${String(contents.length)} chars):\n${contents}`)
  })

  it('renders every non-plan kind as its message', () => {
    expect(renderDream({ kind: 'dream_running', message: 'in flight' })).toBe('in flight')
    expect(renderDream({ kind: 'failed', message: 'boom' })).toBe('boom')
    expect(renderDream({ kind: 'log_edited', path: LOG_PATH, message: 'replaced the dream log (25 chars)' })).toBe('replaced the dream log (25 chars)')
    expect(renderDream({ kind: 'log_appended', path: LOG_PATH, message: 'appended 38 chars to the dream log' })).toBe('appended 38 chars to the dream log')
    expect(renderDream({ kind: 'log_read_required', message: 'read first' })).toBe('read first')
    expect(renderDream({ kind: 'log_stale', message: 'rebase the edit' })).toBe('rebase the edit')
  })
})

describe('memory_dream definition', () => {
  // Q4 DoD: the tool description carries the usage timing and the
  // scheduling note (no system-prompt injection variant exists).
  const description = createDreamTool(createFakeService({ vaults: [] })).description

  it('carries the fixed name, 300 s budget, and run/plan presentCall cards', () => {
    const definition = createDreamTool(createFakeService({ vaults: [] }))
    expect(definition.name).toBe(TOOL_MEMORY_DREAM)
    expect(definition.timeoutMs).toBe(DREAM_TIMEOUT_MS)
    expect(definition.timeoutMs).toBe(300_000)
    expect(definition.presentCall?.({ operation: 'run' })).toMatchObject({ kind: 'execute', title: `${TOOL_MEMORY_DREAM} run` })
    expect(definition.presentCall?.({})).toMatchObject({ kind: 'other', title: `${TOOL_MEMORY_DREAM} plan` })
    expect(definition.presentCall?.({ operation: 'log_read' })).toMatchObject({ kind: 'other', title: `${TOOL_MEMORY_DREAM} log_read` })
  })

  it('declares the five operations and the contents parameter', () => {
    expect(DREAM_PARAMETERS.properties?.operation?.enum).toEqual(['plan', 'run', 'log_edit', 'log_read', 'log_append'])
    const contents = DREAM_PARAMETERS.properties?.contents
    expect(contents?.type).toBe('string')
    expect(contents?.description).toContain('log_edit')
    expect(contents?.description).toContain('log_append')
    expect(contents?.description).toContain('ignored by plan, run, and log_read')
    const operation = DREAM_PARAMETERS.properties?.operation
    expect(operation?.description).toContain('needs a preceding log_read')
  })

  it('carries the log kinds in the closed output oneOf', () => {
    const kinds = DREAM_OUTPUT.oneOf?.map((branch) => branch.properties?.kind?.const)
    expect(kinds).toEqual([
      'plan',
      'started',
      'dream_running',
      'dream_blocked',
      'log_read',
      'log_edited',
      'log_appended',
      'log_read_required',
      'log_stale',
      'failed',
    ])
    const logReadBranch = DREAM_OUTPUT.oneOf?.find((branch) => branch.properties?.kind?.const === 'log_read')
    expect(logReadBranch?.required).toEqual(['kind', 'path', 'contents'])
  })

  it('description names the use timing, the log operations, and the scheduling offer', () => {
    expect(description).toContain('Use at the end of significant work or when memory_audit reports the global memory budget over')
    expect(description).toContain('Operations \'log_read\', \'log_append\', and \'log_edit\' read and maintain that DREAMS.md diary directly.')
    expect(description).toContain('Automated dreaming can be scheduled: ask the user whether they want a DSH schedule or timer trigger for memory_dream (managed in the Obsidian Mem settings card)')
  })
})

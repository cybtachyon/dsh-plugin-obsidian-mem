import { afterEach, describe, expect, it } from 'vitest'

import type { VaultEntry } from '../../service/lib/index.js'
import { GLOBAL_MEMORY_FILE_DEFAULT } from '../../core/lib/index.js'
import { hostPath } from '../../core/tests/host-path.ts'
import { IndexOfflineError } from '../../service/lib/search.js'
import {
  dirSignalsOf,
  fileTokensOf,
  importSnippetFrom,
  mountLifecycle,
} from '../src/index.ts'
import { sourceKeyFor } from '../src/sessions.ts'
import type { LiveAgent, ToolExecutionMirror, ToolResultMirror } from '../src/host.ts'
import {
  fakeAgent,
  fakeEventsCtx,
  fakeMemory,
  memoryResult,
  tempDbPath,
  toolResult,
  type FakeMemoryService,
} from './testkit.ts'

/**
 * Read-intercept specs (TASK-042): the tools/result filter matrix (tool
 * name, agent presence, errors, vault-contained files, dream-lineage
 * suppression (TASK-005), already-injected
 * sources, offline index with warn-once), the session throttle, cap, and
 * directory skip, the per-turn path dedupe, extraction fixtures (import
 * snippet, directory signals), request budget wiring, and the injected
 * envelope order (provisioning notice, then locality + wrapped sections).
 */

const cleanups: Array<() => void> = []

afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()!()
})

const VAULT_PATH = hostPath('/home/test/vault')
const THROTTLE_MS = 15_000

interface HarnessOptions {
  exactResults?: ReturnType<typeof memoryResult>[]
  exactError?: Error
  budgets?: Partial<FakeMemoryService['config']['budgets']>
}

function readHarness(options: HarnessOptions = {}) {
  const tmp = tempDbPath()
  cleanups.push(tmp.cleanup)
  const memory = fakeMemory({
    dbPath: tmp.dir,
    vaults: [{
      path: VAULT_PATH,
      mode: 'read-only',
      globalFile: GLOBAL_MEMORY_FILE_DEFAULT,
      source: 'settings',
    }] satisfies VaultEntry[],
    notice: 'Obsidian Mem: using the default memory vault at /home/test/.dsh/obsidian-mem',
    ...(options.exactResults === undefined ? {} : { exactResults: options.exactResults }),
    ...(options.exactError === undefined ? {} : { exactError: options.exactError }),
    ...(options.budgets === undefined ? {} : { budgets: options.budgets }),
  })
  const ctx = fakeEventsCtx(memory)
  let clock = 5_000_000_000_000
  let messageCount = 0
  const registry = mountLifecycle(ctx.scope, {
    now: () => clock,
    newMessageId: () => `msg-${messageCount++}`,
  })
  const agent = fakeAgent({ id: 'agent-1', cwd: hostPath('/work/project') })
  ctx.emit('agent/created', agent.asCreated())
  const readResult = toolResult(false, [
    '1\timport React from "react"',
    '2\timport { helper } from "./helper"',
    '3\tconst App = () => null',
  ].join('\n'))

  /**
   * Emit one tools/result for a harness Read. `agent: false` drops the
   * executing agent from the payload (exactOptionalPropertyTypes-safe); a
   * given agent replaces the default one.
   */
  function read(call: { name?: string, arguments?: unknown, agent?: LiveAgent | false } = {}, result: ToolResultMirror = readResult): void {
    const actor = call.agent === undefined ? agent : call.agent
    const exec: ToolExecutionMirror = {
      name: call.name ?? 'read',
      arguments: call.arguments ?? { file_path: hostPath('/work/project/src/App.tsx') },
      ...(actor === false ? {} : { agent: actor }),
    }
    ctx.emit('tools/result', exec, result)
  }

  /** Move the shared registry clock forward. */
  function advance(ms: number): void {
    clock += ms
  }

  return { agent, advance, ctx, memory, read, registry }
}

async function settled(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 5))
}

const sectionA = memoryResult({
  chunk_id: 1,
  source_path: 'react.md',
  chunk_text: 'components stay pure here',
  updated_at: 1_700_000_000_555,
})

const sectionB = memoryResult({
  chunk_id: 2,
  source_path: 'vite.md',
  chunk_text: 'builds go through vite here',
  updated_at: 1_700_000_000_999,
})

describe('tools/result filter matrix', () => {
  it('ignores other tools, memory_read included (a different name, never read)', async () => {
    const { memory, read } = readHarness({ exactResults: [sectionA] })
    read({ name: 'write' })
    read({ name: 'memory_read' })
    await settled()
    expect(memory.exactRequests).toHaveLength(0)
  })

  it('ignores errored results, missing agents, and missing file paths', async () => {
    const { memory, read } = readHarness({ exactResults: [sectionA] })
    read({}, toolResult(true, 'ENOENT'))
    read({ agent: false })
    read({ arguments: {} })
    await settled()
    expect(memory.exactRequests).toHaveLength(0)
  })

  it('never fires for files inside a registered vault (the loop guard)', async () => {
    const { agent, memory, read } = readHarness({ exactResults: [sectionA] })
    read({ arguments: { file_path: hostPath(`${VAULT_PATH}/react.md`) } })
    await settled()
    expect(memory.exactRequests).toHaveLength(0)
    expect(agent.injected).toHaveLength(0)
  })

  it('skips dream-lineage sessions entirely (TASK-005); normal sessions still inject', async () => {
    const { agent, ctx, memory, read, registry } = readHarness({ exactResults: [sectionA] })
    const dream = fakeAgent({ id: 'dream-run-1', cwd: hostPath('/work/project') })
    ctx.emit('agent/created', dream.asCreated())
    expect(registry.isDreamLineage('dream-run-1')).toBe(true)
    read({ agent: dream, arguments: { file_path: hostPath('/work/project/src/App.tsx') } })
    await settled()
    // No search, no injection, no budget or bookkeeping consumed.
    expect(memory.exactRequests).toHaveLength(0)
    expect(dream.injected).toHaveLength(0)
    expect(registry.ensure('dream-run-1').readInjections).toBe(0)
    expect(registry.wakeTermsFor('dream-run-1').size).toBe(0)
    expect(registry.readDirCovered('dream-run-1', hostPath('/work/project/src'))).toBe(false)
    expect(registry.recallTokensUsed('dream-run-1')).toBe(0)
    // The same mount's non-lineaged session is unaffected.
    read({ arguments: { file_path: hostPath('/work/project/src/App.tsx') } })
    await settled()
    expect(memory.exactRequests).toHaveLength(1)
    expect(agent.injected).toHaveLength(2) // the notice, then one recall
  })

  it('skips sources already injected this session (query runs, envelope does not)', async () => {
    const { agent, memory, read, registry } = readHarness({ exactResults: [sectionA] })
    registry.markInjected('agent-1', sourceKeyFor(sectionA), String(sectionA.updated_at))
    read()
    await settled()
    expect(memory.exactRequests).toHaveLength(1)
    expect(agent.injected).toHaveLength(0)
  })

  it('offline index: silent skip, warn once across repeat reads', async () => {
    const { agent, ctx, memory, read } = readHarness({
      exactError: new IndexOfflineError('memory index is offline'),
    })
    read({ arguments: { file_path: hostPath('/work/project/src/A.ts') } })
    await settled()
    read({ arguments: { file_path: hostPath('/work/project/src/B.ts') } })
    await settled()
    expect(agent.injected).toHaveLength(0)
    expect(ctx.warnings.filter((w) => w.includes('index offline'))).toHaveLength(1)
    expect(memory.exactRequests).toHaveLength(2)
  })

  it('dedupes a path per turn; a new turn lets it through again', async () => {
    const { memory, read, registry } = readHarness({ exactError: new Error('search down') })
    read()
    await settled()
    read()
    await settled()
    expect(memory.exactRequests).toHaveLength(1)
    registry.noteTurn('agent-1', 2)
    read()
    await settled()
    expect(memory.exactRequests).toHaveLength(2)
  })

  it('throttles a second injection inside the 15 s window', async () => {
    const { memory, read } = readHarness({ exactResults: [sectionA] })
    read({ arguments: { file_path: hostPath('/work/project/src/A.tsx') } })
    await settled()
    read({ arguments: { file_path: hostPath('/work/project/docs/B.md') } })
    await settled()
    expect(memory.exactRequests).toHaveLength(1)
  })

  it('skips a directory an injection already covered, once the window passes', async () => {
    const { advance, memory, read } = readHarness({ exactResults: [sectionA] })
    read({ arguments: { file_path: hostPath('/work/project/src/A.tsx') } })
    await settled()
    advance(THROTTLE_MS + 1)
    read({ arguments: { file_path: hostPath('/work/project/src/Other.tsx') } })
    await settled()
    expect(memory.exactRequests).toHaveLength(1)
  })

  it('enforces the six-injection session cap independent of the think budget', async () => {
    const { advance, memory, read, registry } = readHarness({ exactResults: [sectionA] })
    for (let i = 0; i < 6; i += 1) {
      registry.noteReadInjection('agent-1', `/work/other-${i}`)
      advance(THROTTLE_MS + 1)
    }
    read({ arguments: { file_path: hostPath('/work/project/src/Fresh.tsx') } })
    await settled()
    expect(memory.exactRequests).toHaveLength(0)
  })

  it('resolves relative paths against the session workspace cwd', async () => {
    const { memory, read } = readHarness()
    read({ arguments: { file_path: 'src/App.tsx' } })
    await settled()
    expect(memory.exactRequests[0]!.filePath).toBe(hostPath('/work/project/src/App.tsx'))
  })
})

describe('request wiring and injected envelope', () => {
  it('asks for readSections x readSectionTokens with ext, fileTokens, snippet', async () => {
    const { memory, read } = readHarness({ exactResults: [sectionA] })
    read()
    await settled()
    const request = memory.exactRequests[0]!
    expect(request.filePath).toBe(hostPath('/work/project/src/App.tsx'))
    expect(request.ext).toBe('.tsx')
    expect(request.k).toBe(2)
    expect(request.sectionTokens).toBe(350)
    expect(request.fileTokens).toEqual(['app', 'work', 'project', 'src', 'react', 'helper'])
    expect(request.snippet).toContain('import React from "react"')
    expect(request.snippet).toContain('import { helper } from "./helper"')
    expect(request.snippet).not.toContain('const App')
  })

  it('injects the notice first, then locality + wrapped sections; marks all', async () => {
    const { agent, read, registry } = readHarness({ exactResults: [sectionA] })
    read()
    await settled()
    expect(agent.injected).toHaveLength(2)
    expect(agent.injected[0]!.content[0]!.text).toContain('default memory vault')
    const blocks = agent.injected[1]!.content
    expect(blocks).toHaveLength(2)
    expect(blocks[0]!.text).toContain(hostPath('your read of /work/project/src/App.tsx'))
    expect(blocks[1]!.text).toBe(
      '<recalled_memory source="react.md">\ncomponents stay pure here\n</recalled_memory>',
    )
    expect(registry.injectedSources('agent-1').has(sourceKeyFor(sectionA))).toBe(true)
    expect(registry.readDirCovered('agent-1', hostPath('/work/project/src'))).toBe(true)
    expect(registry.recallTokensUsed('agent-1')).toBeGreaterThan(0)
  })

  it('injects no bare notice when every section was already injected', async () => {
    const { agent, registry, read } = readHarness({ exactResults: [sectionA] })
    registry.markInjected('agent-1', sourceKeyFor(sectionA), String(sectionA.updated_at))
    read()
    await settled()
    expect(agent.injected).toHaveLength(0)
  })

  it('drops sections the session wrote itself from the envelope (TASK-003)', async () => {
    const { agent, registry, read } = readHarness({ exactResults: [sectionA, sectionB] })
    // The registry ledger path stands in here: writeLedger.spec.ts and the
    // think spec cover the tools/result observation that fills it.
    registry.noteWrittenSource('agent-1', sourceKeyFor(sectionA))
    read()
    await settled()
    expect(agent.injected).toHaveLength(2) // the notice, then one recall
    const blocks = agent.injected[1]!.content
    expect(blocks).toHaveLength(2) // locality + sectionB only
    expect(blocks[0]!.text).toContain(hostPath('your read of /work/project/src/App.tsx'))
    expect(blocks[1]!.text).toBe(
      '<recalled_memory source="vite.md">\nbuilds go through vite here\n</recalled_memory>',
    )
  })

  it('an offline skip keeps the notice pending; the next injection delivers it once', async () => {
    const { agent, advance, memory, read } = readHarness({
      exactError: new IndexOfflineError('memory index is offline'),
    })
    read({ arguments: { file_path: hostPath('/work/project/src/A.tsx') } })
    await settled()
    expect(agent.injected).toHaveLength(0)
    // The index comes back; the notice rode the registry's pending slot
    // through the offline skip and now reads exactly once.
    let answer = [sectionA]
    memory.searchExactSections = async (request) => {
      memory.exactRequests.push(request)
      return answer
    }
    read({ arguments: { file_path: hostPath('/work/project/docs/B.md') } })
    await settled()
    expect(agent.injected.map((message) => message.content[0]!.text)).toEqual([
      expect.stringContaining('default memory vault'),
      expect.stringContaining(hostPath('your read of /work/project/docs/B.md')),
    ])
    // Exactly once: a later successful injection adds recall, never a repeat.
    answer = [sectionB]
    advance(THROTTLE_MS + 1)
    read({ arguments: { file_path: hostPath('/work/tree2/C.md') } })
    await settled()
    const noticeMessages = agent.injected.filter((message) =>
      message.content.some((block) => block.text !== undefined && block.text.includes('default memory vault')),
    )
    expect(noticeMessages).toHaveLength(1)
    expect(agent.injected).toHaveLength(3)
  })

  it('fires again after the window from a different directory', async () => {
    const { advance, memory, read } = readHarness({ exactResults: [sectionA] })
    read({ arguments: { file_path: hostPath('/work/project/src/A.tsx') } })
    await settled()
    advance(THROTTLE_MS + 1)
    read({ arguments: { file_path: hostPath('/work/project/docs/B.md') } })
    await settled()
    expect(memory.exactRequests).toHaveLength(2)
  })
})

describe('extraction fixtures', () => {
  it('importSnippetFrom strips line numbers, filters, and caps', () => {
    const numbered = Array.from({ length: 30 }, (_, i) => `${i + 1}\timport x${i} from "m"`).join('\n')
    const snippet = importSnippetFrom([{ type: 'text', text: numbered }])
    expect(snippet.split('\n')).toHaveLength(12)
    expect(snippet.split('\n')[0]).toBe('import x0 from "m"')
    expect(importSnippetFrom([{ type: 'image', text: 'import nope' }])).toBe('')
    expect(importSnippetFrom([{ type: 'text', text: 'plain\nlines only' }])).toBe('')
  })

  it('dirSignalsOf keeps identifier-ish segments, deepest last, capped', () => {
    expect(dirSignalsOf(hostPath('/work/project/src/App.tsx'))).toEqual(['work', 'project', 'src'])
    expect(dirSignalsOf(hostPath('/home/u/.dsh/deep/dir/notes/a.md'))).toEqual(
      ['home', 'u', 'deep', 'dir', 'notes'],
    )
    expect(dirSignalsOf(hostPath('relative/path.md'))).toEqual(['relative'])
  })
})

describe('fileTokensOf (TASK-010)', () => {
  it('takes stem parts, directory segments, and import bindings/specifiers', () => {
    expect(fileTokensOf(
      hostPath('/work/project/src/App.tsx'),
      'import React from "react"\nimport { helper } from "./helper"',
    )).toEqual(['app', 'work', 'project', 'src', 'react', 'helper'])
  })

  it('splits camel and snake identifiers and scoped specifiers', () => {
    expect(fileTokensOf(
      hostPath('/home/u/dev/search-utils/QueryBuilder.ts'),
      'import { buildQuery } from "@acme/query_builder"',
    )).toEqual(['querybuilder', 'home', 'dev', 'search-utils', 'acme', 'query', 'builder', 'build'])
  })

  it('drops keywords and sub-two-char words; keeps single tokens out', () => {
    // 'a' (stem and file name) fails the wake-term shape; no snippet words
    // at all: only the directory signal survives.
    expect(fileTokensOf(hostPath('/v/notes/a.md'), '')).toEqual(['notes'])
  })

  it('caps the token list', () => {
    const snippet = Array.from(
      { length: 40 },
      (_unused, n) => `import { mod${n} } from "./pkg${n}"`,
    ).join('\n')
    expect(fileTokensOf(hostPath('/x/deep/File.ts'), snippet).length).toBe(24)
  })
})

describe('dream launch-window gate (PLAN-dream-isolation TASK-006)', () => {
  it('skips the launcher only while a run is in flight; it recalls normally once the window closes', async () => {
    const { memory, read, registry } = readHarness({ exactResults: [sectionA] })
    registry.markDreamLaunch('agent-1')
    memory.setDreamRunBusy(true)
    read()
    await settled()
    expect(memory.exactRequests).toHaveLength(0)
    // The window closes with the run: the same session's next Read is
    // eligible again (the suppressed one spent no throttle, cap, or dirs).
    memory.setDreamRunBusy(false)
    read()
    await settled()
    expect(memory.exactRequests).toHaveLength(1)
  })

  it('leaves an unrelated session injecting while a run is busy', async () => {
    const { ctx, memory, read } = readHarness({ exactResults: [sectionA] })
    memory.setDreamRunBusy(true)
    const other = fakeAgent({ id: 'agent-2', cwd: hostPath('/work/project') })
    ctx.emit('agent/created', other.asCreated())
    read({ agent: other })
    await settled()
    expect(memory.exactRequests).toHaveLength(1)
  })
})

describe('Budget A trim-to-fit (PLAN-budget-split TASK-008)', () => {
  it('raising recallSpendTokens visibly changes the injected volume (acceptance check 1)', async () => {
    // Fixture arithmetic (approxTokens over the wrapped blocks): sectionA
    // 20, sectionB 21. The low cap fits sectionA exactly; sectionB never
    // fits, and neither does half of it.
    const low = readHarness({ exactResults: [sectionA, sectionB], budgets: { recallSpendTokens: 20 } })
    low.read()
    await settled()
    expect(low.memory.exactRequests).toHaveLength(1)
    // injected[0] is the provision notice; injected[1] the read envelope.
    expect(low.agent.injected).toHaveLength(2)
    const envelope = low.agent.injected[1]?.content.map((block) => block.text ?? '') ?? []
    expect(envelope).toHaveLength(2) // locality + sectionA only, no half blocks
    expect(envelope[1]).toContain('react.md')

    const raised = readHarness({ exactResults: [sectionA, sectionB], budgets: { recallSpendTokens: 6_000 } })
    raised.read()
    await settled()
    const raisedEnvelope = raised.agent.injected[1]?.content.map((block) => block.text ?? '') ?? []
    expect(raisedEnvelope).toHaveLength(3)
  })

  it('a spent Budget A injects nothing, keeps the notice pending, and spends no cap or throttle', async () => {
    const { agent, memory, read, registry } = readHarness({ exactResults: [sectionA], budgets: { recallSpendTokens: 100 } })
    registry.addRecallTokens('agent-1', 100)
    read()
    await settled()
    // The search still ran; the skip lands before any consumption.
    expect(memory.exactRequests).toHaveLength(1)
    expect(agent.injected).toHaveLength(0)
    expect(registry.takeProvisionNotice()).toBeTypeOf('string')
    expect(registry.readCapLeft('agent-1')).toBe(true)
    expect(registry.readThrottleActive('agent-1')).toBe(false)
    // Positive witness: the same read on a raised cap injects.
    const raised = readHarness({ exactResults: [sectionA], budgets: { recallSpendTokens: 6_000 } })
    raised.read()
    await settled()
    expect(raised.agent.injected).toHaveLength(2)
  })

  it('Budget B overrun never suppresses the Read recall (acceptance check 2)', async () => {
    const { agent, read, registry } = readHarness({ exactResults: [sectionA, sectionB], budgets: { globalMemoryTokens: 10 } })
    registry.addTurnStartTokens('agent-0', 500) // B meter far over
    read()
    await settled()
    expect(agent.injected).toHaveLength(2)
    const envelope = agent.injected[1]?.content.map((block) => block.text ?? '') ?? []
    expect(envelope).toHaveLength(3)
    // The Read intercept charges Budget A only; B's meter is untouched.
    expect(registry.turnStartTokensUsedTotal()).toBe(500)
  })
})

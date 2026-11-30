/**
 * Row-shape and registration-shape spec: the package exports the cordis
 * plugin row {name, inject, apply}; the tool definitions built from a fake
 * seam carry the registered names, timeout budgets, closed oneOf output
 * unions, and generic-card presentCall views the host contract expects.
 * Live mounting is covered by mount.spec.ts on a real Context.
 */

import { describe, expect, it } from 'vitest'

import { TOOL_MEMORY_AUDIT, TOOL_MEMORY_DREAM, TOOL_MEMORY_READ, TOOL_MEMORY_SEARCH, TOOL_MEMORY_WRITE } from '../../core/lib/index.js'
import plugin, {
  createReadTool,
  createSearchTool,
  createWriteTool,
  READ_TIMEOUT_MS,
  registerMemoryTools,
  SEARCH_TIMEOUT_MS,
  WRITE_TIMEOUT_MS,
} from '../src/index.ts'
import type { MemoryToolScope, ToolDefinition } from '../src/index.ts'
import { createFakeService, createRecordingScope } from './testkit.ts'

function fakeSeam() {
  return createFakeService({ vaults: [] })
}

describe('obsidian-mem tools package row', () => {
  it('exports the cordis plugin shape with the seam inject', () => {
    expect(plugin).toBeTypeOf('object')
    expect(plugin.name).toBe('obsidian-mem-tools')
    expect(plugin.inject).toEqual(['obsidianMem'])
    expect(plugin.apply).toBeTypeOf('function')
    expect(plugin).toEqual({
      name: plugin.name,
      inject: plugin.inject,
      apply: plugin.apply,
    })
  })

  it('registers all five memory tools in order through the scope effect', () => {
    const scope = createRecordingScope()
    registerMemoryTools(scope as unknown as MemoryToolScope, fakeSeam())
    expect(scope.registered.map((definition) => definition.name))
      .toEqual([TOOL_MEMORY_READ, TOOL_MEMORY_SEARCH, TOOL_MEMORY_WRITE, TOOL_MEMORY_AUDIT, TOOL_MEMORY_DREAM])
    // Every registration is effect-owned: running the disposers unregisters
    // exactly the registered names (row unload closes the tool set).
    for (const dispose of scope.effectDisposers) {
      dispose()
    }
    expect(scope.disposed).toEqual([TOOL_MEMORY_READ, TOOL_MEMORY_SEARCH, TOOL_MEMORY_WRITE, TOOL_MEMORY_AUDIT, TOOL_MEMORY_DREAM])
  })
})

describe('memory_read definition shape', () => {
  const definition: ToolDefinition = createReadTool(fakeSeam())

  it('carries the read timeout and a required-path parameter', () => {
    expect(definition.timeoutMs).toBe(READ_TIMEOUT_MS)
    expect(READ_TIMEOUT_MS).toBe(10_000)
    expect(definition.parameters.required).toEqual(['path'])
    expect(Object.keys(definition.parameters.properties ?? {})).toEqual(['path', 'offset', 'limit'])
    for (const spec of Object.values(definition.parameters.properties ?? {})) {
      expect(spec.description).toBeTruthy()
    }
    // TASK-008: resolution is the vault-rooted note tree; no markdown/ dir.
    expect(definition.description).toContain('indexed note tree')
    expect(definition.description).not.toContain('markdown/')
  })

  it('declares a closed oneOf output keyed on kind', () => {
    const kinds = (definition.output.schema.oneOf ?? [])
      .map((member) => member.properties?.kind?.const)
    expect(kinds).toEqual(['read', 'outside_vault', 'not_found'])
  })

  it('presents a generic read card', () => {
    const view = definition.presentCall?.({ path: '/v/notes/a.md' })
    expect(view).toEqual({
      card: 'generic',
      kind: 'read',
      title: `${TOOL_MEMORY_READ} /v/notes/a.md`,
      rawInput: { path: '/v/notes/a.md' },
    })
  })
})

describe('memory_search definition shape', () => {
  const definition: ToolDefinition = createSearchTool(fakeSeam())

  it('carries the cold-start timeout budget and query parameters', () => {
    expect(definition.timeoutMs).toBe(SEARCH_TIMEOUT_MS)
    expect(SEARCH_TIMEOUT_MS).toBe(300_000)
    expect(definition.parameters.required).toEqual(['query'])
    expect(Object.keys(definition.parameters.properties ?? {}))
      .toEqual(['query', 'scope', 'ext', 'limit'])
    // The default count lives in the limit parameter description, spelled
    // from the resolved budget.
    expect(definition.parameters.properties?.limit?.description).toContain('Defaults to 6.')
  })

  it('declares a closed oneOf output keyed on kind', () => {
    const kinds = (definition.output.schema.oneOf ?? [])
      .map((member) => member.properties?.kind?.const)
    expect(kinds).toEqual(['search', 'index_offline'])
  })

  it('presents a generic search card', () => {
    const view = definition.presentCall?.({ query: 'deploy notes' })
    expect(view?.card).toBe('generic')
    expect(view?.kind).toBe('search')
    expect(view?.title).toBe(`${TOOL_MEMORY_SEARCH} deploy notes`)
  })
})

describe('memory_write definition shape', () => {
  const definition: ToolDefinition = createWriteTool(fakeSeam())

  it('carries the write timeout, the two required parameters, and the optional meta, archive, aliases', () => {
    expect(definition.timeoutMs).toBe(WRITE_TIMEOUT_MS)
    expect(WRITE_TIMEOUT_MS).toBe(10_000)
    // TASK-011 (Q7): `required` shrank to path + contents because the
    // root `.INTENTS.md` target carries no meta; the note-target meta
    // enforcement is execute-side (pinned in write.spec.ts).
    expect(definition.parameters.required)
      .toEqual(['path', 'contents'])
    // aliases is the optional ninth-key parameter (TASK-009): a string array.
    expect(Object.keys(definition.parameters.properties ?? {}))
      .toEqual(['path', 'index_title', 'index_description', 'type', 'contents', 'archive', 'aliases'])
    expect(definition.parameters.properties?.aliases).toMatchObject({ type: 'array' })
  })

  it('states the critical constraints in the description once', () => {
    expect(definition.description).toContain('prior memory_read')
    expect(definition.description).toContain('read-only vaults are refused')
    // TASK-008: the note tree is the vault root; no wording steers to a
    // markdown/ directory.
    expect(definition.description).not.toContain('markdown/')
  })

  it('declares a closed oneOf output keyed on kind', () => {
    const kinds = (definition.output.schema.oneOf ?? [])
      .map((member) => member.properties?.kind?.const)
    expect(kinds).toEqual([
      'written',
      'read_required',
      'stale',
      'read_only_vault',
      'outside_notes',
      'reserved_file',
      'invalid_meta',
    ])
    // The outside_notes branch echoes the shared vault ROOTS, and no
    // schema wording names a markdown/ note directory (TASK-008).
    const outside = (definition.output.schema.oneOf ?? [])
      .find((member) => member.properties?.kind?.const === 'outside_notes')
    expect(outside?.required).toContain('shared_vault_roots')
    expect(JSON.stringify(definition.output.schema)).not.toContain('markdown')
  })

  it('presents a generic edit card', () => {
    const view = definition.presentCall?.({ path: '/v/notes/a.md' })
    expect(view?.card).toBe('generic')
    expect(view?.kind).toBe('edit')
    expect(view?.title).toBe(`${TOOL_MEMORY_WRITE} /v/notes/a.md`)
  })
})

import { describe, expect, it } from 'vitest'
import { pickPath, setPath } from '../src/object-path.ts'

describe('pickPath', () => {
  it('answers the leaf at a hit, through groups', () => {
    const source = { budgets: { searchTopK: 8 }, vectorDim: 384 }
    expect(pickPath(source, 'budgets.searchTopK')).toBe(8)
    expect(pickPath(source, 'vectorDim')).toBe(384)
  })

  it('answers undefined for a missing leaf', () => {
    expect(pickPath({ budgets: { searchTopK: 8 } }, 'budgets.readSectionTokens')).toBeUndefined()
  })

  it('answers undefined for a missing intermediate', () => {
    expect(pickPath({ budgets: { searchTopK: 8 } }, 'model.id')).toBeUndefined()
    expect(pickPath({}, 'a.b.c')).toBeUndefined()
  })

  it('answers undefined for a non-object intermediate, arrays included', () => {
    expect(pickPath({ budgets: 'scalar' }, 'budgets.searchTopK')).toBeUndefined()
    expect(pickPath({ budgets: null }, 'budgets.searchTopK')).toBeUndefined()
    expect(pickPath({ list: [1, 2] }, 'list.0')).toBeUndefined()
    expect(pickPath('scalar', 'a')).toBeUndefined()
    expect(pickPath(null, 'a')).toBeUndefined()
  })

  it('answers undefined for a present leaf holding undefined and for null leaves', () => {
    expect(pickPath({ a: undefined }, 'a')).toBeUndefined()
    expect(pickPath({ a: null }, 'a')).toBeNull()
  })

  it('treats an empty path as the root\'s "" key lookup, not a root echo', () => {
    expect(pickPath({ a: 1 }, '')).toBeUndefined()
    // The one case the empty path hits: a root literally carrying the '' key.
    expect(pickPath({ '': 'root-key' }, '')).toBe('root-key')
    // A non-object root answers undefined for the empty-path walk too.
    expect(pickPath(42, '')).toBeUndefined()
  })
})

describe('setPath', () => {
  it('writes a leaf into an existing group and keeps its siblings', () => {
    const target = { budgets: { searchTopK: 6, readSections: 2 } }
    setPath(target, 'budgets.searchTopK', 12)
    expect(target).toEqual({ budgets: { searchTopK: 12, readSections: 2 } })
  })

  it('writes into the group object it found, not a copy of it', () => {
    const group = { searchTopK: 6 }
    const target = { budgets: group }
    setPath(target, 'budgets.searchTopK', 12)
    expect(group.searchTopK).toBe(12)
    expect(target.budgets).toBe(group)
  })

  it('creates a missing group, however deep', () => {
    const target: Record<string, unknown> = {}
    setPath(target, 'model.cacheDir', '/models')
    expect(target).toEqual({ model: { cacheDir: '/models' } })
  })

  it('replaces a non-container intermediate, arrays included, with a fresh group', () => {
    const scalar: Record<string, unknown> = { budgets: 'scalar' }
    setPath(scalar, 'budgets.searchTopK', 12)
    expect(scalar).toEqual({ budgets: { searchTopK: 12 } })
    const array: Record<string, unknown> = { budgets: [1, 2] }
    setPath(array, 'budgets.searchTopK', 12)
    expect(array).toEqual({ budgets: { searchTopK: 12 } })
    const nul: Record<string, unknown> = { budgets: null }
    setPath(nul, 'budgets.searchTopK', 12)
    expect(nul).toEqual({ budgets: { searchTopK: 12 } })
  })

  it('writes a dot-free path as a plain root key and overwrites a present leaf', () => {
    const target: Record<string, unknown> = { vectorDim: 384 }
    setPath(target, 'vectorDim', 256)
    expect(target).toEqual({ vectorDim: 256 })
  })

  it('answers the value pickPath reads back at the same path', () => {
    const target: Record<string, unknown> = {}
    setPath(target, 'llm.timeoutMs', 30_000)
    expect(pickPath(target, 'llm.timeoutMs')).toBe(30_000)
    // The pair agrees on the empty path too: it addresses the root's '' key.
    setPath(target, '', 'root-key')
    expect(pickPath(target, '')).toBe('root-key')
  })
})

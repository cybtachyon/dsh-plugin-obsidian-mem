import { describe, expect, it } from 'vitest'
import { pickPath } from '../src/object-path.ts'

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

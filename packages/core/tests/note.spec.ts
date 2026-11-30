import { describe, expect, it } from 'vitest'
import {
  ensureKnownScope,
  ensureLinkForm,
  ensureWhyAndHow,
  isArchived,
  MAX_INDEX_DESCRIPTION_CHARS,
  MAX_LINK_TARGETS_NAMED,
  NOTE_FRONTMATTER_KEYS,
  parseNote,
  serializeNote,
  serializeNoteWithRaw,
  titleToFilename,
  validateMeta,
  wikilinkTargets,
} from '../src/note.ts'
import type { Note, NoteMeta } from '../src/note.ts'

/**
 * Note format spec for TASK-012: parse tolerance and defaults, stable
 * serialization, the errors-versus-warnings split in validateMeta, filename
 * slugs with collision suffixes, archive detection, and Why:/How-to-apply
 * body warnings.
 */

function baseMeta(overrides: Partial<NoteMeta> = {}): NoteMeta {
  return {
    index_title: 'Typescript: Writing style',
    index_description: 'House TypeScript style rules for this repo',
    type: 'global',
    archive: false,
    created: '2026-11-01',
    updated: '2026-11-02T15:04:05.000Z',
    read_count: 2,
    ...overrides,
  }
}

function frontmatterKeys(text: string): string[] {
  const block = text.split('---\n')[1] ?? ''
  return block
    .split('\n')
    .map((line) => line.split(':')[0]?.trim() ?? '')
    .filter((line) => line !== '')
}

describe('parseNote', () => {
  it('reads a full note verbatim', () => {
    const note = parseNote([
      '---',
      "index_title: 'Typescript: Writing style'",
      'index_description: House TypeScript style rules for this repo',
      'type: global',
      'archive: false',
      "created: '2026-11-01'",
      "updated: '2026-11-02T15:04:05.000Z'",
      "last_read_at: '2026-11-10'",
      'read_count: 2',
      '---',
      '# Writing style',
      '',
      'Why: shared rules stop re-litigating diffs.',
      '',
    ].join('\n'))

    expect(note.meta).toEqual({
      ...baseMeta(),
      last_read_at: '2026-11-10',
    })
    expect(note.body).toContain('Why: shared rules')
  })

  it('applies defaults for missing fields', () => {
    const note = parseNote('---\ntype: domain\n---\nBody only.\n')

    expect(note.meta).toEqual({
      index_title: '',
      index_description: '',
      type: 'domain',
      archive: false,
      created: '',
      updated: '',
      read_count: 0,
    })
  })

  it('treats a note without frontmatter as all-defaults', () => {
    const note = parseNote('# Just a document\n')

    expect(note.meta.type).toBe('global')
    expect(note.meta.read_count).toBe(0)
    expect(note.meta.archive).toBe(false)
    expect(note.body).toBe('# Just a document\n')
  })

  it('keeps unmodeled frontmatter keys in the raw record', () => {
    const note = parseNote([
      '---',
      'type: domain',
      'keywords: [billing, rate limit]',
      'trigger_extensions: [ts]',
      '---',
      'Body.',
    ].join('\n'))

    expect(note.raw).toMatchObject({
      keywords: ['billing', 'rate limit'],
      trigger_extensions: ['ts'],
    })
  })

  it('normalizes CRLF input to LF', () => {
    const note = parseNote('---\r\nindex_title: T\r\n---\r\nline one\r\nline two\r\n')

    expect(note.meta.index_title).toBe('T')
    expect(note.body).not.toContain('\r')
  })

  it('coerces YAML date objects back to ISO text', () => {
    // js-yaml parses unquoted datetimes into Date instances.
    const note = parseNote([
      '---',
      'created: 2026-11-12',
      'updated: 2026-11-12T09:30:00Z',
      '---',
      'b',
      '',
    ].join('\n'))

    expect(note.meta.created).toBe('2026-11-12')
    expect(note.meta.updated).toBe('2026-11-12T09:30:00.000Z')
  })

  it('coerces hostile scalars to safe defaults', () => {
    const note = parseNote([
      '---',
      'index_title: 42',
      "archive: 'no'",
      "read_count: '-5'",
      'type: [not, a, slug]',
      '---',
      'body',
      '',
    ].join('\n'))

    expect(note.meta.index_title).toBe('')
    expect(note.meta.archive).toBe(false)
    expect(note.meta.read_count).toBe(0)
    expect(note.meta.type).toBe('global')
  })

  it('normalizes the Obsidian aliases shapes into a trimmed string list (TASK-009)', () => {
    // A bare scalar and a YAML list are both authored spellings Obsidian
    // accepts; items are trimmed and empties/non-strings are parse-dropped.
    expect(parseNote('---\naliases: Alias One\n---\nb\n').meta.aliases).toEqual(['Alias One'])
    const list = parseNote([
      '---', 'type: global', 'aliases:', "  - ' First '", '  - Second', '  - ""', '  - 42', '---', 'b', '',
    ].join('\n'))
    expect(list.meta.aliases).toEqual(['First', 'Second'])

    // A wholly malformed value contributes no alias instead of a hostile one.
    expect(parseNote('---\naliases: 42\n---\nb\n').meta.aliases).toBeUndefined()

    // An empty value is an absent key: re-serializing an untouched note must
    // not resurrect an empty aliases line, or byte-identity breaks.
    const empty = parseNote('---\naliases: []\n---\nb\n')
    expect(empty.meta.aliases).toBeUndefined()
    expect(serializeNote(empty)).not.toContain('aliases')
  })
})

describe('serializeNote', () => {
  it('writes frontmatter keys in the stable canonical order', () => {
    const text = serializeNote({
      meta: { ...baseMeta(), last_read_at: '2026-11-10' },
      body: '# Writing style\n',
    })

    // The render above carries no aliases: the optional key is simply
    // absent (the omitted-when-empty half of the TASK-009 contract).
    expect(frontmatterKeys(text)).toEqual([
      'index_title', 'index_description', 'type', 'archive',
      'created', 'updated', 'last_read_at', 'read_count',
    ])

    // With aliases the key holds the stable trailing slot after read_count;
    // the trailing '- ' entries are the block-list items, not keys.
    const withAliases = serializeNote({
      meta: { ...baseMeta(), last_read_at: '2026-11-10', aliases: ['Alias One'] },
      body: '# Writing style\n',
    })
    expect(frontmatterKeys(withAliases).slice(0, 9)).toEqual([
      'index_title', 'index_description', 'type', 'archive',
      'created', 'updated', 'last_read_at', 'read_count', 'aliases',
    ])
  })

  it('omits optional timestamps that are empty', () => {
    const text = serializeNote({
      meta: { ...baseMeta(), created: '', updated: '' },
      body: '# Writing style\n',
    })

    expect(frontmatterKeys(text)).toEqual([
      'index_title', 'index_description', 'type', 'archive', 'read_count',
    ])
  })

  it('normalizes CRLF bodies and ends them with one newline', () => {
    const text = serializeNote({ meta: baseMeta(), body: 'a\r\nb\r\n\r\n' })

    expect(text).toContain('a\nb\n')
    expect(text.endsWith('\n\n')).toBe(false)
  })

  it('round-trips a note without drift', () => {
    const note: Note = {
      meta: { ...baseMeta(), last_read_at: '2026-11-10' },
      body: '# Writing style\n\nWhy: consistency.\n\nHow to apply: read it.\n',
    }

    const once = serializeNote(note)
    expect(serializeNote(parseNote(once))).toBe(once)
    expect(parseNote(once).meta).toEqual(note.meta)
    expect(parseNote(once).body).toBe(note.body)
  })

  it('round-trips a note carrying aliases with no drift (TASK-009)', () => {
    const note: Note = {
      meta: { ...baseMeta(), aliases: ['Alias One', 'alias two'] },
      body: '# Writing style\n\nWhy: alternative names.\n\nHow to apply: link by alias.\n',
    }

    const once = serializeNote(note)
    expect(once).toContain('aliases:')
    expect(serializeNote(parseNote(once))).toBe(once)
    expect(parseNote(once).meta).toEqual(note.meta)
    expect(parseNote(once).meta.aliases).toEqual(['Alias One', 'alias two'])
  })
})

describe('validateMeta', () => {
  it('accepts a well-formed meta with no findings', () => {
    expect(validateMeta({ ...baseMeta(), last_read_at: '2026-11-10' }))
      .toEqual({ errors: [], warnings: [] })
  })

  it('requires title, description, and type', () => {
    const { errors } = validateMeta({})

    expect(errors).toHaveLength(3)
    expect(errors.join('\n')).toMatch(/index_title/)
    expect(errors.join('\n')).toMatch(/index_description/)
    expect(errors.join('\n')).toMatch(/type/)
  })

  it('errors when the description merely repeats the title', () => {
    const { errors, warnings } = validateMeta(baseMeta({
      index_description: 'typescript: writing style.',
    }))

    expect(errors.some((e) => e.includes('repeat index_title'))).toBe(true)
    expect(warnings).toEqual([])
  })

  it('warns when the description only embeds the title', () => {
    const { errors, warnings } = validateMeta(baseMeta({
      index_description: 'Typescript: writing style rules for tests too',
    }))

    expect(errors).toEqual([])
    expect(warnings.some((w) => w.includes('repeats its index_title'))).toBe(true)
  })

  it('warns past the soft description length ceiling', () => {
    const long = 'x'.repeat(MAX_INDEX_DESCRIPTION_CHARS + 1)
    const { errors, warnings } = validateMeta(baseMeta({ index_description: long }))

    expect(errors).toEqual([])
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain(String(MAX_INDEX_DESCRIPTION_CHARS))
  })

  it('accepts scope constants and slugs, rejects other types', () => {
    expect(validateMeta(baseMeta({ type: 'reference' })).errors).toEqual([])
    expect(validateMeta(baseMeta({ type: 'dsh-harness' })).errors).toEqual([])
    expect(validateMeta(baseMeta({ type: 'My_Project' })).errors).toHaveLength(1)
  })

  it('rejects malformed read stats and timestamps', () => {
    const { errors } = validateMeta({
      ...baseMeta({ read_count: -1, created: '2026-02-30' }),
      last_read_at: 'yesterday',
    })
    const text = errors.join('\n')

    expect(text).toMatch(/read_count/)
    expect(text).toMatch(/created/)
    expect(text).toMatch(/last_read_at/)
  })

  it('rejects non-integer read counts and non-boolean archive flags', () => {
    expect(validateMeta(baseMeta({ read_count: 1.5 })).errors.join())
      .toMatch(/read_count/)
    expect(validateMeta({ ...baseMeta(), archive: 'yes' as unknown as boolean }).errors.join())
      .toMatch(/archive/)
  })

  it('accepts clean alias lists and rejects malformed shapes (TASK-009)', () => {
    // No hard requirement: none (absent) and the empty list both pass.
    expect(validateMeta(baseMeta()).errors).toEqual([])
    expect(validateMeta(baseMeta({ aliases: [] })).errors).toEqual([])
    expect(validateMeta(baseMeta({ aliases: ['Alias One', 'alias two'] })).errors).toEqual([])

    expect(validateMeta(baseMeta({ aliases: 'Alias One' as unknown as string[] })).errors.join())
      .toMatch(/aliases/)
    expect(validateMeta(baseMeta({ aliases: ['ok', '   '] })).errors.join())
      .toMatch(/aliases/)
    expect(validateMeta(baseMeta({ aliases: ['ok', 42 as unknown as string] })).errors.join())
      .toMatch(/aliases/)
  })
})

describe('titleToFilename', () => {
  it('slugifies a topic-scenario title', () => {
    expect(titleToFilename('Typescript: Writing style'))
      .toBe('typescript-writing-style.md')
  })

  it('appends collision suffixes past taken names', () => {
    const taken = ['typescript-writing-style.md', 'typescript-writing-style-2.md']

    expect(titleToFilename('Typescript: Writing style', taken))
      .toBe('typescript-writing-style-3.md')
  })

  it('folds accents and stray punctuation', () => {
    expect(titleToFilename('Café Müller!!')).toBe('cafe-muller.md')
    expect(titleToFilename('  -- leading and trailing -- '))
      .toBe('leading-and-trailing.md')
  })

  it('falls back to untitled for empty slugs', () => {
    expect(titleToFilename('?!?!')).toBe('untitled.md')
    expect(titleToFilename('')).toBe('untitled.md')
  })
})

describe('isArchived', () => {
  it('reads the flag from a note or bare meta', () => {
    expect(isArchived({ meta: baseMeta({ archive: true }), body: '' })).toBe(true)
    expect(isArchived(baseMeta())).toBe(false)
    expect(isArchived(baseMeta({ archive: true }))).toBe(true)
  })
})

describe('ensureWhyAndHow', () => {
  const why = 'Why: this kept the recall budget.'
  const how = 'How to apply: prefer slugs over ids.'

  it('accepts bold discipline lines', () => {
    expect(ensureWhyAndHow(`**${why}**\n**${how}:** always\n`)).toEqual([])
  })

  it('accepts plain, bulleted, and full-width-colon forms', () => {
    expect(ensureWhyAndHow(`${why}\n${how}\n`)).toEqual([])
    expect(ensureWhyAndHow(`- ${why}\n- ${how}\n`)).toEqual([])
    expect(ensureWhyAndHow(`Why： x\nHow to apply： y\n`)).toEqual([])
  })

  it('warns once per missing line', () => {
    const warnings = ensureWhyAndHow(`${why}\n`)

    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatch(/How to apply/)
    expect(ensureWhyAndHow('nothing here')).toHaveLength(2)
  })

  it('does not count a bare heading as the discipline line', () => {
    expect(ensureWhyAndHow('## Why\n\nno colon form here\n')).toHaveLength(2)
  })
})

describe('ensureKnownScope', () => {
  it('never warns the named scope types', () => {
    for (const scope of ['global', 'domain', 'reference']) {
      expect(ensureKnownScope(scope, [])).toEqual([])
      expect(ensureKnownScope(scope, ['dsh-plugin-obsidian-mem'])).toEqual([])
    }
  })

  it('stays silent when the type is already known', () => {
    expect(ensureKnownScope('obsidian-mem', ['obsidian-mem', 'dsh-plugin-obsidian-mem']))
      .toEqual([])
    expect(ensureKnownScope('obsidian-mem', new Set(['obsidian-mem']))).toEqual([])
  })

  it('warns once, naming the type and the vault\'s established slugs', () => {
    const warnings = ensureKnownScope('obsidian-mem', [
      'dsh-plugin-obsidian-mem',
      'guestwise',
      'global',
    ])

    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain('type "obsidian-mem"')
    expect(warnings[0]).toContain('"dsh-plugin-obsidian-mem"')
    expect(warnings[0]).toContain('"guestwise"')
    // The named scopes are legal everywhere; they are not spelling options.
    expect(warnings[0]).not.toContain('"global"')
    // Slugs list sorted, so the copy is deterministic.
    const warning = warnings[0] ?? ''
    expect(warning.indexOf('"dsh-plugin-obsidian-mem"'))
      .toBeLessThan(warning.indexOf('"guestwise"'))
  })

  it('names the rule when the vault carries no project slug yet', () => {
    const warnings = ensureKnownScope('brand-new-project', ['global', 'domain'])

    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain('type "brand-new-project"')
    expect(warnings[0]).toContain('no live note in this vault carries a project slug yet')
    expect(warnings[0]).toContain('allowed once by design')
    expect(warnings[0]).toContain('global, domain, reference')
  })
})

describe('ensureLinkForm', () => {
  it('returns nothing for a body without links', () => {
    expect(ensureLinkForm('plain prose, [single brackets], and a [text](url) link')).toEqual([])
  })

  it('warns exactly once, naming the count and the targets', () => {
    const warnings = ensureLinkForm('See [[milvus-lane]] and [[dream-orchestrator]].\n')

    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain('2 [[wikilink]]s')
    expect(warnings[0]).toContain('"milvus-lane"')
    expect(warnings[0]).toContain('"dream-orchestrator"')
    // The division of labor is stated in the copy itself.
    expect(warnings[0]).toContain('form only')
    expect(warnings[0]).toContain('memory_audit')
    expect(warnings[0]).toContain('forward stub')
  })

  it('takes the singular form and names the target, not the alias', () => {
    const warnings = ensureLinkForm('See [[milvus-lane|the git lane]].\n')

    expect(warnings[0]).toContain('1 [[wikilink]] targeting "milvus-lane"')
    expect(warnings[0]).not.toContain('the git lane')
  })

  it('counts an embed as a link (the pinned decision)', () => {
    const warnings = ensureLinkForm('Diagram: ![[flow.png]]\n')

    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain('"flow.png"')
  })

  it('names the first targets up to the cap and counts the rest', () => {
    const body = Array.from(
      { length: MAX_LINK_TARGETS_NAMED + 2 },
      (_, i) => `[[target-${i + 1}]]`,
    ).join(' and ')

    const warnings = ensureLinkForm(body)

    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain(`${MAX_LINK_TARGETS_NAMED + 2} [[wikilink]]s`)
    expect(warnings[0]).toContain(`"target-${MAX_LINK_TARGETS_NAMED}"`)
    expect(warnings[0]).toContain('and 2 more')
    expect(warnings[0]).not.toContain(`"target-${MAX_LINK_TARGETS_NAMED + 1}"`)
  })

  it('takes only well-formed links: empty targets and multi-line spans are prose', () => {
    expect(ensureLinkForm('an [[]] and a [[split\nacross]] stay silent')).toEqual([])
  })

  it('is pure: the same body yields the identical warning twice', () => {
    const body = 'links [[one]] and [[two]]\n'

    expect(ensureLinkForm(body)).toEqual(ensureLinkForm(body))
  })
})

describe('wikilinkTargets', () => {
  it('lists targets in reading order, one entry per occurrence', () => {
    expect(wikilinkTargets('see [[milvus-lane]] then [[dream-orchestrator]] and [[milvus-lane]] again'))
      .toEqual(['milvus-lane', 'dream-orchestrator', 'milvus-lane'])
  })

  it('takes the target, never the alias half', () => {
    expect(wikilinkTargets('[[milvus-lane|the git lane]]')).toEqual(['milvus-lane'])
  })

  it('includes embed targets (the pinned decision)', () => {
    expect(wikilinkTargets('Diagram: ![[flow.png]]')).toEqual(['flow.png'])
  })

  it('keeps heading and block anchors inside the target text', () => {
    expect(wikilinkTargets('[[Alpha: one#Section]] and [[Beta#^b12]]')).toEqual([
      'Alpha: one#Section',
      'Beta#^b12',
    ])
  })

  it('skips prose forms: single brackets, markdown links, empty targets, split spans', () => {
    expect(wikilinkTargets('a [single], a [text](url), an [[]], and a [[split\nacross]]')).toEqual([])
  })

  it('returns nothing for a body without links', () => {
    expect(wikilinkTargets('plain prose\n')).toEqual([])
    expect(wikilinkTargets('')).toEqual([])
  })
})

describe('serializeNoteWithRaw', () => {
  it('keeps un-modelled frontmatter keys round-tripped', () => {
    const text = `---
index_title: T
index_description: d
type: global
archive: false
created: 2026-11-01
updated: 2026-11-01
read_count: 1
keywords:
  - alpha
trigger_extensions:
  - .ts
custom_author_key: keep
---
body
`
    const note = parseNote(text)
    const rewritten = serializeNoteWithRaw({
      meta: { ...note.meta, index_title: 'T2' },
      body: note.body,
    }, note.raw)
    const roundTrip = parseNote(rewritten)
    expect(roundTrip.meta.index_title).toBe('T2')
    expect(roundTrip.raw?.keywords).toEqual(['alpha'])
    expect(roundTrip.raw?.trigger_extensions).toEqual(['.ts'])
    expect(roundTrip.raw?.custom_author_key).toBe('keep')
  })

  it('renders the modelled keys in the serializeNote order first', () => {
    const raw = { keywords: 'k', index_title: 'IGNORED', archive: true }
    const text = serializeNoteWithRaw(
      { meta: baseMeta({ index_title: 'Real', last_read_at: '2026-11-03', aliases: ['Real alias'] }), body: 'x' },
      raw,
    )
    const keys = frontmatterKeys(text)
    // aliases renders its block-list entry line right after its key, and
    // the un-modelled keyword rides after the whole modelled block.
    expect(keys).toEqual([
      'index_title',
      'index_description',
      'type',
      'archive',
      'created',
      'updated',
      'last_read_at',
      'read_count',
      'aliases',
      '- Real alias',
      'keywords',
    ])
    // The exact-model-list pin: the modelled prefix is NOTE_FRONTMATTER_KEYS
    // in its one order, aliases the ninth key (TASK-009).
    expect(keys.slice(0, NOTE_FRONTMATTER_KEYS.length)).toEqual([...NOTE_FRONTMATTER_KEYS])
    expect(text).toContain('index_title: Real')
    expect(text).not.toContain('IGNORED')
  })

  it('renders an aliases value once, from the model, not the raw copy (TASK-009)', () => {
    // parseNote keeps the key in raw too; the serializer must not let the
    // raw copy duplicate or replace the modelled rendering.
    const note = parseNote([
      '---',
      'index_title: T',
      'type: global',
      'read_count: 1',
      'aliases:',
      '  - Alias A',
      '---',
      'body',
      '',
    ].join('\n'))
    const rewritten = serializeNoteWithRaw(
      { meta: { ...note.meta, index_title: 'T2' }, body: note.body },
      note.raw,
    )
    expect(rewritten.match(/^aliases:/gm)).toHaveLength(1)
    const roundTrip = parseNote(rewritten)
    expect(roundTrip.meta.aliases).toEqual(['Alias A'])
    expect(roundTrip.meta.index_title).toBe('T2')
  })

  it('equals serializeNote when there is no raw or no extras', () => {
    const note: Note = { meta: baseMeta(), body: 'plain\n' }
    expect(serializeNoteWithRaw(note)).toBe(serializeNote(note))
    expect(serializeNoteWithRaw(note, { read_count: 2 })).toBe(serializeNote(note))
  })
})

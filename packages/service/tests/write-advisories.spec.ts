/**
 * Direct unit specs for the write-advisory module: the ordered four-family
 * fold of writeAdvisoryWarnings and the liveNoteTypes walk gates. The
 * behavior at the applyWrite seam stays pinned in service.spec.ts; these
 * pins exercise the module itself over an in-memory AuditFs.
 * @module dsh-plugin-obsidian-mem/service/tests/write-advisories
 */

import { describe, expect, it } from 'vitest'
import { AUDIT_NOTE_READ_CAP_BYTES, serializeNote } from '../../core/lib/index.js'
import type { NoteMeta } from '../../core/lib/index.js'
import type { AuditFs } from '../src/audit.ts'
import { liveNoteTypes, writeAdvisoryWarnings } from '../src/write-advisories.ts'

const VAULT = '/vault'

/** EmptyAuditFs answers the empty vault: null listDirectory everywhere. */
const emptyFs: AuditFs = {
  exists: () => false,
  stat: () => null,
  readFile: () => null,
  listDirectory: () => null,
}

/**
 * TreeFs models one vault for the walk: dirEntries maps a directory path to
 * its entries, contents maps a file path to its bytes; stat sizes by
 * content length, so read-cap fixtures size through their text.
 * Lookups run through posixKey because the walk builds its paths with
 * node:path join, which is backslash-flavored on win32 runners (TASK-010);
 * the fixture data always stays '/'-spelled.
 */
function posixKey(path: string): string {
  const absolute = path.startsWith('/') || path.startsWith('\\')
  return (absolute ? '/' : '') + path.split(/[\\/]+/).filter((part) => part !== '').join('/')
}

function treeFs(
  dirEntries: Record<string, Array<{ name: string, directory: boolean }>>,
  contents: Record<string, string>,
): AuditFs {
  return {
    exists: (path) => posixKey(path) in contents,
    stat: (path) => posixKey(path) in contents
      ? { sizeBytes: contents[posixKey(path)]!.length, mtimeMs: 0, directory: false, writable: true }
      : null,
    readFile: (path) => contents[posixKey(path)] ?? null,
    listDirectory: (dir) => dirEntries[posixKey(dir)] ?? null,
  }
}

/** TypedNote renders one note carrying one type, as the walk would read it. */
function typedNote(type: string, archive = false): string {
  return serializeNote({
    meta: {
      index_title: 'Seed: a note',
      index_description: 'A seeded note so the vault carries this type.',
      type,
      archive,
      created: '2026-01-05',
      updated: '2026-01-05',
      read_count: 0,
    },
    body: 'Seed.\n\nWhy: fixture scaffolding.\nHow to apply: none.\n',
  })
}

/** Root-listed note files of one fixture, as dirEntries would spell them. */
function rootFiles(...names: string[]): Record<string, Array<{ name: string, directory: boolean }>> {
  return {
    [VAULT]: names.map((name) => ({ name, directory: false })),
  }
}

/** AdvisoryMeta: one valid meta; each pin overrides only what it provokes. */
function advisoryMeta(over: Partial<NoteMeta> = {}): NoteMeta {
  return {
    index_title: 'Topic: decision',
    index_description: 'The one-line recall hook naming the scenario.',
    type: 'reference',
    archive: false,
    created: '2026-01-05',
    updated: '2026-01-05',
    read_count: 0,
    ...over,
  }
}

/** CleanBody carries both discipline lines and no wikilink. */
const CLEAN_BODY = 'Decided.\n\nWhy: the module owns the fold.\nHow to apply: read the result.\n'

describe('writeAdvisoryWarnings', () => {
  it('folds the four advisory families in the pinned order', () => {
    const warnings = writeAdvisoryWarnings(
      advisoryMeta({
        index_title: 'Topic: scenario',
        index_description: 'Topic: scenario restated at length inside the description',
        type: 'brand-new-project',
      }),
      'Loose prose with one [[link-target]] mention.\n',
      VAULT,
      emptyFs,
    )
    // Validation, why/how, type-scope, link-form: the order every
    // applyWrite success value has always rendered.
    expect(warnings).toEqual([
      expect.stringContaining('index_description repeats its index_title'),
      expect.stringContaining('body lacks a "Why:" line'),
      expect.stringContaining('body lacks a "How to apply:" line'),
      expect.stringContaining('type "brand-new-project" is neither a named scope'),
      expect.stringContaining('body contains 1 [[wikilink]] targeting "link-target"'),
    ])
  })

  it('emits the Why:/How to apply: pair for a body missing both lines', () => {
    expect(writeAdvisoryWarnings(advisoryMeta(), 'Just prose.\n', VAULT, emptyFs)).toEqual([
      'body lacks a "Why:" line; state why this memory exists',
      'body lacks a "How to apply:" line; state how to use it',
    ])
  })

  it('emits one link-form warning naming the [[Target]] mention', () => {
    const warnings = writeAdvisoryWarnings(
      advisoryMeta(),
      `${CLEAN_BODY}\nSee [[Target Page]].\n`,
      VAULT,
      emptyFs,
    )
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain('body contains 1 [[wikilink]] targeting "Target Page"')
  })

  it('answers [] for clean meta, discipline lines, and a slug the vault already carries', () => {
    const known = writeAdvisoryWarnings(
      advisoryMeta({ type: 'alpha-project' }),
      CLEAN_BODY,
      VAULT,
      treeFs(rootFiles('a-note.md'), { [`${VAULT}/a-note.md`]: typedNote('alpha-project') }),
    )
    expect(known).toEqual([])
  })

  it('never consults the vault for a named scope', () => {
    const throwingFs: AuditFs = {
      ...emptyFs,
      listDirectory: () => {
        throw new Error('the known-set walk must not run for a named scope')
      },
    }
    expect(writeAdvisoryWarnings(advisoryMeta({ type: 'global' }), CLEAN_BODY, VAULT, throwingFs))
      .toEqual([])
  })
})

describe('liveNoteTypes', () => {
  it('returns live types and excludes an archived note\'s legacy type', () => {
    const fs = treeFs(rootFiles('live.md', 'retired.md'), {
      [`${VAULT}/live.md`]: typedNote('alpha-project'),
      [`${VAULT}/retired.md`]: typedNote('feedback', true),
    })
    expect(liveNoteTypes(VAULT, fs)).toEqual(['alpha-project'])
  })

  it('skips dot-directories and reserved non-indexed names', () => {
    const fs = treeFs(
      {
        [VAULT]: [
          { name: 'live.md', directory: false },
          { name: 'DREAMS.md', directory: false },
          { name: 'old_history.md', directory: false },
          { name: '.obsidian-mem', directory: true },
        ],
        // The dot dir DOES hold a note: its absence from the answer proves
        // the walk never descended.
        [`${VAULT}/.obsidian-mem`]: [{ name: 'hidden.md', directory: false }],
      },
      {
        [`${VAULT}/live.md`]: typedNote('alpha-project'),
        [`${VAULT}/DREAMS.md`]: typedNote('dreams-type'),
        [`${VAULT}/old_history.md`]: typedNote('history-type'),
        [`${VAULT}/.obsidian-mem/hidden.md`]: typedNote('hidden-type'),
      },
    )
    expect(liveNoteTypes(VAULT, fs)).toEqual(['alpha-project'])
  })

  it('skips a note past the read cap without opening it; a note AT the cap stays in scope', () => {
    const base = typedNote('atcap-project')
    const atCap = `${base}${'y'.repeat(AUDIT_NOTE_READ_CAP_BYTES - base.length)}`
    const huge = `${typedNote('huge-project')}\n${'x'.repeat(AUDIT_NOTE_READ_CAP_BYTES)}`
    const fs = treeFs(rootFiles('live.md', 'atcap.md', 'huge.md'), {
      [`${VAULT}/live.md`]: typedNote('alpha-project'),
      [`${VAULT}/atcap.md`]: atCap,
      [`${VAULT}/huge.md`]: huge,
    })
    // Sizes come from content length (treeFs stat): huge exceeds the cap
    // and contributes nothing; atCap is exactly at it (strict > keeps it).
    expect(liveNoteTypes(VAULT, fs)).toEqual(['alpha-project', 'atcap-project'])
  })

  it('skips a malformed note without throwing', () => {
    const fs = treeFs(rootFiles('live.md', 'broken.md'), {
      [`${VAULT}/live.md`]: typedNote('alpha-project'),
      [`${VAULT}/broken.md`]: '---\nindex_title: [unclosed\nbad: : :\ntype: some-project\n---\nbody\n',
    })
    expect(liveNoteTypes(VAULT, fs)).toEqual(['alpha-project'])
  })
})

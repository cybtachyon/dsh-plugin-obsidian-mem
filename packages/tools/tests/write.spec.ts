/**
 * memory_write behavior spec over a real temp vault tree plus a fake
 * seam: the guard ladder (in-vault containment, reserved files,
 * read-only refusal, non-note paths, read-before-write staleness with
 * the on-disk content-hash re-check, the
 * brand-new path exemption, read-only refusal), core validateMeta as a
 * refusal value with discipline warnings on success, the type-scope
 * advisory (off-known project slug warns once naming the vault's live
 * slugs, established slugs and named scopes stay silent, archived types
 * do not excuse a write), the link-form advisory (exactly one
 * [[wikilink]] warning per write naming the count and targets, resolution
 * never judged here, idempotent on a rewrite), title-slugged naming
 * with collision suffixes for new notes plus the rule for which directory
 * a path target names, the TASK-011 intents target (a shared vault's root
 * .INTENTS.md lands the verbatim body whole-file with the meta params
 * unused; read-only vaults refuse it, nested copies stay reserved, and a
 * note target still needs all three meta params), and the frontmatter
 * round-trip of what actually lands on disk.
 */

import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { contentHash, INTENTS_FILE, parseNote, serializeNote } from '../../core/lib/index.js'
import { createWriteTool, executeWrite, renderWrite } from '../src/index.ts'
import type { WriteValue } from '../src/index.ts'
import { createFakeService, makeTempTree, matchesOutput, vaultEntries } from './testkit.ts'
import type { FakeMemoryService } from './testkit.ts'

const NOTICE = 'Default vault ready at /home/tester/.dsh/obsidian-mem.'

const existingText = serializeNote({
  meta: {
    index_title: 'Deploys: Legacy host',
    index_description: 'Old API host before the move.',
    type: 'global',
    archive: true,
    created: '2026-01-05',
    updated: '2026-01-05',
    last_read_at: '2026-02-01',
    read_count: 7,
  },
  body: '# Legacy host\n\n**Why:** history.\n**How to apply:** cite it.',
})

function localToday(): string {
  const now = new Date()
  const month = `${now.getMonth() + 1}`.padStart(2, '0')
  const day = `${now.getDate()}`.padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

let tree: { root: string, cleanup: () => void }
let sharedRoot: string
let readOnlyRoot: string
let existingPath: string
let service: FakeMemoryService

beforeEach(() => {
  tree = makeTempTree({
    'vaults/shared/legacy-host.md': existingText,
    // Keeps the plain notes/ subdirectory on disk for the dir-target test.
    'vaults/shared/notes/seed.md': existingText,
    'vaults/ro/quiet.md': existingText,
  })
  sharedRoot = join(tree.root, 'vaults', 'shared')
  readOnlyRoot = join(tree.root, 'vaults', 'ro')
  existingPath = join(sharedRoot, 'legacy-host.md')
  service = createFakeService({
    vaults: vaultEntries(
      { path: sharedRoot, mode: 'shared' },
      { path: readOnlyRoot, mode: 'read-only' },
    ),
    notice: NOTICE,
  })
})

afterEach(() => {
  tree.cleanup()
})

/** Seed the read registry with the CURRENT bytes, as memory_read would. */
function seedReadRecord(path: string): void {
  service.records.set(path, {
    contentHash: contentHash(readFileSync(path, 'utf8')),
    mtimeMs: 0,
    at: Date.now(),
  })
}

function write(args: Record<string, unknown>): Promise<WriteValue> {
  return executeWrite(service, {
    index_title: 'Deploys: Friday releases',
    index_description: 'Open before any Friday deploy: the two checks that caught the last incident.',
    type: 'global',
    contents: 'Steps.\n\nWhy: last incident.\nHow to apply: run both checks.',
    ...args,
  }) as Promise<WriteValue>
}

function onDisk(path: string): ReturnType<typeof parseNote> {
  return parseNote(readFileSync(path, 'utf8'))
}

describe('memory_write guards', () => {
  it('refuses paths outside the note tree, listing shared vault roots', async () => {
    const outside = await write({ path: join(tree.root, 'notes', 'a.md') })
    expect(outside.kind).toBe('outside_notes')
    if (outside.kind !== 'outside_notes') return
    expect(outside.shared_vault_roots).toEqual([sharedRoot])
    expect(matchesOutput(createWriteTool(service), outside)).toEqual([])

    // A dot path inside the vault is outside the note tree (the bare root
    // is NOT this shape any more: TASK-010 accepts it, pinned in the
    // success paths below).
    const dotDir = await write({ path: join(sharedRoot, '.scratch', 'a.md') })
    expect(dotDir.kind).toBe('outside_notes')
  })

  it('answers read_only_vault for the bare root of a read-only vault (TASK-010)', async () => {
    // The read-only refusal (guard 3) wins before the root-directory rule.
    const value = await write({ path: readOnlyRoot })
    expect(value.kind).toBe('read_only_vault')
    if (value.kind !== 'read_only_vault') return
    expect(value.vault).toBe(readOnlyRoot)
    expect(matchesOutput(createWriteTool(service), value)).toEqual([])
    expect(service.writeRequests).toEqual([])
  })

  it('refuses plugin-internal paths naming why', async () => {
    const inPluginDir = await write({ path: join(sharedRoot, '.obsidian-mem', 'stray.md') })
    expect(inPluginDir.kind).toBe('outside_notes')
    if (inPluginDir.kind !== 'outside_notes') return
    expect(inPluginDir.message).toContain('plugin-internal .obsidian-mem/ directory')
    expect(inPluginDir.shared_vault_roots).toEqual([sharedRoot])
    expect(matchesOutput(createWriteTool(service), inPluginDir)).toEqual([])
    expect(service.writeRequests).toEqual([])
  })

  it('refuses read-only vault targets by name', async () => {
    const value = await write({ path: join(readOnlyRoot, 'new-note.md') })
    expect(value.kind).toBe('read_only_vault')
    if (value.kind !== 'read_only_vault') return
    expect(value.vault).toBe(readOnlyRoot)
    expect(matchesOutput(createWriteTool(service), value)).toEqual([])
    expect(service.writeRequests).toEqual([])
  })

  it('answers reserved_file for reserved protocol files in the vault', async () => {
    const dreams = await write({ path: join(sharedRoot, 'DREAMS.md') })
    expect(dreams.kind).toBe('reserved_file')
    if (dreams.kind !== 'reserved_file') return
    expect(dreams.message).toContain('reserved vault file')
    expect(matchesOutput(createWriteTool(service), dreams)).toEqual([])
    const history = await write({ path: join(sharedRoot, 'topic_history.md') })
    expect(history.kind).toBe('reserved_file')
    expect(service.writeRequests).toEqual([])
  })

  it('refuses to overwrite a file this session never read', async () => {
    const value = await write({ path: existingPath })
    expect(value.kind).toBe('read_required')
    if (value.kind !== 'read_required') return
    expect(value.message).toContain('memory_read')
    expect(matchesOutput(createWriteTool(service), value)).toEqual([])
    expect(service.writeRequests).toEqual([])
  })

  it('refuses when the bytes changed since the recorded read', async () => {
    seedReadRecord(existingPath)
    // A human edits the note after the model's memory_read.
    appendFileSync(existingPath, '\nHuman edit.\n')

    const value = await write({ path: existingPath, contents: 'Overwrite.' })
    expect(value.kind).toBe('stale')
    if (value.kind !== 'stale') return
    expect(value.message).toContain('changed on disk')
    expect(value.message).toContain('memory_read')
    expect(matchesOutput(createWriteTool(service), value)).toEqual([])
    expect(service.writeRequests).toEqual([])
  })

  it('exempts brand-new paths from read-before-write', async () => {
    const value = await write({ path: join(sharedRoot, 'fresh', 'whatever.md') })
    expect(value.kind).toBe('written')
    expect(service.writeRequests).toHaveLength(1)
  })

  it('refuses frontmatter contract violations with core validateMeta errors', async () => {
    const value = await write({
      path: join(sharedRoot, 'a.md'),
      index_title: 'Same text',
      index_description: 'Same text',
      type: 'Not A Slug!',
    })
    expect(value.kind).toBe('invalid_meta')
    if (value.kind !== 'invalid_meta') return
    expect(value.errors.join('\n')).toContain('index_description')
    expect(value.errors.join('\n')).toContain('type')
    expect(matchesOutput(createWriteTool(service), value)).toEqual([])
    expect(service.writeRequests).toEqual([])
  })

  it('refuses malformed aliases instead of silently dropping them (TASK-009)', async () => {
    const notAList = await write({ path: join(sharedRoot, 'a.md'), aliases: 'Alias One' })
    expect(notAList.kind).toBe('invalid_meta')
    if (notAList.kind !== 'invalid_meta') return
    expect(notAList.errors.join('\n')).toContain('aliases')

    const blankEntry = await write({ path: join(sharedRoot, 'b.md'), aliases: ['ok', '  '] })
    expect(blankEntry.kind).toBe('invalid_meta')
    expect(service.writeRequests).toEqual([])
  })
})

describe('memory_write intents target (TASK-011)', () => {
  const intentsBody = '# Memory intents\n\n## who\n\nPeople, tools, and services a memory involves.\n'

  it('lands a shared-vault root .INTENTS.md verbatim with no frontmatter', async () => {
    const target = join(sharedRoot, INTENTS_FILE)
    // Meta params ride the default helper and must be IGNORED: no
    // frontmatter, no slug rename, the body bytes are the whole file.
    const value = await write({ path: target, contents: intentsBody })
    expect(value.kind).toBe('written')
    if (value.kind !== 'written') return
    expect(value.path).toBe(target)
    expect(value.vault).toBe(sharedRoot)
    expect(value.created).toBe(true)
    expect(value.warnings).toEqual([])
    const landed = readFileSync(target, 'utf8')
    expect(landed).toBe(intentsBody)
    expect(landed.startsWith('---')).toBe(false)
    expect(matchesOutput(createWriteTool(service), value)).toEqual([])
    expect(service.intentsRequests).toHaveLength(1)
    expect(service.writeRequests).toEqual([])

    // A rewrite replaces the whole file verbatim and still needs no
    // prior memory_read (memory_read cannot even open reserved files).
    const merged = `${intentsBody}\n## why\n\nMotivations behind a decision.\n`
    const again = await write({ path: target, contents: merged })
    expect(again.kind).toBe('written')
    if (again.kind !== 'written') return
    expect(again.created).toBe(false)
    expect(readFileSync(target, 'utf8')).toBe(merged)
  })

  it('refuses a read-only vault .INTENTS.md with read_only_vault', async () => {
    // The intents name never reaches the reserved refusal for a read-only
    // vault: the read-only guard wins.
    const value = await write({ path: join(readOnlyRoot, INTENTS_FILE), contents: intentsBody })
    expect(value.kind).toBe('read_only_vault')
    if (value.kind !== 'read_only_vault') return
    expect(value.vault).toBe(readOnlyRoot)
    expect(matchesOutput(createWriteTool(service), value)).toEqual([])
    expect(service.intentsRequests).toEqual([])
    expect(existsSync(join(readOnlyRoot, INTENTS_FILE))).toBe(false)
  })

  it('still refuses a nested .INTENTS.md as a reserved file', async () => {
    // The file belongs at the vault root; a nested copy keeps the
    // reserved-file refusal (guard 2 unchanged for this shape).
    const value = await write({ path: join(sharedRoot, 'notes', INTENTS_FILE), contents: intentsBody })
    expect(value.kind).toBe('reserved_file')
    if (value.kind !== 'reserved_file') return
    expect(value.message).toContain('reserved vault file')
    expect(matchesOutput(createWriteTool(service), value)).toEqual([])
    expect(service.intentsRequests).toEqual([])
    expect(existsSync(join(sharedRoot, 'notes', INTENTS_FILE))).toBe(false)
  })

  it('needs no meta params for the intents target', async () => {
    // Q7: `required` shrank to path + contents; the intents branch never
    // reads the meta params, so a bare call writes.
    const target = join(sharedRoot, INTENTS_FILE)
    const value = await executeWrite(service, { path: target, contents: intentsBody })
    expect(value.kind).toBe('written')
    if (value.kind !== 'written') return
    expect(value.path).toBe(target)
    expect(readFileSync(target, 'utf8')).toBe(intentsBody)
    expect(matchesOutput(createWriteTool(service), value)).toEqual([])
  })

  it('still requires the meta params for a note target', async () => {
    // The schema shrink did not loosen notes: the execute-side guard
    // refuses naming each missing param.
    const none = await executeWrite(service, {
      path: join(sharedRoot, 'plain-note.md'),
      contents: 'A note body.\n\nWhy: pin the contract.\nHow to apply: none.\n',
    })
    expect(none.kind).toBe('invalid_meta')
    if (none.kind !== 'invalid_meta') return
    const joined = none.errors.join('\n')
    expect(joined).toContain('index_title')
    expect(joined).toContain('index_description')
    expect(joined).toContain('type')
    expect(matchesOutput(createWriteTool(service), none)).toEqual([])
    expect(service.writeRequests).toEqual([])

    const oneMissing = await executeWrite(service, {
      path: join(sharedRoot, 'plain-note.md'),
      index_title: 'Pins: Note contract',
      type: 'global',
      contents: 'A note body.\n\nWhy: pin the contract.\nHow to apply: none.\n',
    })
    expect(oneMissing.kind).toBe('invalid_meta')
    if (oneMissing.kind !== 'invalid_meta') return
    expect(oneMissing.errors).toHaveLength(1)
    expect(oneMissing.errors[0]).toContain('index_description')
    expect(service.writeRequests).toEqual([])
  })
})

describe('memory_write success paths', () => {
  it('names a new note from its title and returns the final path', async () => {
    const value = await write({ path: join(sharedRoot, 'draft-scratch.md') })
    expect(value.kind).toBe('written')
    if (value.kind !== 'written') return
    expect(value.path).toBe(join(sharedRoot, 'deploys-friday-releases.md'))
    expect(value.created).toBe(true)
    expect(value.vault).toBe(sharedRoot)
    expect(value.write_through).toBe('queued')
    expect(value.warnings).toEqual([])
    expect(value.notice).toBe(NOTICE)
    expect(matchesOutput(createWriteTool(service), value)).toEqual([])

    const note = onDisk(value.path)
    expect(note.meta.index_title).toBe('Deploys: Friday releases')
    expect(note.meta.type).toBe('global')
    expect(note.meta.archive).toBe(false)
    expect(note.meta.created).toBe(localToday())
    expect(note.meta.updated).toBe(localToday())
    expect(note.meta.read_count).toBe(0)
    // A new note starts with no aliases (TASK-009).
    expect(note.meta.aliases).toBeUndefined()
    expect(note.body).toContain('How to apply:')
  })

  it('treats a directory target as a new note slugged INTO that directory', async () => {
    // The documented new-note contract: path may be a plain note
    // subdirectory itself. The dir exists on disk yet must not trip
    // read-before-write.
    const value = await write({ path: join(sharedRoot, 'notes') + '/' })
    expect(value.kind).toBe('written')
    if (value.kind !== 'written') return
    expect(value.path).toBe(join(sharedRoot, 'notes', 'deploys-friday-releases.md'))
    expect(value.created).toBe(true)
    expect(matchesOutput(createWriteTool(service), value)).toEqual([])
  })

  it('slugs an existing directory target without a trailing separator INTO it', async () => {
    const value = await write({ path: join(sharedRoot, 'notes') })
    expect(value.kind).toBe('written')
    if (value.kind !== 'written') return
    expect(value.path).toBe(join(sharedRoot, 'notes', 'deploys-friday-releases.md'))
    expect(matchesOutput(createWriteTool(service), value)).toEqual([])
  })

  it('accepts the bare shared-vault root as the new-note directory (TASK-010)', async () => {
    // The root IS the note root: with and without the trailing separator
    // the slug-named note lands directly in the vault root. No read record
    // is required (a directory target is a new note, guard 5).
    const bare = await write({ path: sharedRoot })
    expect(bare.kind).toBe('written')
    if (bare.kind !== 'written') return
    expect(bare.path).toBe(join(sharedRoot, 'deploys-friday-releases.md'))
    expect(bare.created).toBe(true)
    expect(existsSync(bare.path)).toBe(true)
    expect(matchesOutput(createWriteTool(service), bare)).toEqual([])

    const slashed = await write({ path: `${sharedRoot}/` })
    expect(slashed.kind).toBe('written')
    if (slashed.kind !== 'written') return
    expect(slashed.path).toBe(join(sharedRoot, 'deploys-friday-releases-2.md'))
    expect(existsSync(slashed.path)).toBe(true)
    expect(matchesOutput(createWriteTool(service), slashed)).toEqual([])
  })

  it('slugs a missing-directory target INTO the directory it names', async () => {
    // The path supplies the directory even when it does not exist yet; the
    // write creates it. The bench hit the old parent-of-the-directory slip.
    const missingDir = join(sharedRoot, 'plans')
    expect(existsSync(missingDir)).toBe(false)

    const value = await write({ path: missingDir })
    expect(value.kind).toBe('written')
    if (value.kind !== 'written') return
    expect(value.path).toBe(join(missingDir, 'deploys-friday-releases.md'))
    expect(existsSync(value.path)).toBe(true)
    expect(matchesOutput(createWriteTool(service), value)).toEqual([])
  })

  it('slugs a trailing-separator missing-directory target the same way', async () => {
    const missingDir = join(sharedRoot, 'plans')
    const value = await write({ path: `${missingDir}/` })
    expect(value.kind).toBe('written')
    if (value.kind !== 'written') return
    expect(value.path).toBe(join(missingDir, 'deploys-friday-releases.md'))
    expect(existsSync(value.path)).toBe(true)
    expect(matchesOutput(createWriteTool(service), value)).toEqual([])
  })

  it('keeps a .md basename target landing inside its missing parent directory', async () => {
    // The "pass a file inside the new directory" spelling stays valid.
    const value = await write({ path: join(sharedRoot, 'plans', 'draft-note.md') })
    expect(value.kind).toBe('written')
    if (value.kind !== 'written') return
    expect(value.path).toBe(join(sharedRoot, 'plans', 'deploys-friday-releases.md'))
    expect(existsSync(value.path)).toBe(true)
    expect(matchesOutput(createWriteTool(service), value)).toEqual([])
  })

  it('collision-suffixes a new note whose slug is already taken', async () => {
    // The slug exists as a different note; the write must not clobber it.
    const takenPath = join(sharedRoot, 'deploys-friday-releases.md')
    writeFileSync(takenPath, '# occupied\n')

    const value = await write({ path: join(sharedRoot, 'untitled.md') })
    expect(value.kind).toBe('written')
    if (value.kind !== 'written') return
    expect(value.path).toBe(join(sharedRoot, 'deploys-friday-releases-2.md'))
    expect(onDisk(takenPath).body).toContain('occupied')
  })

  it('updates a read note in place, preserving created/archive/stats', async () => {
    seedReadRecord(existingPath)
    const value = await write({
      path: existingPath,
      index_title: 'Deploys: Legacy host',
      index_description: 'Old API host before the move.',
      type: 'global',
      contents: '# Legacy host\n\n**Why:** history kept.\n**How to apply:** cite it.\n',
    })
    expect(value.kind).toBe('written')
    if (value.kind !== 'written') return
    expect(value.path).toBe(existingPath)
    expect(value.created).toBe(false)
    expect(value.warnings).toEqual([])

    const note = onDisk(existingPath)
    expect(note.meta.created).toBe('2026-01-05')
    expect(note.meta.updated).toBe(localToday())
    expect(note.meta.archive).toBe(true)
    expect(note.meta.read_count).toBe(7)
    expect(note.meta.last_read_at).toBe('2026-02-01')
    expect(note.body).toContain('history kept')
  })

  it('lets an explicit archive flag override the stored state', async () => {
    seedReadRecord(existingPath)
    const value = await write({
      path: existingPath,
      index_title: 'Deploys: Legacy host',
      index_description: 'Old API host before the move.',
      type: 'global',
      archive: false,
      contents: '# Legacy host\n\nWhy: revived.\nHow to apply: use again.\n',
    })
    expect(value.kind).toBe('written')
    expect(onDisk(existingPath).meta.archive).toBe(false)
  })

  it('authors aliases when given and preserves them when omitted (TASK-009)', async () => {
    // Given: the value is authored, each entry trimmed.
    const written = await write({ path: join(sharedRoot, 'aliased.md'), aliases: [' Friday deploys ', 'release-checks'] })
    expect(written.kind).toBe('written')
    if (written.kind !== 'written') return
    expect(onDisk(written.path).meta.aliases).toEqual(['Friday deploys', 'release-checks'])

    // Omitted on an update: a body-only rewrite keeps the stored list.
    seedReadRecord(written.path)
    const kept = await write({
      path: written.path,
      index_title: 'Deploys: Friday releases',
      index_description: 'Open before any Friday deploy: refreshed hook.',
      type: 'global',
      contents: 'Steps refreshed.\n\nWhy: last incident.\nHow to apply: run both checks.',
    })
    expect(kept.kind).toBe('written')
    expect(onDisk(written.path).meta.aliases).toEqual(['Friday deploys', 'release-checks'])

    // Given again: the value re-authors, and the empty list clears the key.
    seedReadRecord(written.path)
    const cleared = await write({
      path: written.path,
      index_title: 'Deploys: Friday releases',
      index_description: 'Open before any Friday deploy: refreshed hook.',
      type: 'global',
      aliases: [],
      contents: 'Steps refreshed.\n\nWhy: last incident.\nHow to apply: run both checks.',
    })
    expect(cleared.kind).toBe('written')
    expect(onDisk(written.path).meta.aliases).toBeUndefined()
  })

  it('returns discipline warnings without rejecting the note', async () => {
    const value = await write({
      path: join(sharedRoot, 'loose.md'),
      index_title: 'Deploys: Friday releases',
      index_description: 'Deploys: Friday releases notes collected over time about checklists and steps.',
      contents: 'Just some loose prose with no discipline lines.',
    })
    expect(value.kind).toBe('written')
    if (value.kind !== 'written') return
    expect(value.warnings.join('\n')).toContain('index_description')
    expect(value.warnings.join('\n')).toContain('Why')
    expect(value.warnings.join('\n')).toContain('How to apply')
  })
})

describe('memory_write type-scope advisory', () => {
  /** One live (or archived) note carrying one type, seeded at the vault root. */
  function seedTypedNote(name: string, type: string, archive = false): void {
    writeFileSync(join(sharedRoot, name), serializeNote({
      meta: {
        index_title: `Seed: ${name}`,
        index_description: 'A seeded note so the vault carries this type.',
        type,
        archive,
        created: '2026-01-05',
        updated: '2026-01-05',
        read_count: 0,
      },
      body: 'Seed.\n\nWhy: fixture scaffolding.\nHow to apply: none.\n',
    }), 'utf8')
  }

  it('warns an off-known slug, naming the vault\'s established slugs', async () => {
    seedTypedNote('a-note.md', 'dsh-plugin-obsidian-mem')
    seedTypedNote('b-note.md', 'dsh-plugin-obsidian-mem')

    const value = await write({ path: join(sharedRoot, 'off.md'), type: 'obsidian-mem' })
    expect(value.kind).toBe('written')
    if (value.kind !== 'written') return
    expect(value.warnings).toHaveLength(1)
    expect(value.warnings[0]).toContain('type "obsidian-mem"')
    expect(value.warnings[0]).toContain('"dsh-plugin-obsidian-mem"')
    expect(matchesOutput(createWriteTool(service), value)).toEqual([])
  })

  it('does not warn a write of the vault\'s established slug', async () => {
    seedTypedNote('a-note.md', 'dsh-plugin-obsidian-mem')

    const value = await write({ path: join(sharedRoot, 'same.md'), type: 'dsh-plugin-obsidian-mem' })
    expect(value.kind).toBe('written')
    if (value.kind !== 'written') return
    expect(value.warnings).toEqual([])
  })

  it('warns a brand-new slug once, then goes silent once a note carries it', async () => {
    const first = await write({ path: join(sharedRoot, 'first.md'), type: 'brand-new-project' })
    expect(first.kind).toBe('written')
    if (first.kind !== 'written') return
    expect(first.warnings).toHaveLength(1)
    expect(first.warnings[0]).toContain('type "brand-new-project"')

    // The first note has landed on disk (the fake applies it), so the
    // second write of the same spelling is a repeat, not a new split.
    expect(existsSync(first.path)).toBe(true)
    const second = await write({ path: join(sharedRoot, 'second.md'), type: 'brand-new-project' })
    expect(second.kind).toBe('written')
    if (second.kind !== 'written') return
    expect(second.warnings).toEqual([])
  })

  it('never warns the named scope types', async () => {
    seedTypedNote('a-note.md', 'dsh-plugin-obsidian-mem')
    for (const type of ['global', 'domain', 'reference']) {
      const value = await write({ path: join(sharedRoot, `scope-${type}.md`), type })
      expect(value.kind).toBe('written')
      if (value.kind !== 'written') return
      expect(value.warnings).toEqual([])
    }
  })

  it('does not excuse a write with an archived note\'s legacy type', async () => {
    // The vault's only `feedback` note is retired: its spelling must not
    // legitimize a new write (the archived-exclusion decision, pinned).
    seedTypedNote('retired.md', 'feedback', true)

    const value = await write({ path: join(sharedRoot, 'again.md'), type: 'feedback' })
    expect(value.kind).toBe('written')
    if (value.kind !== 'written') return
    expect(value.warnings).toHaveLength(1)
    expect(value.warnings[0]).toContain('type "feedback"')
  })

  it('keeps every rejection path unchanged around the advisory', async () => {
    // An illegal type stays an invalid_meta refusal; the advisory (which
    // only rides the written value) never turns it into a warning.
    const invalid = await write({ path: join(sharedRoot, 'a.md'), type: 'Not A Slug!' })
    expect(invalid.kind).toBe('invalid_meta')
    expect(service.writeRequests).toEqual([])

    // A valid off-known slug still meets the guard ladder first: a
    // read-only vault stays a read_only_vault refusal.
    const readOnly = await write({ path: join(readOnlyRoot, 'off-slug.md'), type: 'brand-new-project' })
    expect(readOnly.kind).toBe('read_only_vault')
  })
})

describe('memory_write link-form advisory', () => {
  // Bodies carry the Why:/How to apply: lines so the link advisory is the
  // only warning in play; type stays the default named scope.
  it('writes a linked body with exactly one warning naming count and targets', async () => {
    const value = await write({
      path: join(sharedRoot, 'lane.md'),
      contents: 'Lanes.\n\nWhy: pin the lane.\nHow to apply: cite the notes.\nSee [[milvus-lane]] and [[dream-orchestrator]].\n',
    })
    expect(value.kind).toBe('written')
    if (value.kind !== 'written') return
    expect(value.warnings).toHaveLength(1)
    expect(value.warnings[0]).toContain('2 [[wikilink]]s')
    expect(value.warnings[0]).toContain('"milvus-lane"')
    expect(value.warnings[0]).toContain('"dream-orchestrator"')
    expect(matchesOutput(createWriteTool(service), value)).toEqual([])
  })

  it('writes a link-free body with no warning', async () => {
    const value = await write({
      path: join(sharedRoot, 'plain.md'),
      contents: 'Plain.\n\nWhy: no links here.\nHow to apply: none.\n',
    })
    expect(value.kind).toBe('written')
    if (value.kind !== 'written') return
    expect(value.warnings).toEqual([])
  })

  it('counts the alias form by its target', async () => {
    const value = await write({
      path: join(sharedRoot, 'alias.md'),
      contents: 'Alias.\n\nWhy: spell the target.\nHow to apply: open the note.\nSee [[milvus-lane|the git lane]].\n',
    })
    expect(value.kind).toBe('written')
    if (value.kind !== 'written') return
    expect(value.warnings).toHaveLength(1)
    expect(value.warnings[0]).toContain('targeting "milvus-lane"')
    expect(value.warnings[0]).not.toContain('the git lane')
  })

  it('re-writing the identical links yields the same single warning, no escalation', async () => {
    const body = 'Lane notes.\n\nWhy: pin the lane.\nHow to apply: cite [[milvus-lane]] each time.\n'
    const first = await write({ path: join(sharedRoot, 'lane.md'), contents: body })
    expect(first.kind).toBe('written')
    if (first.kind !== 'written') return
    expect(first.warnings).toHaveLength(1)
    expect(first.warnings[0]).toContain('1 [[wikilink]] targeting "milvus-lane"')

    // The rewrite re-reads the just-written bytes, as the tool contract
    // requires; the identical body must not grow the advisory.
    seedReadRecord(first.path)
    const second = await write({ path: first.path, contents: body })
    expect(second.kind).toBe('written')
    if (second.kind !== 'written') return
    expect(second.created).toBe(false)
    expect(second.warnings).toEqual(first.warnings)
  })

  it('renders inside the existing Warnings: block', async () => {
    const value = await write({
      path: join(sharedRoot, 'shown.md'),
      contents: 'Shown.\n\nWhy: cross-reference.\nHow to apply: open the targets.\nSee [[alpha]] and [[beta]].\n',
    })
    const text = renderWrite(value)
    expect(text).toContain('Warnings:')
    expect(text).toContain('- body contains 2 [[wikilink]]s targeting "alpha", "beta"')
  })
})

describe('memory_write rendering', () => {
  it('renders the written line plus warnings', async () => {
    const value = await write({
      path: join(sharedRoot, 'loose.md'),
      index_title: 'Deploys: Friday releases',
      index_description: 'Deploys: Friday releases collected over the whole quarter for checklists.',
      contents: 'Loose prose.',
    })
    const text = renderTool(value)
    expect(text).toContain('Created memory note:')
    expect(text).toContain('deploys-friday-releases.md')
    expect(text).toContain('Warnings:')
  })

  it('renders refusals from their messages and errors', async () => {
    const staleText = renderTool({
      kind: 'stale',
      path: '/v/notes/a.md',
      message: '/v/notes/a.md changed on disk after your last memory_read.',
    })
    expect(staleText).toContain('changed on disk')

    const invalidText = renderTool({
      kind: 'invalid_meta',
      path: '/v/notes/a.md',
      errors: ['index_title is required'],
    })
    expect(invalidText).toContain('the frontmatter needs fixing')
    expect(invalidText).toContain('- index_title is required')
  })

  it('prepends the provisioning notice once', async () => {
    const first = await write({ path: join(sharedRoot, 'a.md') })
    expect(renderTool(first).startsWith(`${NOTICE}\n\n`)).toBe(true)
    const second = await write({ path: join(sharedRoot, 'b.md') })
    expect(renderTool(second).includes(NOTICE)).toBe(false)
  })

  function renderTool(value: WriteValue): string {
    return renderWrite(value)
  }
})

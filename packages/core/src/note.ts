/**
 * Models the memory-note Markdown format: NoteMeta frontmatter fields,
 * tolerant parsing, stable-order serialization, meta validation split into
 * errors versus warnings, title-to-filename slugs, archive detection, the
 * Why:/How to apply: body discipline warnings, the project-slug scope
 * advisory, the [[wikilink]] target extraction, and the [[wikilink]] form
 * advisory built on it.
 *
 * Pure text transforms over gray-matter; no fs, no env, no @deepseek-ai
 * imports. Notes are files only through their callers.
 * @module dsh-plugin-obsidian-mem/core/note
 */

import matter from 'gray-matter'
import { isNamedScope, isScopeType, SCOPE_GLOBAL, SCOPE_TYPES } from './constants.js'

/** A registered memory: frontmatter meta plus Markdown body. */
export interface Note {
  meta: NoteMeta
  body: string
  /**
   * Raw frontmatter record including the keys NoteMeta does not model
   * (keywords, trigger_extensions, trigger_frameworks); trigger extraction
   * reads the overrides from here. Absent on hand-built Note objects.
   */
  raw?: Record<string, unknown>
}

/**
 * NoteMeta is the frontmatter contract every indexed note carries.
 * index_title follows the "Topic: Scenario" discipline; index_description
 * is the recall hook that decides whether to open the note; type is a named
 * scope or a project slug; archive retires the note from search defaults
 * and reindexing; read stats (last_read_at, read_count) drive dreaming;
 * aliases are the Obsidian alias convention, the note's alternative names.
 */
export interface NoteMeta {
  index_title: string
  index_description: string
  type: string
  archive: boolean
  /** ISO 8601 timestamp or date; '' when unknown. */
  created: string
  /** ISO 8601 timestamp or date; '' when unknown. */
  updated: string
  /** ISO 8601 date of the last recall read; absent when never read. */
  last_read_at?: string
  read_count: number
  /** Obsidian aliases (alternative note names); absent when the note carries none. */
  aliases?: string[]
}

/** Soft ceiling for index_description; longer text warns, never errors. */
export const MAX_INDEX_DESCRIPTION_CHARS = 120

/** How many wikilink targets ensureLinkForm names in its one warning;
 * the rest are counted as "and N more". */
export const MAX_LINK_TARGETS_NAMED = 5

// One wikilink occurrence: `[[target]]` or `[[target|alias]]` (the alias
// half is dropped; the warning names targets). `![[...]]` embeds carry the
// same `[[...]]` core and count as links: the pinned decision, an embed
// points at a target exactly like a link does. A target excludes `]`,
// `|`, and newlines, the shape Obsidian parses.
const WIKILINK = /\[\[([^\]\n|]+)(?:\|[^\]\n]*)?\]\]/g

// Normalized line-start match for the body discipline lines. Accepts bold
// (`**Why:**`), list bullets, and the CJK full-width colon the engramory
// doctor also tolerates.
const WHY_LINE = /^\s*(?:[-*>]\s*)?(?:\*\*)?Why(?:\*\*)?\s*[:：]/im
const HOW_LINE = /^\s*(?:[-*>]\s*)?(?:\*\*)?How to apply(?:\*\*)?\s*[:：]/im

// ISO 8601 date, optionally followed by a time and offset. Calendar
// validity is checked separately by a Date.UTC round-trip.
const ISO_STAMP = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?)?$/

// The YYYY-MM-DD calendar prefix every ISO date and timestamp starts
// with; stampOf and isIsoStamp slice and split at this length.
const ISO_DATE_CHARS = 10

// A YAML date-only scalar arrives as a UTC-midnight Date; toISOString
// always spells that instant with this suffix, which identifies the bare
// dates whose time part should be dropped again.
const UTC_MIDNIGHT_SUFFIX = 'T00:00:00.000Z'

/** The outcome of validating note meta; empty arrays mean valid. */
export interface MetaValidation {
  errors: string[]
  warnings: string[]
}

/**
 * parseNote splits a note into meta and body, applying defaults for missing
 * fields (archive false, read_count 0, type global, empty strings) and
 * coercing YAML-parsed dates back to ISO text. It tolerates absent fields
 * and absent frontmatter, but malformed YAML throws from gray-matter:
 * a corrupt file is an audit finding, not something to reinterpret.
 */
export function parseNote(text: string): Note {
  const normalized = text.replace(/\r\n?/g, '\n')
  const parsed = matter(normalized)
  const data = (parsed.data ?? {}) as Record<string, unknown>

  const lastReadAt = stampOf(data['last_read_at'])
  const aliases = aliasesOf(data['aliases'])
  const meta: NoteMeta = {
    index_title: textOf(data['index_title']),
    index_description: textOf(data['index_description']),
    type: textOf(data['type']) || SCOPE_GLOBAL,
    archive: boolOf(data['archive']),
    created: stampOf(data['created']),
    updated: stampOf(data['updated']),
    ...(lastReadAt === '' ? {} : { last_read_at: lastReadAt }),
    read_count: countOf(data['read_count']),
    ...(aliases === undefined ? {} : { aliases }),
  }
  return { meta, body: parsed.content, raw: data }
}

/** Frontmatter keys NoteMeta models; every other key in a parsed note is raw. */
export const NOTE_FRONTMATTER_KEYS: readonly string[] = [
  'index_title',
  'index_description',
  'type',
  'archive',
  'created',
  'updated',
  'last_read_at',
  'read_count',
  'aliases',
]

// The modelled frontmatter block in its one stable key order, shared by
// serializeNote and serializeNoteWithRaw so the rendering order has a single
// source of truth.
function orderedMeta(meta: NoteMeta): Record<string, unknown> {
  return {
    index_title: meta.index_title,
    index_description: meta.index_description,
    type: meta.type,
    archive: meta.archive,
    ...(meta.created === '' ? {} : { created: meta.created }),
    ...(meta.updated === '' ? {} : { updated: meta.updated }),
    ...(meta.last_read_at ? { last_read_at: meta.last_read_at } : {}),
    read_count: meta.read_count,
    ...(meta.aliases === undefined || meta.aliases.length === 0 ? {} : { aliases: meta.aliases }),
  }
}

// Body pre-normalization both serializers share: CRLF to LF, exactly one
// trailing newline.
function normalizedBody(body: string): string {
  const trimmed = body.replace(/\r\n?/g, '\n').replace(/\s+$/, '')
  return trimmed === '' ? '' : `${trimmed}\n`
}

/**
 * serializeNote renders {meta, body} back to note text: frontmatter keys in
 * one stable order (index_title, index_description, type, archive, created,
 * updated, last_read_at, read_count, aliases), CRLF collapsed to LF, body
 * ending in exactly one newline. Optional timestamps and `aliases` are
 * omitted when empty, so a re-serialize of untouched content is
 * byte-identical. It renders the
 * modelled keys only; a rewrite of an authored note must use
 * serializeNoteWithRaw to keep the keys it does not model.
 */
export function serializeNote(note: Note): string {
  return matter.stringify(normalizedBody(note.body), orderedMeta(note.meta))
}

/**
 * serializeNoteWithRaw renders the modelled frontmatter (same order as
 * serializeNote) plus every key from `raw` that NoteMeta does not model
 * (keywords, trigger_extensions, trigger_frameworks, user keys), in the raw
 * record's original order after the modelled block. Rewriting an authored
 * note through this seam is lossless: parseNote → edit meta → serialize-
 * NoteWithRaw round-trips the un-modelled keys. With no extras (or none
 * beyond the modelled keys) the output is byte-identical to serializeNote.
 */
export function serializeNoteWithRaw(note: Note, raw?: Record<string, unknown>): string {
  const source = raw ?? note.raw
  const frontmatter = orderedMeta(note.meta)
  if (source !== undefined) {
    for (const [key, value] of Object.entries(source)) {
      if (!NOTE_FRONTMATTER_KEYS.includes(key) && !Object.hasOwn(frontmatter, key)) {
        frontmatter[key] = value
      }
    }
  }
  return matter.stringify(normalizedBody(note.body), frontmatter)
}

/**
 * validateMeta checks a draft meta and splits findings: errors are hard
 * (required fields, invalid scope value, malformed read stats, a description
 * that merely repeats the title); warnings are discipline nudges (a long or
 * title-repeating description). memory_write refuses on errors and surfaces
 * warnings to the agent.
 */
export function validateMeta(meta: Partial<NoteMeta>): MetaValidation {
  const errors: string[] = []
  const warnings: string[] = []

  const title = normalizePhrase(meta.index_title ?? '')
  const description = normalizePhrase(meta.index_description ?? '')

  if (title === '') {
    errors.push('index_title is required; use the "Topic: Scenario" form')
  }
  if (description === '') {
    errors.push('index_description is required; give the one-line recall hook')
  } else {
    if (title !== '' && description === title) {
      errors.push('index_description must not merely repeat index_title')
    } else if (title !== '' && description.includes(title)) {
      warnings.push('index_description repeats its index_title; add the scenario the title alone misses')
    }
    const rawLength = (meta.index_description ?? '').trim().length
    if (rawLength > MAX_INDEX_DESCRIPTION_CHARS) {
      warnings.push(`index_description is ${rawLength} chars; keep the recall hook within about ${MAX_INDEX_DESCRIPTION_CHARS}`)
    }
  }

  if (meta.type === undefined || !isScopeType(meta.type)) {
    errors.push(`type must be a scope constant or kebab-case project slug, got "${meta.type ?? ''}"`)
  }
  if (meta.archive !== undefined && typeof meta.archive !== 'boolean') {
    errors.push('archive must be a boolean')
  }
  if (meta.read_count !== undefined
    && (!Number.isInteger(meta.read_count) || meta.read_count < 0)) {
    errors.push('read_count must be an integer >= 0')
  }
  for (const field of ['created', 'updated'] as const) {
    const value = meta[field]
    if (value !== undefined && value !== '' && !isIsoStamp(value)) {
      errors.push(`${field} must be a valid ISO 8601 date or timestamp, got "${value}"`)
    }
  }
  if (meta.last_read_at !== undefined && !isIsoStamp(meta.last_read_at)) {
    errors.push(`last_read_at must be a valid ISO 8601 date, got "${meta.last_read_at}"`)
  }
  if (meta.aliases !== undefined
    && (!Array.isArray(meta.aliases)
      || meta.aliases.some((alias) => typeof alias !== 'string' || alias.trim() === ''))) {
    errors.push('aliases must be an array of non-empty strings')
  }

  return { errors, warnings }
}

/**
 * titleToFilename slugifies a note title into a kebab-case file name with
 * the .md suffix, appending -2, -3, ... to skip names already in taken
 * (collision handling for same-titled notes).
 */
export function titleToFilename(
  title: string,
  taken?: Iterable<string>,
): string {
  const slug = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '') || 'untitled'

  let candidate = `${slug}.md`
  if (taken) {
    const claimed = new Set(taken)
    let ordinal = 2
    while (claimed.has(candidate)) {
      candidate = `${slug}-${ordinal}.md`
      ordinal += 1
    }
  }
  return candidate
}

/** Tests whether the note is archived; archived notes leave search
 * defaults and reindexing, staying on disk for audit and dreams. */
export function isArchived(note: Note | NoteMeta): boolean {
  const meta = 'meta' in note ? note.meta : note
  return meta.archive === true
}

/**
 * ensureWhyAndHow returns discipline warnings when the body lacks a Why:
 * line or a How to apply: line, the two anchors that make a decision memory
 * actionable. Soft warnings for memory_write: the write still lands.
 */
export function ensureWhyAndHow(body: string): string[] {
  const warnings: string[] = []
  if (!WHY_LINE.test(body)) {
    warnings.push('body lacks a "Why:" line; state why this memory exists')
  }
  if (!HOW_LINE.test(body)) {
    warnings.push('body lacks a "How to apply:" line; state how to use it')
  }
  return warnings
}

/**
 * ensureKnownScope returns one advisory warning when a project-slug type is
 * neither a named scope nor a type the vault's live notes already carry,
 * the drift guard against one project accreting two slugs. Soft warning
 * for memory_write: the write still lands, because a brand-new slug is
 * allowed once by design; once one note carries it, later writes of it are
 * silent. knownTypes is the target vault's note types; archived notes are
 * excluded on purpose, a retired note's legacy type must not legitimize a
 * new write.
 */
export function ensureKnownScope(type: string, knownTypes: Iterable<string>): string[] {
  const known = new Set(knownTypes)
  if (isNamedScope(type) || known.has(type)) {
    return []
  }
  const slugs = [...known]
    .filter((value) => !isNamedScope(value))
    .sort()
  const used = slugs.length === 0
    ? 'no live note in this vault carries a project slug yet'
    : `the vault's live project slugs are ${slugs.map((slug) => `"${slug}"`).join(', ')}`
  return [
    `type "${type}" is neither a named scope (${[...SCOPE_TYPES].join(', ')}) `
    + `nor a project slug this vault's live notes use; ${used}. `
    + 'A brand-new project slug is allowed once by design; when you mean an existing project, reuse its established spelling.',
  ]
}

/**
 * wikilinkTargets lists the `[[...]]` wikilink targets in a body in
 * reading order, one entry per occurrence (duplicates kept). The alias
 * half of `[[target|alias]]` is dropped; `![[...]]` embeds carry the same
 * `[[...]]` core and count as links (the pinned decision). Heading and
 * block anchors (`[[target#section]]`) stay inside the target text;
 * resolving a target strips them. This is the one home of wikilink
 * syntax: ensureLinkForm and the store audit's resolution pass both read
 * through it, so link grammar never lives twice.
 */
export function wikilinkTargets(body: string): string[] {
  const targets: string[] = []
  for (const match of body.matchAll(WIKILINK)) {
    targets.push((match[1] ?? '').trim())
  }
  return targets
}

/**
 * ensureLinkForm returns one advisory warning naming the count and the
 * first MAX_LINK_TARGETS_NAMED targets when the body contains `[[...]]`
 * wikilinks. Soft warning for memory_write: the write still lands. One
 * warning per write, not per link, to keep the advisory channel quiet. The
 * division of labor is the point: memory_write checks links for FORM at
 * write time and nothing else. Whether a target resolves is judged by
 * memory_audit, not here, because the write path has no store view and
 * forward stubs (links to notes not yet written) are legitimate. Body-only
 * input on purpose; the predicate reads no path, vault, or index.
 */
export function ensureLinkForm(body: string): string[] {
  const targets = wikilinkTargets(body)
  if (targets.length === 0) {
    return []
  }
  const named = targets.slice(0, MAX_LINK_TARGETS_NAMED).map((target) => `"${target}"`)
  const extra = targets.length - named.length
  return [
    `body contains ${targets.length} [[wikilink]]${targets.length === 1 ? '' : 's'} targeting ${named.join(', ')}`
    + `${extra > 0 ? ` and ${extra} more` : ''}: `
    + 'memory_write checks wikilinks for form only; whether a target resolves is judged by memory_audit, not by this tool, '
    + 'and a forward stub to a note not yet written is legitimate. Spell each target deliberately: link targets are not indexed as separate notes.',
  ]
}

/**
 * formatLocalDate renders now's local calendar day as the YYYY-MM-DD stamp
 * the note frontmatter fields (created, updated, last_read_at) carry; notes
 * are human-editable memory, so the day is the meaningful resolution. The
 * clock stays with the caller so core stays deterministic under test.
 */
export function formatLocalDate(now: Date): string {
  const month = `${String(now.getMonth() + 1)}`.padStart(2, '0')
  const day = `${String(now.getDate())}`.padStart(2, '0')
  return `${String(now.getFullYear())}-${month}-${day}`
}

// YAML scalar coercion: strings trim, dates normalize to ISO text,
// everything else falls back to the field default at the call site.
function textOf(value: unknown): string {
  if (typeof value === 'string') {
    return value.trim()
  }
  if (value instanceof Date) {
    return value.toISOString()
  }
  return ''
}

// A YAML date without a time arrives as a UTC-midnight Date; keeping the
// bare date form preserves the human editing of note timestamps.
function stampOf(value: unknown): string {
  if (value instanceof Date) {
    const iso = value.toISOString()
    return iso.endsWith(UTC_MIDNIGHT_SUFFIX) ? iso.slice(0, ISO_DATE_CHARS) : iso
  }
  return textOf(value)
}

function boolOf(value: unknown): boolean {
  if (typeof value === 'boolean') {
    return value
  }
  if (typeof value === 'string') {
    return /^(?:true|yes|1)$/i.test(value.trim())
  }
  if (typeof value === 'number') {
    return value !== 0
  }
  return false
}

function countOf(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return Math.floor(value)
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const numeric = Number(value)
    if (Number.isFinite(numeric) && numeric >= 0) {
      return Math.floor(numeric)
    }
  }
  return 0
}

/**
 * aliasesOf normalizes the frontmatter `aliases` value to a trimmed string
 * list. Obsidian accepts a bare scalar or a YAML list; non-strings and
 * blanks are dropped, and an empty result is `undefined` (absent), so an
 * untouched note without aliases re-serializes byte-identically.
 */
function aliasesOf(value: unknown): string[] | undefined {
  if (value === undefined || value === null) {
    return undefined
  }
  const list = Array.isArray(value) ? value : [value]
  const aliases = list
    .filter((entry): entry is string => typeof entry === 'string')
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '')
  return aliases.length === 0 ? undefined : aliases
}

// Shape first, then calendar: Date.parse rolls impossible days like
// 2026-02-30 over to the next month, so the Y-M-D parts are round-tripped
// through Date.UTC to reject any date that normalizes away.
function isIsoStamp(value: string): boolean {
  if (!ISO_STAMP.test(value)) {
    return false
  }
  const parts = value.slice(0, ISO_DATE_CHARS).split('-').map(Number)
  const year = parts[0] ?? 0
  const month = parts[1] ?? 0
  const day = parts[2] ?? 0
  const utc = Date.UTC(year, month - 1, day)
  if (Number.isNaN(utc)) {
    return false
  }
  const calendar = new Date(utc)
  return calendar.getUTCFullYear() === year
    && calendar.getUTCMonth() === month - 1
    && calendar.getUTCDate() === day
}

// Phrase identity for the repeat check: case, spacing, and trailing
// punctuation are noise a note author adds without adding meaning.
function normalizePhrase(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[.,;:]+$/, '')
}

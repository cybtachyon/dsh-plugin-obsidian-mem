/**
 * Deterministic trigger extraction: the wake_keywords,
 * trigger_extensions, and trigger_frameworks every indexed chunk carries.
 * Heuristics only, exactly the Q3 decision ("heuristics always + optional
 * LLM upgrade"); the LLM pass lives in the service indexer and merges
 * onto these results.
 *
 * Pure text analysis over one chunk plus its note frontmatter and the
 * workspace-manifest vocabulary: no fs, no env, no @deepseek-ai imports.
 * Lists are deduplicated, lowercased, and capped to the collection's
 * MILVUS_ARRAY_CAPACITIES / MILVUS_ARRAY_ELEMENT_MAX_LENGTHS so a
 * returned row can never overflow the Array<VarChar> columns. Field names
 * mirror the Milvus columns, as in chunk.ts.
 * @module dsh-plugin-obsidian-mem/core/triggers
 */

import {
  INTENT_MARKERS,
  MILVUS_ARRAY_CAPACITIES,
  MILVUS_ARRAY_ELEMENT_MAX_LENGTHS,
} from './constants.js'

/** Frontmatter plus chunk context for one extractTriggers call. */
export interface TriggerInput {
  /**
   * Raw note frontmatter (Note.raw from parseNote). Read keys:
   * `trigger_extensions` and `trigger_frameworks` (whole-list overrides)
   * and `keywords` (prepended wake keywords). Absent keys mean pure
   * text heuristics.
   */
  noteMeta?: Record<string, unknown>
  /** The chunk's stored text (chunk_text), header path line included. */
  sectionText: string
  /** Vault-relative source file path; its own name is an extension and wake-word signal. */
  filePath: string
  /** Framework labels from the workspace manifest; applied only when the section text names them. */
  manifestVocabulary?: TriggerVocabulary
  /**
   * EXPERIMENT (PLAN-coined-token TASK-006, candidate (b)): also harvest
   * token-shaped high-entropy alphanumerics (see
   * harvestTokenCandidates) from the section text into wake_keywords.
   * Default OFF: the shipped extraction is byte-identical unless a caller
   * opts in, and no shipped configuration path sets it. MEASURED NULL
   * (findings doc §8(b), TASK-009 verdict): kept ONLY as the measurement
   * fixture for the §8(b) reproducers; never wire it into shipped
   * configuration without re-measuring.
   */
  harvestTokenKeywords?: boolean
}

/** Workspace-manifest signals the heuristics may consult. */
export interface TriggerVocabulary {
  /** Framework labels (WorkspaceManifest.frameworks and friends). */
  frameworks?: readonly string[]
}

/** The three Array<VarChar> trigger columns, extraction-ready. */
export interface Triggers {
  trigger_extensions: string[]
  trigger_frameworks: string[]
  wake_keywords: string[]
}

// Fenced-block language token to the file extension it signals. A
// deliberate allowlist: unknown fence languages (mermaid, text, console
// transcripts, plain) carry no file-type signal and are dropped rather
// than turned into a fabricated ".mermaid" trigger.
const FENCE_LANGUAGE_EXTENSIONS: Readonly<Record<string, string>> = {
  'javascript': '.js',
  'js': '.js',
  'mjs': '.mjs',
  'cjs': '.cjs',
  'jsx': '.jsx',
  'typescript': '.ts',
  'ts': '.ts',
  'mts': '.mts',
  'cts': '.cts',
  'tsx': '.tsx',
  'python': '.py',
  'py': '.py',
  'python3': '.py',
  'ruby': '.rb',
  'rb': '.rb',
  'go': '.go',
  'golang': '.go',
  'rust': '.rs',
  'rs': '.rs',
  'java': '.java',
  'kotlin': '.kt',
  'kt': '.kt',
  'scala': '.scala',
  'swift': '.swift',
  'php': '.php',
  'csharp': '.cs',
  'cs': '.cs',
  'c#': '.cs',
  'cpp': '.cpp',
  'c++': '.cpp',
  'c': '.c',
  'h': '.h',
  'bash': '.sh',
  'sh': '.sh',
  'shell': '.sh',
  'zsh': '.sh',
  'powershell': '.ps1',
  'ps1': '.ps1',
  'bat': '.bat',
  'batch': '.bat',
  'sql': '.sql',
  'html': '.html',
  'css': '.css',
  'scss': '.scss',
  'less': '.less',
  'yaml': '.yaml',
  'yml': '.yaml',
  'json': '.json',
  'jsonc': '.json',
  'toml': '.toml',
  'xml': '.xml',
  'ini': '.ini',
  'conf': '.conf',
  'dockerfile': '.dockerfile',
  'docker': '.dockerfile',
  'makefile': '.mk',
  'make': '.mk',
  'cmake': '.cmake',
  'lua': '.lua',
  'r': '.r',
  'perl': '.pl',
  'pl': '.pl',
  'elixir': '.ex',
  'ex': '.ex',
  'exs': '.exs',
  'erlang': '.erl',
  'dart': '.dart',
  'zig': '.zig',
  'haskell': '.hs',
  'julia': '.jl',
  'vue': '.vue',
  'svelte': '.svelte',
  'graphql': '.graphql',
  'proto': '.proto',
  'protobuf': '.proto',
  'terraform': '.tf',
  'tf': '.tf',
  'hcl': '.tf',
  'gradle': '.gradle',
  'groovy': '.groovy',
  'tex': '.tex',
  'latex': '.tex',
}

// Extensions accepted from inline file-path mentions. Broader than the
// fence map (a note can name a file the fence map has no language for)
// and a hard allowlist: "example.com" and "1.2.3" must not become
// triggers, so only known file-type suffixes qualify.
const KNOWN_INLINE_EXTENSIONS: ReadonlySet<string> = new Set([
  ...Object.values(FENCE_LANGUAGE_EXTENSIONS),
  '.md',
  '.txt',
  '.log',
  '.csv',
  '.lock',
  '.env',
  '.ipynb',
  '.htm',
])

// Framework aliases mapped to their canonical lowercase label. Mirrors
// the manifest.ts framework set and adds the data/infra names memory
// notes most often carry. Presence-gated (see collectFrameworks), so a
// common word like "spring" only fires when it actually appears.
const FRAMEWORK_ALIASES: Readonly<Record<string, string>> = {
  'react': 'react',
  'vue': 'vue',
  'angular': 'angular',
  'svelte': 'svelte',
  'solidjs': 'solidjs',
  'next': 'next',
  'nextjs': 'next',
  'nuxt': 'nuxt',
  'express': 'express',
  'nest': 'nest',
  'nestjs': 'nest',
  'vite': 'vite',
  'webpack': 'webpack',
  'vitest': 'vitest',
  'jest': 'jest',
  'django': 'django',
  'flask': 'flask',
  'fastapi': 'fastapi',
  'rails': 'rails',
  'laravel': 'laravel',
  'symfony': 'symfony',
  'doctrine': 'doctrine',
  'spring': 'spring',
  'springboot': 'spring',
  'gin': 'gin',
  'actix': 'actix',
  'tokio': 'tokio',
  'axum': 'axum',
  'milvus': 'milvus',
  'postgres': 'postgres',
  'postgresql': 'postgres',
  'mysql': 'mysql',
  'sqlite': 'sqlite',
  'redis': 'redis',
  'mongodb': 'mongodb',
  'mongo': 'mongodb',
  'kafka': 'kafka',
  'elasticsearch': 'elasticsearch',
  'docker': 'docker',
  'kubernetes': 'kubernetes',
  'k8s': 'kubernetes',
  'terraform': 'terraform',
  'ansible': 'ansible',
  'grpc': 'grpc',
  'graphql': 'graphql',
  'protobuf': 'protobuf',
}

// ``` / ~~~ fence opening with its language token.
const FENCE_OPEN = /(?:^|\n)[ \t]*(?:```|~~~)[ \t]*([A-Za-z][A-Za-z0-9+#.+-]{0,15})[ \t]*$/gm

// `foo.ts`, `notes/server.py`, `vite.config.mts`: a path-ish token ending
// in .<letters+digits>. The trailing lookahead keeps version fragments
// out; the KNOWN_INLINE_EXTENSIONS set does the rest.
const INLINE_PATH = /[\p{L}\p{N}][\p{L}\p{N}_./+-]*\.([A-Za-z][A-Za-z0-9]{0,7})(?![\p{L}\p{N}])/gu

// ATX header lines inside chunk text (fence interiors included; a `#`
// comment inside a fence is a small over-capture the heuristics accept).
const ATX_HEADER = /(?:^|\n)[ \t]{0,3}#{1,6}[ \t]+([^\n]+)/g

// Emphasis spans: bold first (** / __), then single * and _ with
// identifier guards so snake_case names and stray stars are not split.
const BOLD_SPAN = /\*\*([^*\n]+?)\*\*|__([^_\n]+?)__/g
const EMPHASIS_SPAN = /(?<!\*)\*([^*\n]+?)\*(?!\*)|(?<![\p{L}\p{N}_])_([^_\n]+?)_(?![\p{L}\p{N}_])/gu

// Punctuation a header or **span** clings to but that carries no
// retrieval meaning; trimmed from both ends of a wake keyword.
const KEYWORD_EDGES = /^[\s"'`([{:;,.!?—-]+|[\s"'`)\]}:;,.!?—-]+$/g

// One maximal Han run of the chunk text, each a wake-key candidate
// (TASK-017). The default Milvus analyzer stores and queries Han as
// maximal runs (the sparseQueryText docblock in
// packages/service/src/search.ts owns that rule), so a gated zh query
// token can only match a chunk that stores the run itself.
const HAN_RUN = /[\p{Script=Han}]+/gu

// One maximal alphanumeric run of the chunk text (TASK-006 candidate (b)
// experiment). The class is the SAME [\p{L}\p{N}] token logic as the
// identifier guards in wordPresent and INLINE_PATH, so a run is bounded
// exactly where those boundaries deny a token embedded in prose.
const ALNUM_RUN = /[\p{L}\p{N}]+/gu

// Wake-keyword shape bounds: 8 words caps runaway sentences, and 64 chars
// is the schema element cap (MILVUS_ARRAY_ELEMENT_MAX_LENGTHS repeats it).
const MAX_WAKE_KEYWORD_WORDS = 8

// TOKEN_KEYWORD_MIN_LENGTH is the token-shape lower bound: measured probe
// tokens run 26 chars up and no ordinary word comes near 16. The shipped
// query-side twin is SPARSE_WAKE_BYPASS_MIN_TOKEN_LENGTH in
// packages/service/src/search.ts; core keeps its own copy because the
// domain model imports no packages (see harvestTokenCandidates).
const TOKEN_KEYWORD_MIN_LENGTH = 16

// TOKEN_KEYWORD_MAX_LENGTH is the token-shape upper bound, the same
// wakeKeywords element cap isUsableKeyword and capColumn enforce; reading
// the constant keeps one number even though the legality gate alone would
// already drop a longer key.
const TOKEN_KEYWORD_MAX_LENGTH = MILVUS_ARRAY_ELEMENT_MAX_LENGTHS.wakeKeywords

// A token shape carries a digit alongside its letters; pure-letter runs are
// ordinary long words, which belong to the header/emphasis sources, not to
// this harvest.
const HAS_DIGIT = /\p{N}/u

/**
 * WAKE_KEYWORD_MIN_LENGTH is the shortest term the legality gate accepts:
 * a single character carries no retrieval signal. Exported because the
 * service sparse wake gate applies the SAME legality floor to query tokens
 * (search.ts sparseWakeFilterTokens) and imports it rather than restating
 * the number; the element ceiling is the shared
 * MILVUS_ARRAY_ELEMENT_MAX_LENGTHS.wakeKeywords.
 */
export const WAKE_KEYWORD_MIN_LENGTH = 2

// Generic section labels the note house format sprinkles everywhere. The
// format mandates a "Why:" and a "How to apply:" line, and headers arrive
// as "Why:", "How:", "Where:", so these interrogative labels land in the
// wake list from headers, emphasis, and the intent-marker scan alike. The
// TASK-001 audit (spec §Pre-flight) measured them topping the whole
// corpus wake vocabulary (when 95, how 91, why 82, how to apply 31, where
// 23, what 20 rows of 210); they carry no retrieval signal and gate
// nothing, so they drop from wake output wherever found. The intent-marker
// list keeps the concrete markers (investigate, debug, troubleshoot).
const GENERIC_WAKE_TERMS: ReadonlySet<string> = new Set([
  'who',
  'what',
  'when',
  'where',
  'why',
  'how',
  'how to apply',
])

// Standalone Han function-word characters (TASK-017). A wake candidate
// made entirely of these is noise, mirroring the analyzer-strip rule
// that a Han run is removed only when the whole run is a function word
// (the sparseQueryText docblock in packages/service/src/search.ts).
// This is the frequent subset of the service's stopword `zho` list;
// core keeps its own copy because the domain model imports no packages.
// Content runs keep their content characters and survive (记忆,
// 智能体, 的共享记忆); single-character entries never reach this rule,
// the length-2 floor already rejects them.
const HAN_FUNCTION_CHARS: ReadonlySet<string> = new Set([
  '的', '地', '得', '了', '着', '是', '在', '和', '与', '及', '或', '之',
  '也', '都', '就', '很', '不', '有', '这', '那', '我', '你', '他', '她',
  '们', '个',
])

// Unbalanced parens/brackets/braces mark an extraction fragment (a cut
// header like "dialog open flow (ordering" or "2/(k+1"), not a term; a
// real identifier or phrase closes what it opens. Each pair is counted
// over the whole key and must match.
const BALANCED_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['(', ')'],
  ['[', ']'],
  ['{', '}'],
]

// A wake key is a term, so it opens with a letter. Digit- or symbol-led
// candidates ("0 of 54", "+ `field.field`", "2/(k+1") are line-fragment
// residue, not vocabulary.
const LED_BY_LETTER = /^\p{L}/u

/**
 * ExtractTriggers computes the three trigger lists for one chunk.
 * Overrides win wholesale: a frontmatter `trigger_extensions:` or
 * `trigger_frameworks:` replaces the heuristics for that field (the
 * author's explicit vocabulary beats detection). `keywords:` only
 * prepends; text signals still contribute wake keywords. Order is
 * deterministic: frontmatter and file-name words first, then
 * fence/inline/manifest/header/emphasis/marker discovery order, then
 * the text's maximal Han runs, then (EXPERIMENT, opt-in through
 * `harvestTokenKeywords`, default OFF) the token-shaped alphanumerics
 * harvested from the text, deduplicated, lowercased, legality-filtered,
 * capped.
 */
export function extractTriggers(input: TriggerInput): Triggers {
  const meta = input.noteMeta ?? {}
  const text = input.sectionText
  const manifestFrameworks = input.manifestVocabulary?.frameworks ?? []

  return {
    trigger_extensions: extractExtensions(meta, text, input.filePath),
    trigger_frameworks: extractFrameworks(meta, text, manifestFrameworks),
    wake_keywords: extractWakeKeywords(meta, text, input.filePath, input.harvestTokenKeywords === true),
  }
}

// Frontmatter override, else fenced-block languages, inline file paths,
// and the note's own file name (a note titled `server.ts.md` is about a
// .ts file) unioned in discovery order.
function extractExtensions(
  meta: Record<string, unknown>,
  text: string,
  filePath: string,
): string[] {
  const override = frontmatterList(meta['trigger_extensions'])
    .map(normalizeExtension)
    .filter((ext): ext is string => ext !== null)
  if (override.length > 0) {
    return capColumn(override, 'triggerExtensions')
  }

  const extensions: string[] = []
  for (const match of text.matchAll(FENCE_OPEN)) {
    const ext = FENCE_LANGUAGE_EXTENSIONS[(match[1] ?? '').toLowerCase()]
    if (ext !== undefined) {
      extensions.push(ext)
    }
  }
  for (const match of text.matchAll(INLINE_PATH)) {
    const ext = `.${(match[1] ?? '').toLowerCase()}`
    if (KNOWN_INLINE_EXTENSIONS.has(ext)) {
      extensions.push(ext)
    }
  }
  const own = normalizeExtension(filePath.replace(/\.md$/i, '').match(/\.([A-Za-z][A-Za-z0-9]{0,7})$/)?.[1] ?? '')
  if (own !== null && KNOWN_INLINE_EXTENSIONS.has(own)) {
    extensions.push(own)
  }
  return capColumn(dedupe(extensions), 'triggerExtensions')
}

// Frontmatter override, else every framework alias and manifest label
// that appears as a word in the section text. Manifest labels are
// presence-gated on purpose: the workspace knows about react, but a note
// about vault CSS must not inherit the react trigger.
function extractFrameworks(
  meta: Record<string, unknown>,
  text: string,
  manifestFrameworks: readonly string[],
): string[] {
  const override = frontmatterList(meta['trigger_frameworks'])
    .map((value) => value.toLowerCase())
  if (override.length > 0) {
    return capColumn(dedupe(override), 'triggerFrameworks')
  }

  const candidates = new Set<string>()
  for (const alias of Object.keys(FRAMEWORK_ALIASES)) {
    if (wordPresent(text, alias)) {
      candidates.add(FRAMEWORK_ALIASES[alias] as string)
    }
  }
  for (const label of manifestFrameworks) {
    const canonical = label.trim().toLowerCase()
    if (canonical !== '' && wordPresent(text, canonical)) {
      candidates.add(canonical)
    }
  }
  return capColumn([...candidates], 'triggerFrameworks')
}

// Wake keywords in fixed source order: frontmatter keywords, the note
// file-name slug words, the chunker's "A > B > C" header-path first line,
// ATX headers, bold and emphasized spans, the non-generic intent-marker
// words present in the text, then the chunk text's maximal Han runs
// (TASK-017: the analyzer stores and gates Han by maximal runs, so the
// runs must be stored to keep zh rows reachable through the wake gate).
// Last come the token-shaped alphanumerics harvested from the text, only
// when harvestTokenKeywords is on (TASK-006 candidate (b) EXPERIMENT).
// The harvest lands LAST, after the Han runs, on purpose:
// the precedent is that each added harvest source lands behind everything
// already stored so the append-then-capColumn order decides what dies
// first at the 96 capacity, and the experimental harvest must be that
// first casualty, never an eviction of an author or Han source. Tokens
// that duplicate an earlier source (a token in the file-name slug keeps
// its slug slot) dedupe away.
// The file-name slug carries the author's own title words (memory_write
// slugs index_title into the filename), so a chunk whose only wake
// signals were generic house-format labels still surfaces its topic;
// without it, dropping the marker labels would leave such chunks empty
// (TASK-001 pollution fix; see spec §Pre-flight).
function extractWakeKeywords(
  meta: Record<string, unknown>,
  text: string,
  filePath: string,
  harvestTokenKeywords: boolean,
): string[] {
  const keywords: string[] = frontmatterList(meta['keywords']).map(normalizePhrase)
  keywords.push(...fileNameWords(filePath))

  const firstLine = text.slice(0, text.indexOf('\n') === -1 ? text.length : text.indexOf('\n'))
  if (!firstLine.trimStart().startsWith('#') && firstLine.includes(' > ')) {
    keywords.push(...firstLine.split(' > ').map(normalizePhrase))
  }

  for (const match of text.matchAll(ATX_HEADER)) {
    keywords.push(normalizePhrase(match[1] ?? ''))
  }
  for (const match of text.matchAll(BOLD_SPAN)) {
    keywords.push(normalizePhrase(match[1] ?? match[2] ?? ''))
  }
  for (const match of text.matchAll(EMPHASIS_SPAN)) {
    keywords.push(normalizePhrase(match[1] ?? match[2] ?? ''))
  }
  for (const marker of INTENT_MARKERS) {
    if (wordPresent(text, marker)) {
      keywords.push(marker)
    }
  }

  const usable = keywords.filter((keyword) => isUsableKeyword(keyword))
  // Han runs rank after every existing entry: dedupe keeps the earlier
  // occurrence, so a frontmatter keyword equal to a run holds its
  // frontmatter slot, and the capColumn cut trims runs first.
  for (const [run] of text.matchAll(HAN_RUN)) {
    if (isUsableKeyword(run)) {
      usable.push(run)
    }
  }
  // EXPERIMENT (TASK-006 candidate (b)), flagged OFF by default in
  // extractTriggers: append the harvested token-shaped runs after the Han
  // runs (their documented death-first slot) and pass every one through
  // isUsableKeyword, the ONE legality gate. The harvest predicate is
  // already stricter than the legality gate (digit requirement), so this
  // filter is belt-and-braces; it stays because legality has one home.
  if (harvestTokenKeywords) {
    for (const candidate of harvestTokenCandidates(text)) {
      if (isUsableKeyword(candidate)) {
        usable.push(candidate)
      }
    }
  }
  return capColumn(dedupe(usable), 'wakeKeywords')
}

/**
 * HarvestTokenCandidates returns the token-shaped alphanumerics of a
 * section text: every maximal [\p{L}\p{N}] run, lowercased, that is
 * letter-led (the LED_BY_LETTER rule), between TOKEN_KEYWORD_MIN_LENGTH
 * and TOKEN_KEYWORD_MAX_LENGTH (16 to 64) characters, and carries at
 * least one digit. Deduplicated, first-occurrence order. This is the
 * core-side prototype of candidate (b) (PLAN-coined-token TASK-006):
 * machine-coined high-entropy stamps (commit-hash-like strings) that sit
 * only in body prose, the one token location the file-name slug path
 * misses (findings doc §6); a harvested token joins wake_keywords and can
 * wake the chunk only when the query is or contains that token.
 *
 * The stricter-than-legality shape (the digit requirement and the 16
 * floor) lives HERE, never in isUsableKeyword, which every candidate
 * still passes at the wake-assembly site. TASK-009 resolved the copies
 * question: the shipped single home of the query-side shape is
 * isTokenShapedWakeQuery plus SPARSE_WAKE_BYPASS_MIN_TOKEN_LENGTH in
 * packages/service/src/search.ts (imported by the live bench and
 * scripts/eval), and this harvest stays the core index-side copy of the
 * EXPERIMENT (core imports nothing from service). The harvest measured
 * NULL (findings doc §8(b)): kept ONLY as the measurement fixture for
 * the §8(b) reproducers, never wire it into shipped configuration without
 * re-measuring.
 */
export function harvestTokenCandidates(text: string): string[] {
  const candidates: string[] = []
  for (const [run] of text.matchAll(ALNUM_RUN)) {
    const candidate = run.toLowerCase()
    if (candidate.length < TOKEN_KEYWORD_MIN_LENGTH
      || candidate.length > TOKEN_KEYWORD_MAX_LENGTH) {
      continue
    }
    if (!LED_BY_LETTER.test(candidate) || !HAS_DIGIT.test(candidate)) {
      continue
    }
    candidates.push(candidate)
  }
  return dedupe(candidates)
}

// Splits the note's file name (minus ".md") into alphanumeric words: the
// title slug memory_write derived from index_title. Path directories and
// the extension drop out; "server.ts" yields "server" and "ts". A word
// still has to pass isUsableKeyword, so digit-led slug parts like "301"
// in "route-normalizer-301" fall away like any other fragment.
function fileNameWords(filePath: string): string[] {
  const base = filePath.split('/').pop() ?? ''
  const slug = /\.md$/i.test(base) ? base.slice(0, -3) : base
  return slug
    .split(/[^\p{L}\p{N}]+/u)
    .map((word) => word.toLowerCase())
    .filter((word) => word !== '')
}

// Frontmatter list values arrive as YAML arrays, comma lists, or a single
// scalar; all three normalize to a trimmed string list.
function frontmatterList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .filter((item) => typeof item === 'string' || typeof item === 'number')
      .map((item) => String(item).trim())
      .filter((item) => item !== '')
  }
  if (typeof value === 'string') {
    return value.split(/[,\n]/).map((item) => item.trim()).filter((item) => item !== '')
  }
  return []
}

/**
 * NormalizeExtension renders ".ts", "ts", ".TS ", and " .tsx" to one dotted
 * lowercase form, and returns null for anything left of that. It defines the
 * canonical spelling of a trigger extension: the extractor stores values
 * through it, so a search filter must normalize its candidate the same way to
 * match a stored trigger_extensions element.
 */
export function normalizeExtension(raw: string): string | null {
  const core = raw.trim().toLowerCase().replace(/^\.+/, '').replace(/[^a-z0-9+#]/g, '')
  return core === '' ? null : `.${core}`
}

// IsHanFunctionRun reports whether every character of a keyword is a
// standalone Han function-word character: pure-function shapes (是的,
// 我们的) are harvested noise, while a run that keeps any content
// character (时代, 的共享记忆) is a term.
function isHanFunctionRun(keyword: string): boolean {
  return [...keyword].every((character) => HAN_FUNCTION_CHARS.has(character))
}

// Word-boundary presence test, case-insensitive, with identifier-aware
// boundaries so "kubernetes" does not match inside "kubernetes-cli".
function wordPresent(text: string, word: string): boolean {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'iu').test(text)
}

// Keyword canonical form: lowercase, inner whitespace collapsed, edge
// punctuation trimmed (headers arrive as "**Why:**").
function normalizePhrase(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(KEYWORD_EDGES, '')
}

/**
 * IsUsableKeyword is the ONE legality gate every wake candidate passes,
 * whichever path harvested it (frontmatter, file name, header, emphasis,
 * intent marker, Han run, TASK-006 token harvest). Exported so external
 * merges (the service LlmRefiner) run endpoint vocabulary through this
 * same gate, never a second one. A keyword must be at least 2 chars, at
 * most the schema element cap, and few enough words to behave like a
 * keyword, not a sentence; must not be a generic house-format label (the
 * TASK-001 audit
 * showed those dominating the corpus wake vocabulary); must not be entirely
 * Han function-word characters (the TASK-017 Han harvest mirrors the
 * analyzer-strip's whole-run noise rule); must open with a letter, balance
 * its parens/brackets/braces, and carry no internal em dash, so digit- and
 * symbol-led cut fragments cannot pass (the same audit's tail: "0 of 54",
 * "2/(k+1", "+ `field.field`", a 54-char em-dashed sentence fragment).
 */
export function isUsableKeyword(keyword: string): boolean {
  if (keyword.length < WAKE_KEYWORD_MIN_LENGTH || keyword.length > MILVUS_ARRAY_ELEMENT_MAX_LENGTHS.wakeKeywords) {
    return false
  }
  if (keyword.split(' ').length > MAX_WAKE_KEYWORD_WORDS) {
    return false
  }
  if (GENERIC_WAKE_TERMS.has(keyword)) {
    return false
  }
  if (isHanFunctionRun(keyword)) {
    return false
  }
  if (!LED_BY_LETTER.test(keyword)) {
    return false
  }
  // normalizePhrase already trims em dashes at the edges; one surviving
  // inside means two clauses were glued, i.e. a harvested cut.
  if (keyword.includes('—')) {
    return false
  }
  return BALANCED_PAIRS.every(
    ([open, close]) => keyword.split(open).length === keyword.split(close).length,
  )
}

function dedupe(values: readonly string[]): string[] {
  return [...new Set(values)]
}

/** One Array<VarChar> trigger column, keyed as in the constants records. */
export type TriggerArrayColumn = keyof typeof MILVUS_ARRAY_CAPACITIES

/**
 * CapColumn enforces one column's contract on a trigger list: it drops
 * elements longer than the column's max_length, then keeps
 * max_capacity entries. Both limits are read from the same column key, so a
 * list can never be capped against the wrong column (constants.ts).
 * Exported for the same reason as isUsableKeyword: a caller that appends
 * to a heuristic list (the service LlmRefiner merge) re-caps through this
 * function instead of trusting the list it received as already final.
 */
export function capColumn(values: readonly string[], column: TriggerArrayColumn): string[] {
  return values
    .filter((value) => value.length <= MILVUS_ARRAY_ELEMENT_MAX_LENGTHS[column])
    .slice(0, MILVUS_ARRAY_CAPACITIES[column])
}

/**
 * TASK-001 investigation tier (live, opt-in): the coined-token scratch
 * reproduction scaffold for PLAN-coined-token. Nothing here is faked, and
 * the harness mirrors async-write-bench.live.test.ts where it fits:
 * transformers.js loads `Xenova/multilingual-e5-small` from the real warm
 * cache at `modelCacheDir(osHomedir())` (G13 discipline: never the tmp
 * home, or every run would re-download the model), milvus-lite is spawned
 * for real via MilvusLauncher (uvx, warm cache) into a tmp dbPath, and the
 * note rides the real `memory_write` executor (`executeWrite` from
 * packages/tools/lib/write.js).
 *
 * The difference that matters: the vault is a fresh mkdtemp scratch vault
 * registered as the one SHARED vault, NOT the machinae-game testbed.
 * Nothing under /home/derek/src/machinae-game and nothing under the
 * developer's live ~/.dsh is ever touched: the tmp homeDir and dbDir
 * cover the state, model-config, and Milvus db paths.
 *
 * Token shape (the probe): `cbtok` + Date.now().toString(36) +
 * Date.now().toString(16) + reverse(Date.now().toString(36)), e.g.
 * `cbtoklzq3f4kx18f3d9a2xk4f3qzl` (32 chars at today's epoch; it grows
 * with the clock, never shrinks). Lowercase, letter-led alphanumeric,
 * at least 26 characters, deterministic per run from the load-time
 * timestamp, so no rerun can pre-seed the index. The token lands in
 * index_title, index_description, and the contents body, and
 * memory_write slugs the title into the filename, so it lands there too.
 * No coined word appears anywhere in this note: the token alone is the
 * probe, which is the point of the investigation (the bench's lesson,
 * recorded in its header, is that rare coined WORDS surface while machine
 * tokens do not; TASK-003 pins which dispatch stage kills the token).
 *
 * Settle condition (the settled fact this scaffold measures): the
 * sidecar state file at core PLUGIN_METADATA_REL plus the service
 * indexStatePath seam (`<vault>/.obsidian-mem/metadata/` plus
 * `obsidian-mem-state.json`, the two constants read from
 * core/constants.ts and service/indexer.ts) grows an entry keyed by the
 * note's vault-root-relative path. A state entry means indexing
 * finished; that is the settle condition here, not searchability. The
 * budget is the bench's minutes-wide SETTLE_BUDGET_MS.
 *
 * TASK-002 (instrumented dispatch pass, implemented below): the second live
 * pass attaches its OWN @zilliz/milvus2-sdk-node client to the SAME
 * milvus-lite server (host:port from `service.status().milvus.address`
 * through `readyMilvusClient`, so the keepalive pinning of
 * packages/service/src/milvus/client.ts is the same code path, not a copy),
 * and drives the exported `hybridSearch` with a hand-assembled
 * `SearchDependencies { client: recording proxy, embedder: benchEmbedder }`
 * over the same MILVUS_COLLECTION. Because the captured requests belong to
 * dispatchRoutes itself, the individual route searches are re-dispatched by
 * copying them with ONE thing changed (the sparse wake gate dropped through
 * `sparseWakeGateExpr(baseExpr, query, false)`, the dense radius band
 * dropped), so every view differs from production in exactly one knob.
 * Every tuning value is imported from src/search.ts; none is restated.
 * For the exact token query and for a rare coined WORD positive control
 * (`RUN_WORD`, a second scratch note written and settled the same way) the
 * pass prints the raw views (banded dense, gated sparse with its verbatim
 * expr, pre-gate sparse, dense without the band, unfloored fused page, the
 * production-default page), the STORED wake_keywords array read back through
 * a client `query`, PASS/FLOORED per row against the imported floors, and
 * one aligned SUMMARY table for TASK-003 to quote verbatim. Production
 * search.ts stays byte-identical (Questionnaire A3): this pass measures the
 * shipped dispatch, it does not alter it.
 *
 * Collection gating lives in vitest.config.ts: `*.live.test.ts` files are
 * only collected with RUN_LIVE=1, so `pnpm test` stays green offline. The
 * describeLive mirror below is the guard for direct `vitest run <this
 * file>` invocations. Teardown stops the service, kills the owned milvus
 * child if it is still alive, and deletes all three scratch dirs.
 * @module dsh-plugin-obsidian-mem/service/tests/integration/coined-token-recall
 */

import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { homedir as osHomedir, tmpdir } from 'node:os'
import { basename, join, relative } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import type { MilvusClient } from '@zilliz/milvus2-sdk-node'

import {
  DEFAULT_MODEL_ID,
  MILVUS_COLLECTION,
  MILVUS_CONSISTENCY_LEVEL,
  MILVUS_FIELDS,
  SEARCH_DEFAULT_TOP_K,
  VECTOR_DIM_DEFAULT,
  modelCacheDir,
} from '../../../core/lib/index.js'
import { executeWrite } from '../../../tools/lib/write.js'
import type { WriteValue } from '../../../tools/lib/write.js'
import { createEmbedder } from '../../src/embedder.ts'
import { indexStatePath } from '../../src/indexer.ts'
import { readyMilvusClient } from '../../src/milvus/client.ts'
import { MilvusLauncher } from '../../src/milvus/launcher.ts'
import { assertOk } from '../../src/milvus/ok.ts'
import { ObsidianMemService } from '../../src/service.ts'
import type { MilvusLauncherLike } from '../../src/service.ts'
import {
  CANDIDATE_OVERSAMPLE,
  DENSE_RANGE_MAX,
  DENSE_SEARCH_EF,
  DENSE_SEARCH_RADIUS,
  FUSED_SCORE_FLOOR,
  SPARSE_SEARCH_RADIUS,
  SPARSE_WAKE_GATE_ENABLED,
  hybridSearch,
  sparseWakeGateExpr,
} from '../../src/search.ts'
import type {
  MemorySearchResult,
  RawSearchRow,
  SearchDependencies,
  SearchMilvus,
  SearchRouteDispatch,
} from '../../src/search.ts'

const describeLive = process.env.RUN_LIVE === '1' ? describe : describe.skip

/** The stack boot (uvx milvus-lite spawn) gets this before anything waits. */
const READY_WAIT_MS = 300_000
/** The settle pass: minutes-wide, shared with the bench's SETTLE_BUDGET_MS. */
const SETTLE_BUDGET_MS = 900_000
/** Progress trace interval while the settle pass waits. */
const PROGRESS_TRACE_MS = 60_000

// The coined token: see the header for the shape and its rationale.
const RUN_MS = Date.now()
const STAMP36 = RUN_MS.toString(36)
const RUN_TOKEN = `cbtok${STAMP36}${RUN_MS.toString(16)}${STAMP36.split('').reverse().join('')}`

/**
 * RUN_WORD is the rare coined WORD positive control of the TASK-002 pass:
 * lowercase, letter-led, digit-free, and nowhere near the corpus or the
 * stop-word vocabulary. The token probe means nothing stage by stage without
 * a control expected to survive the same three knobs (the bench's recorded
 * lesson: rare coined words surface, machine tokens do not), so a second
 * scratch note carries this one exactly like the token note carries that.
 */
const RUN_WORD = 'zomblethorn'

// One warm-cached embedder backs the service (G13 discipline copied from
// the bench): the cache is deliberately the real warm one.
const benchEmbedder = createEmbedder({
  modelId: DEFAULT_MODEL_ID,
  vectorDim: VECTOR_DIM_DEFAULT,
  cacheDir: modelCacheDir(osHomedir()),
})

/** Fake ctx: the Service base plus the seam's own consumption surface. */
function fakeCtx() {
  const ctx = {
    reflect: { provide: () => () => undefined },
    logger: () => ({ info: () => {}, warn: () => {}, error: () => {}, debug: () => {} }),
    effect: (execute: () => () => unknown) => {
      const dispose = execute()
      return () => {
        dispose()
      }
    },
    get: () => undefined,
  }
  return ctx as unknown as Context
}

function childAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

/** Tool args: one token-carrying note at the scratch vault root. */
function coinedArgs(vaultPath: string): Record<string, unknown> {
  return {
    // A non-existent FILE path: the tool slugs the title into the path's
    // dirname, so the final name comes from index_title and carries the
    // token by construction.
    path: join(vaultPath, 'coined-token-note.md'),
    index_title: `Coined token recall probe: ${RUN_TOKEN}`,
    index_description: `Scratch-vault probe note carrying the run token ${RUN_TOKEN}; delete-safe.`,
    type: 'reference',
    contents: [
      `# Coined token recall probe ${RUN_TOKEN}`,
      '',
      `Probe artifact carrying the machine token ${RUN_TOKEN} in its`,
      'title, filename, and body, for the coined-token recall',
      'investigation (PLAN-coined-token TASK-001).',
      '',
      'Why: the investigation must pin by measurement why a coined',
      'alphanumeric token never surfaces through hybridSearch while a',
      'rare coined word does, against a scratch corpus the developer\'s',
      'live vaults cannot contaminate.',
      'How to apply: nothing; this note is a test artifact, delete it.',
      '',
    ].join('\n'),
  }
}

/** Tool args: one coined-WORD control note at the scratch vault root. */
function coinedWordArgs(vaultPath: string): Record<string, unknown> {
  return {
    // Same non-existent-file trick as coinedArgs: the slug of index_title
    // names the note, so the word lands in the filename besides title,
    // description, and body.
    path: join(vaultPath, 'coined-word-note.md'),
    index_title: `Coined word recall probe: ${RUN_WORD}`,
    index_description: `Scratch-vault control note carrying the coined word ${RUN_WORD}; delete-safe.`,
    type: 'reference',
    contents: [
      `# Coined word recall probe ${RUN_WORD}`,
      '',
      `Control artifact carrying the coined word ${RUN_WORD} in its`,
      'title, filename, and body, as the positive control beside the',
      'machine token (PLAN-coined-token TASK-002).',
      '',
      'Why: the per-stage measurement needs a rare coined word that is',
      'expected to clear the dense radius, the wake gate, and the fused',
      'floor, so a token that dies at a stage is a stage finding and not',
      'a corpus artifact.',
      'How to apply: nothing; this note is a test artifact, delete it.',
      '',
    ].join('\n'),
  }
}

/** RequireWritten fails the test with the refusal value on any non-write. */
function requireWritten(value: WriteValue, label: string): { path: string, created: boolean } {
  if (value.kind !== 'written') {
    throw new Error(`${label}: memory_write refused: ${JSON.stringify(value)}`)
  }
  // The async contract rides the live stack: a confirmed write reports
  // its follow-ups as queued, never as done.
  expect(value.write_through).toBe('queued')
  return { path: value.path, created: value.created }
}

/** One per-file record from the sidecar state document. */
interface StateFileEntry {
  contentHash: string
  mtimeMs: number
  chunkIds: number[]
}

/** ReadStateOrNothing returns the vault's sidecar document, or null when it is absent or half-written. */
function readIndexState(vaultPath: string): { files: Record<string, StateFileEntry> } | null {
  const statePath = indexStatePath(vaultPath)
  if (!existsSync(statePath)) {
    return null
  }
  try {
    return JSON.parse(readFileSync(statePath, 'utf8')) as { files: Record<string, StateFileEntry> }
  } catch {
    // saveState lands through a `.tmp` rename, so a parse miss here is
    // transient; the next poll reads the renamed file.
    return null
  }
}

// ---------------------------------------------------------------------------
// TASK-002 instrumented dispatch pass: the pieces below drive the SHIPPED
// hybridSearch over a recording proxy and re-dispatch its captured route
// requests one knob at a time. Production search.ts is never modified.

/** ProbeSpec is one instrumented probe: a query text and the note it should surface. */
interface ProbeSpec {
  label: string
  query: string
  /** Vault-relative source_path: raw search rows store paths relative to the vault root. */
  rel: string
  /** The same path anchored absolute: hybridSearch re-anchors its result rows. */
  absolute: string
}

/** DispatchRecord is one production route search exactly as the recording proxy saw it. */
interface DispatchRecord {
  request: SearchRouteDispatch
  rows: RawSearchRow[]
}

/** ProbeReport is what one instrumented probe measured, kept for the test's pins. */
interface ProbeReport {
  spec: ProbeSpec
  baseExpr: string | undefined
  gatedExpr: string | undefined
  preGateExpr: string | undefined
  gatedSparseRows: RawSearchRow[]
  preGateSparseRows: RawSearchRow[]
  denseUnbandedRows: RawSearchRow[]
  unflooredFusedRows: MemorySearchResult[]
  productionPage: MemorySearchResult[]
  storedWakeKeywords: string[]
  summary: StageVerdict[]
}

/** StageVerdict is one SUMMARY row: where the probe note sat at one dispatch stage. */
interface StageVerdict {
  probe: string
  stage: string
  rank: number | null
  score: number | null
  verdict: string
}

/** RowField reads one field off a raw search row or a MemorySearchResult alike. */
function rowField(row: unknown, field: string): string | undefined {
  const value = (row as Record<string, unknown>)[field]
  return value === undefined || value === null ? undefined : String(value)
}

/** LocateRow answers the 1-based rank and raw score of the probe note's row in one result list, or nulls when it is absent. */
function locateRow(rows: readonly unknown[], spec: ProbeSpec): { rank: number | null, score: number | null } {
  for (const [index, row] of rows.entries()) {
    const source = rowField(row, MILVUS_FIELDS.sourcePath) ?? ''
    if (source === spec.rel || source === spec.absolute) {
      return { rank: index + 1, score: Number(rowField(row, 'score')) }
    }
  }
  return { rank: null, score: null }
}

/** StageVerdictOf locates the probe note in one stage list and states its verdict there. */
function stageVerdictOf(
  spec: ProbeSpec,
  stage: string,
  rows: readonly unknown[],
  verdict: (score: number) => string,
): StageVerdict {
  const found = locateRow(rows, spec)
  return {
    probe: spec.label,
    stage,
    rank: found.rank,
    score: found.score,
    verdict: found.rank === null || found.score === null
      ? 'ABSENT at this stage'
      : verdict(found.score),
  }
}

/** ContainsProbe verdicts the stored wake_keywords array against the probe term (the gate reads lower-cased tokens). */
function containsProbeVerdict(keywords: readonly string[], spec: ProbeSpec): string {
  const needle = spec.query.toLowerCase()
  const hit = keywords.some((keyword) => keyword.toLowerCase() === needle)
  return `${hit ? 'CONTAINS' : 'MISSING'} the probe term (${keywords.length} stored)`
}

/** DenseVerdicts states a dense row against the server-side radius, which is EXCLUSIVE. */
function denseVerdicts(score: number): string {
  return score > DENSE_SEARCH_RADIUS
    ? `PASS ${score.toFixed(6)} > radius ${DENSE_SEARCH_RADIUS}`
    : `FLOORED ${score.toFixed(6)} <= radius ${DENSE_SEARCH_RADIUS}`
}

/** SparseVerdicts states a BM25 row against the client floor, taken on -score (lite returns negated relevance). */
function sparseVerdicts(score: number): string {
  const relevancy = -score
  return relevancy >= SPARSE_SEARCH_RADIUS
    ? `PASS -score ${relevancy.toFixed(6)} >= floor ${SPARSE_SEARCH_RADIUS}`
    : `FLOORED -score ${relevancy.toFixed(6)} < floor ${SPARSE_SEARCH_RADIUS}`
}

/** FusedVerdicts states a fused row against the shipped FUSED_SCORE_FLOOR, which is inclusive. */
function fusedVerdicts(score: number): string {
  return score >= FUSED_SCORE_FLOOR
    ? `PASS ${score.toFixed(6)} >= floor ${FUSED_SCORE_FLOOR.toFixed(6)}`
    : `FLOORED ${score.toFixed(6)} < floor ${FUSED_SCORE_FLOOR.toFixed(6)}`
}

/** FormatScore renders one row score for the aligned dumps. */
function formatScore(value: unknown): string {
  const score = Number(value)
  return Number.isFinite(score) ? score.toFixed(6) : 'n/a'
}

/** DataShape describes one route request's data without printing a 384-float vector. */
function dataShape(data: readonly unknown[]): string {
  const first = data[0]
  const element = Array.isArray(first) ? `vector[${first.length}]`
    : typeof first === 'string' ? `text[${first.length}]`
      : 'unknown'
  return `[${data.length} x ${element}]`
}

/** UnwrapRows normalizes one standalone search answer: the SDK returns results[qid][], or a flat list. */
function unwrapRows(response: { results?: unknown } | undefined): RawSearchRow[] {
  const results = response?.results
  const rows: RawSearchRow[] = Array.isArray(results) ? results as RawSearchRow[] : []
  const first: unknown = rows[0]
  return Array.isArray(first) ? first as RawSearchRow[] : rows
}

/** SdkSearchRequest is the SDK search parameter union the proxy and the re-dispatches hand to `search`. */
type SdkSearchRequest = Parameters<MilvusClient['search']>[0]

/** SdkSearchResponse is the raw SDK answer read before re-wrapping it for SearchMilvus. */
interface SdkSearchResponse {
  results?: unknown
  status?: unknown
}

/** RecordingProxy wraps the live client in the SearchMilvus slice hybridSearch consumes, keeping the last request and raw rows per anns_field. */
function recordingProxy(client: MilvusClient): {
  proxy: SearchMilvus
  records: Map<string, DispatchRecord>
} {
  const records = new Map<string, DispatchRecord>()
  const proxy: SearchMilvus = {
    count: (request) => client.count(request),
    search: async (request) => {
      const response = await client.search(
        request as unknown as SdkSearchRequest,
      ) as unknown as SdkSearchResponse
      const rows = unwrapRows(response)
      records.set(request.anns_field, { request, rows })
      return { results: rows, status: response.status }
    },
  }
  return { proxy, records }
}

/** SearchWith re-dispatches one captured route request outside hybridSearch, under the production assertOk guard. */
async function searchWith(client: MilvusClient, request: SearchRouteDispatch): Promise<RawSearchRow[]> {
  const response = await client.search(
    request as unknown as SdkSearchRequest,
  ) as unknown as SdkSearchResponse
  return unwrapRows(assertOk(response, `search ${request.anns_field}`))
}

/** SdkQueryRequest is the SDK query parameter shape the stored-arrays read hands to `query`. */
type SdkQueryRequest = Parameters<MilvusClient['query']>[0]

/** StoredWakeKeywords reads back the wake_keywords arrays stored for one vault-relative source_path: the SDK query RPC, a read. */
async function storedWakeKeywords(client: MilvusClient, rel: string): Promise<string[]> {
  const response = assertOk(await client.query({
    collection_name: MILVUS_COLLECTION,
    expr: `${MILVUS_FIELDS.sourcePath} == ${JSON.stringify(rel)}`,
    output_fields: [MILVUS_FIELDS.chunkId, MILVUS_FIELDS.sourcePath, MILVUS_FIELDS.wakeKeywords],
    consistency_level: MILVUS_CONSISTENCY_LEVEL,
    // The SDK types consistency_level as its own enum while the plugin
    // carries the core's string constant (search.ts's seam types it string
    // for the same reason), so the request crosses as the SDK's shape.
  } as unknown as SdkQueryRequest), 'query stored wake_keywords') as { data?: unknown }
  const data = Array.isArray(response.data) ? response.data : []
  const keywords: string[] = []
  for (const row of data) {
    const value = (row as Record<string, unknown>)[MILVUS_FIELDS.wakeKeywords]
    if (Array.isArray(value)) {
      keywords.push(...value.map((keyword) => String(keyword)))
    }
  }
  return keywords
}

/** WithExpr returns a copy of one captured route request carrying `expr` as its scalar filter. An undefined expr drops the key (exactOptionalPropertyTypes: assigning undefined is not a legal way to say "no filter", and a bare spread would leave the captured gated clause in place). */
function withExpr(request: SearchRouteDispatch, expr: string | undefined): SearchRouteDispatch {
  const copy: SearchRouteDispatch = { ...request }
  if (expr === undefined) {
    delete copy.expr
  } else {
    copy.expr = expr
  }
  return copy
}

/** UnbandedDense returns a copy of the captured dense request with the radius band dropped and ef kept: the radius is EXCLUSIVE, so the probe's real cosine never appears in the banded list when it sits below it. */
function unbandedDense(request: SearchRouteDispatch): SearchRouteDispatch {
  return { ...request, params: { ef: DENSE_SEARCH_EF } }
}

/** PrintField logs one aligned probe-header line: a 30-column label, then its value. */
function printField(name: string, value: string): void {
  console.log(`    ${name.padEnd(30)}${value}`)
}

/** PrintDispatch logs one route request as dispatched: anns_field, limit, data shape, verbatim expr, row count. */
function printDispatch(title: string, request: SearchRouteDispatch, rowCount: number): void {
  console.log(
    `    ${title.padEnd(29)} anns_field=${request.anns_field.padEnd(12)}`
    + ` limit=${String(request.limit).padStart(2)} data=${dataShape(request.data)}`
    + ` expr=${request.expr ?? '<none>'} rows=${rowCount}`,
  )
}

/** PrintRows logs one result list with its raw scores; BM25 rows carry negated relevance. */
function printRows(rows: readonly unknown[], probe: ProbeSpec): void {
  console.log(`      ${rows.length} rows (rank  raw score  source_path  # section_header; * marks the probe note)`)
  rows.forEach((row, index) => {
    const source = rowField(row, MILVUS_FIELDS.sourcePath) ?? ''
    const header = rowField(row, MILVUS_FIELDS.sectionHeader) ?? ''
    const mark = source === probe.rel || source === probe.absolute ? '*' : ' '
    console.log(
      `      ${mark}${String(index + 1).padStart(2)} ${formatScore(rowField(row, 'score')).padStart(11)}`
      + `  ${source}${header === '' ? '' : ` # ${header}`}`,
    )
  })
}

/** PrintSummary prints the aligned per-stage SUMMARY table TASK-003 quotes. */
function printSummary(summary: readonly StageVerdict[]): void {
  console.log('\n[coined-token] SUMMARY per-stage attribution')
  console.log(
    '    rank = position of the probe note among that stage\'s rows; - = absent;'
    + ' verdicts read the floors imported from packages/service/src/search.ts',
  )
  console.log(
    '    probe  stage                                    rank      raw score  verdict',
  )
  for (const row of summary) {
    console.log(
      `    ${row.probe.padEnd(5)}  ${row.stage.padEnd(36)}  `
      + `${(row.rank === null ? '-' : String(row.rank)).padStart(4)}  `
      + `${(row.score === null ? '-' : row.score.toFixed(6)).padStart(11)}  ${row.verdict}`,
    )
  }
}

/**
 * InstrumentProbe measures one probe against the shipped dispatch: hybridSearch
 * through the recording proxy (so the captured requests ARE dispatchRoutes'),
 * then those same route requests re-dispatched with exactly one knob changed,
 * the sparse one with the wake gate dropped through sparseWakeGateExpr(baseExpr,
 * query, false) and the dense one without the radius band (radius is EXCLUSIVE,
 * so a sub-radius row never appears in the banded list at all). The fused view
 * comes from hybridSearch itself under minScore 0, which per the
 * FUSED_SCORE_FLOOR rule fully overrides the default floor, so the rows the
 * shipped floor would drop are visible to name; the production-default page
 * prints beside it. Every threshold in the verdicts is the imported constant.
 */
async function instrumentProbe(options: {
  client: MilvusClient
  spec: ProbeSpec
  topK: number
}): Promise<ProbeReport> {
  const { client, spec, topK } = options
  const { proxy, records } = recordingProxy(client)
  const deps: SearchDependencies = {
    client: proxy,
    embedder: benchEmbedder,
    collectionName: MILVUS_COLLECTION,
  }

  const unflooredFusedRows = await hybridSearch(deps, { query: spec.query, topK, minScore: 0 })
  const productionPage = await hybridSearch(deps, { query: spec.query, topK })

  const denseRecord = records.get(MILVUS_FIELDS.denseVector)
  const sparseRecord = records.get(MILVUS_FIELDS.sparseVector)
  if (denseRecord === undefined || sparseRecord === undefined) {
    throw new Error(
      `${spec.label}: dispatchRoutes never reached both routes (anns_field: ${[...records.keys()].join(', ') || 'none'})`,
    )
  }
  // The dense request carries the BASE expr (dispatchRoutes never gates that
  // route); the sparse request the same expr merged with the wake gate.
  const baseExpr = denseRecord.request.expr
  const gatedExpr = sparseRecord.request.expr
  const preGateExpr = sparseWakeGateExpr(baseExpr, spec.query, false)
  // One-knob copies of the captured requests: the sparse route without the
  // gate clause, the dense route without the radius band.
  const preGateRequest = withExpr(sparseRecord.request, preGateExpr)
  const unbandedRequest = unbandedDense(denseRecord.request)

  const preGateSparseRows = await searchWith(client, preGateRequest)
  const denseUnbandedRows = await searchWith(client, unbandedRequest)
  const stored = await storedWakeKeywords(client, spec.rel)

  console.log(`\n=== [coined-token] probe ${spec.label}: query "${spec.query}" -> ${spec.rel}`)
  printField('base expr', baseExpr ?? '<none>')
  printField('gated sparse expr (verbatim)', gatedExpr ?? '<none>')
  printField('pre-gate sparse expr', preGateExpr ?? '<none>')
  printField(`stored wake_keywords (${stored.length})`, JSON.stringify(stored))
  printDispatch('VIEW 1 dense banded', denseRecord.request, denseRecord.rows.length)
  printRows(denseRecord.rows, spec)
  printDispatch('VIEW 2 dense unbanded', unbandedRequest, denseUnbandedRows.length)
  printRows(denseUnbandedRows, spec)
  printDispatch('VIEW 3 sparse gated', sparseRecord.request, sparseRecord.rows.length)
  printRows(sparseRecord.rows, spec)
  printDispatch('VIEW 4 sparse pre-gate', preGateRequest, preGateSparseRows.length)
  printRows(preGateSparseRows, spec)
  console.log(`    VIEW 5 fused unfloored (hybridSearch minScore 0) ${unflooredFusedRows.length} rows`)
  printRows(unflooredFusedRows, spec)
  console.log(`    VIEW 6 production page (hybridSearch default floor) ${productionPage.length} rows`)
  printRows(productionPage, spec)

  const summary = [
    stageVerdictOf(spec, 'dense banded (production)', denseRecord.rows, denseVerdicts),
    stageVerdictOf(spec, 'dense unbanded (band dropped)', denseUnbandedRows, denseVerdicts),
    stageVerdictOf(spec, 'sparse gated (production)', sparseRecord.rows, sparseVerdicts),
    stageVerdictOf(spec, 'sparse pre-gate (gate dropped)', preGateSparseRows, sparseVerdicts),
    stageVerdictOf(spec, 'fused unfloored (hybridSearch)', unflooredFusedRows, fusedVerdicts),
    stageVerdictOf(spec, 'production page (hybridSearch)', productionPage, () => 'RETURNED to the caller'),
    {
      probe: spec.label,
      stage: 'stored wake_keywords',
      rank: null,
      score: null,
      verdict: containsProbeVerdict(stored, spec),
    },
  ]

  return {
    spec,
    baseExpr,
    gatedExpr,
    preGateExpr,
    gatedSparseRows: sparseRecord.rows,
    preGateSparseRows,
    denseUnbandedRows,
    unflooredFusedRows,
    productionPage,
    storedWakeKeywords: stored,
    summary,
  }
}

describeLive('live coined-token scratch repro: scaffold plus instrumented dispatch (PLAN-coined-token TASK-001/TASK-002, RUN_LIVE=1)', () => {
  // One service for the whole file, so test 1 owns the write and test 2
  // rides the settle on the state file it converges to.
  let scratchVault = ''
  let homeDir = ''
  let dbDir = ''
  let service: ObsidianMemService | null = null
  let launcherRef: MilvusLauncher | null = null

  let notePath = ''
  /** Vault-root-relative (posix) key the state file uses for the note. */
  let noteRel = ''
  /** Same for the TASK-002 coined-WORD control note. */
  let wordRel = ''
  let settleMs = 0

  beforeAll(async () => {
    scratchVault = mkdtempSync(join(tmpdir(), 'mem-cbtok-vault-'))
    homeDir = mkdtempSync(join(tmpdir(), 'mem-cbtok-home-'))
    dbDir = mkdtempSync(join(tmpdir(), 'mem-cbtok-db-'))

    service = new ObsidianMemService(
      fakeCtx(),
      {
        // The scratch vault is the one SHARED vault: no default vault is
        // ever provisioned, and the scratch home keeps dbPath/state out
        // of the developer's live ~/.dsh.
        vaults: [{ path: scratchVault, mode: 'shared' }],
        milvus: { dbPath: dbDir },
      },
      {
        homedir: () => homeDir,
        embedder: benchEmbedder,
        // The uv cache is already warm (G13); skip the detached uvx warm.
        prewarm: () => undefined,
        launcherFactory: (options): MilvusLauncherLike => {
          const launcher = new MilvusLauncher(options)
          launcherRef = launcher
          return launcher
        },
      },
    )
  }, 60_000)

  afterAll(async () => {
    if (service !== null) {
      await service.stop().catch(() => undefined)
    }
    const pid = launcherRef?.ownedChild?.pid
    if (pid !== undefined && childAlive(pid)) {
      process.kill(pid, 'SIGKILL')
    }
    // Plain fs removal: the scratch vault, home, and db die with the run.
    for (const dir of [scratchVault, homeDir, dbDir]) {
      rmSync(dir, { recursive: true, force: true })
    }
    console.log(
      `[coined-token] RESULT token ${RUN_TOKEN} | settle ${(settleMs / 1000).toFixed(1)} s`
      + ` | note ${noteRel || '(never written)'}`
      + ` | control ${wordRel || '(never written)'} (word ${RUN_WORD})`,
    )
  })

  it('write: the token note lands at the scratch vault root with the token slugged into its filename', async () => {
    // The shape contract asserted, not just documented: lowercase,
    // letter-led alphanumeric, at least 26 chars.
    expect(/^[a-z][a-z0-9]{25,}$/.test(RUN_TOKEN), `token shape: ${RUN_TOKEN}`).toBe(true)

    const value = await executeWrite(service!, coinedArgs(scratchVault))
    const written = requireWritten(value, 'token write')
    notePath = written.path
    noteRel = relative(scratchVault, written.path).split('\\').join('/')

    console.log(`[coined-token] write settled on disk: ${written.path} (token ${RUN_TOKEN})`)
    expect(written.created, 'the fresh note reports created').toBe(true)
    expect(notePath.startsWith(`${scratchVault}/`), 'write target is the scratch vault').toBe(true)
    expect(basename(notePath).includes(RUN_TOKEN), 'memory_write slugged the token into the filename').toBe(true)
  }, READY_WAIT_MS)

  it('settle: the sidecar state file grows a chunked entry for the note path', async () => {
    expect(noteRel, 'the write test produced a note path').not.toBe('')

    // Date.now() throughout for the trace arithmetic (the bench's note on
    // mixing clocks applies here too).
    const settleStarted = performance.now()
    const settleStartedAt = Date.now()
    let lastProgressLogAt = Date.now()
    await vi.waitFor(
      () => {
        if (Date.now() - lastProgressLogAt >= PROGRESS_TRACE_MS) {
          lastProgressLogAt = Date.now()
          const progress = service!.status().indexer
          console.log(
            `[coined-token] settle waiting at +${((Date.now() - settleStartedAt) / 1000).toFixed(0)}s`
            + ` (indexer ${JSON.stringify(progress)}, state file: ${existsSync(indexStatePath(scratchVault))})`,
          )
        }
        const state = readIndexState(scratchVault)
        const entry = state?.files[noteRel]
        expect(entry, `no state entry for ${noteRel} yet`).toBeDefined()
      },
      { timeout: SETTLE_BUDGET_MS, interval: 5_000 },
    )
    settleMs = performance.now() - settleStarted

    const entry = readIndexState(scratchVault)!.files[noteRel] as StateFileEntry
    expect(typeof entry.contentHash, 'state entry carries a content hash').toBe('string')
    expect(entry.chunkIds.length, 'the settled entry has indexed chunks').toBeGreaterThan(0)
    const progress = service!.status().indexer
    console.log(
      `[coined-token] settle +${(settleMs / 1000).toFixed(1)}s: state entry for ${noteRel}`
      + ` (${entry.chunkIds.length} chunks; indexer indexed: ${progress?.indexed ?? '?'}, pending: ${progress?.pending ?? '?'})`,
    )
  }, READY_WAIT_MS + SETTLE_BUDGET_MS)

  it('word control: the rare coined WORD note lands and settles the same way', async () => {
    // Control shape contract: lowercase, letter-led, digits-free, and no
    // part of the machine token hiding inside it.
    expect(/^[a-z]{5,}$/.test(RUN_WORD), `word shape: ${RUN_WORD}`).toBe(true)
    expect(RUN_WORD.includes(RUN_TOKEN), 'the control carries no part of the token').toBe(false)

    const value = await executeWrite(service!, coinedWordArgs(scratchVault))
    const written = requireWritten(value, 'word write')
    wordRel = relative(scratchVault, written.path).split('\\').join('/')

    expect(written.created, 'the fresh control note reports created').toBe(true)
    expect(basename(written.path).includes(RUN_WORD), 'memory_write slugged the word into the filename').toBe(true)

    // The same settle contract as the token note: a chunked sidecar state
    // entry keyed by the vault-relative path means the indexer finished.
    await vi.waitFor(
      () => {
        expect(readIndexState(scratchVault)?.files[wordRel], `no state entry for ${wordRel} yet`).toBeDefined()
      },
      { timeout: SETTLE_BUDGET_MS, interval: 5_000 },
    )
    const entry = readIndexState(scratchVault)!.files[wordRel] as StateFileEntry
    console.log(`[coined-token] word control settled: ${wordRel} (${entry.chunkIds.length} chunks, word ${RUN_WORD})`)
    expect(entry.chunkIds.length, 'the settled control entry has indexed chunks').toBeGreaterThan(0)
  }, READY_WAIT_MS + SETTLE_BUDGET_MS)

  it('instrument: the shipped dispatch measured per stage for the token and the word (TASK-002)', async () => {
    expect(noteRel, 'the token note settled before the instrumented pass').not.toBe('')
    expect(wordRel, 'the word control settled before the instrumented pass').not.toBe('')
    const address = service!.status().milvus.address
    if (address === null) {
      throw new Error(`the live service reported no milvus address (state ${service!.status().state})`)
    }

    // A SECOND client on the SAME server: readyMilvusClient is the service's
    // own factory, so lite's keepalive pinning rides this connection too
    // (packages/service/src/milvus/client.ts) without a copy of it.
    const client = await readyMilvusClient(address)
    const topK = SEARCH_DEFAULT_TOP_K
    try {
      const rowCount = Number(assertOk(await client.count({ collection_name: MILVUS_COLLECTION }), 'count').data ?? 0)
      console.log(
        `[coined-token] instrumented pass: ${MILVUS_COLLECTION} at ${address}, ${rowCount} rows`
        + ` | dense radius ${DENSE_SEARCH_RADIUS} (exclusive) range ${DENSE_RANGE_MAX} ef ${DENSE_SEARCH_EF}`
        + ` | sparse floor -score >= ${SPARSE_SEARCH_RADIUS}, wake gate ${SPARSE_WAKE_GATE_ENABLED}`
        + ` | fused floor ${FUSED_SCORE_FLOOR.toFixed(6)} | topK ${topK} oversample ${CANDIDATE_OVERSAMPLE}`,
      )
      expect(rowCount, 'the scratch collection holds the settled notes').toBeGreaterThan(0)

      const reports: ProbeReport[] = []
      for (const spec of [
        { label: 'token', query: RUN_TOKEN, rel: noteRel, absolute: join(scratchVault, noteRel) },
        { label: 'word', query: RUN_WORD, rel: wordRel, absolute: join(scratchVault, wordRel) },
      ]) {
        reports.push(await instrumentProbe({ client, spec, topK }))
      }
      printSummary(reports.flatMap((report) => report.summary))

      // Pins on the MECHANICS of the dispatch only, never on the outcomes:
      // which stage kills the token is exactly what this pass prints for
      // TASK-003, so nothing here may assume the answer in advance.
      for (const report of reports) {
        const label = report.spec.label
        const gateClause = `ARRAY_CONTAINS_ANY(${MILVUS_FIELDS.wakeKeywords}`
        const gatedExpr = report.gatedExpr ?? ''
        if (SPARSE_WAKE_GATE_ENABLED) {
          expect(gatedExpr, `${label}: the sparse route rode the wake gate`).toContain(gateClause)
          expect(gatedExpr, `${label}: the gate list carries the probe term`).toContain(`"${report.spec.query}"`)
        } else {
          expect(gatedExpr, `${label}: gate off, sparse expr is the base expr`).not.toContain(gateClause)
        }
        // sparseWakeGateExpr(baseExpr, query, false) is the fail-open shape,
        // so the pre-gate view differs from the production one by the gate
        // clause and nothing else.
        expect(report.preGateExpr ?? '', `${label}: the pre-gate expr carries no wake clause`)
          .not.toContain(MILVUS_FIELDS.wakeKeywords)
        // The note is indexed and reachable at all: an unbanded dense search
        // over this two-note corpus answers with every row, so absence from
        // any other list is a stage decision and not a missing row.
        expect(locateRow(report.denseUnbandedRows, report.spec).rank, `${label}: the note has a dense row`)
          .not.toBeNull()
        expect(report.storedWakeKeywords.length, `${label}: stored wake_keywords came back`)
          .toBeGreaterThan(0)
        console.log(
          `[coined-token] ${label} outcome: production page ${report.productionPage.length} rows`
          + ` | surfaced ${report.productionPage.some((row) => row.source_path === report.spec.absolute) ? 'YES' : 'NO'}`
          + ` | stored wake_keywords ${containsProbeVerdict(report.storedWakeKeywords, report.spec)}`,
        )
      }
    } finally {
      await client.closeConnection().catch(() => undefined)
    }
  }, READY_WAIT_MS)
})

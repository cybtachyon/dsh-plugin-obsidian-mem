#!/usr/bin/env node
/**
 * RecallEval replays the labeled query set (scripts/eval/queries-labels.mjs)
 * against the LIVE production milvus-lite `obsidian_mem` collection and
 * prints per-query tables plus precision@k / forbidden-rate /
 * recall-of-labeled aggregates, so a before/after knob comparison is one
 * tool (TASK-002, PLAN-milvus-tuning Phase A).
 *
 * HARD READ-ONLY: the only RPCs issued are connectPromise, getVersion,
 * count (the production empty-collection guard), search, and hybridSearch.
 * Never a write, delete, drop, createIndex, load, release, or DDL call
 * here, and never spawn or kill the server.
 *
 * Server discovery: reads {port, pid} from
 * /home/derek/.dsh/obsidian-mem-db/.memlite.json (override with
 * MEMLITE_JSON=/path). --vault-path names the vault the queried collection
 * was built from when it is not the production vault: the TASK-003 replay
 * venue (PLAN-coined-token) copies the production notes into a scratch
 * vault preserving relative paths, so the vault-RELATIVE labels in
 * queries-labels.mjs resolve against that copy unchanged, and the flag is
 * the provenance record (echoed into the artifact config block only when
 * set, so a default run's artifact stays byte-identical). Unset = the
 * production vault.
 *
 * The gRPC client mirrors
 * packages/service/src/milvus/client.ts: lite's Python server GOAWAYs the
 * SDK's default keepalive pings, so channelOptions pin
 * grpc.keepalive_time_ms huge and grpc.keepalive_permit_without_calls 0.
 *
 * Dispatch modes (the point of this harness — radius knobs only exist in
 * split-rrf because per-route radii inside hybridSearch are accepted but
 * NOT honored by lite 3.2.2, docs/research/radius-tuning-findings.md §4):
 * - legacy-hybrid: the pre-split production shape (the retired
 *   dispatchHybrid, since replaced by split dispatchRoutes): one
 *   client.hybridSearch, `data[]` routes
 *   with per-route metric_type COSINE / BM25, dense params {ef: 64},
 *   RRFRanker(rrfK default 60), no radii, route+page limit = topK *
 *   oversample, Strong consistency, full G10 output projection.
 * - split-rrf: two standalone client.search calls (dense COSINE with
 *   params {ef: 64, radius, range_filter} from the CLI; sparse BM25 with
 *   params {}), a CLIENT-SIDE sparse floor (BM25 scores come back
 *   negated, best-first, so a hit survives when -score >=
 *   --sparse-radius, per radius-tuning-findings.md §3), then client-side
 *   RRF fusion (fused += 1/(k+rank) with rank starting at 1, merged by
 *   chunk_id, sorted fused desc then chunk_id asc) replicating the
 *   RRFRanker(60) formula the probe confirmed lite uses.
 * In legacy-hybrid the radius knobs are ignored (with a note): they are
 * provably no-ops on that route (H1-H5 evidence). --rrf-k maps to
 * RRFRanker(k) in legacy-hybrid and to the client-side fusion in split-rrf.
 * --min-score floors FUSED scores only in both modes (never raw BM25, G7).
 * The BM25 route receives sparseQueryText(query) (the production stop-word
 * strip from search.ts's emitted module, TASK-002) in every dispatch,
 * matching production. --keep-stopwords sends the RAW query on the sparse
 * route instead, the baseline half of the strip A/B (TASK-004/005); the
 * choice is echoed in the artifact config block. --wake-gate (PLAN-wake-
 * gate, docs/research/sparse-wake-gate-spec.md) merges the production
 * sparse-leg wake gate into the split-rrf sparse route's scalar filter:
 * ARRAY_CONTAINS_ANY(wake_keywords, [<stripped query tokens>]) computed
 * through the imported sparseWakeGateExpr (the ONE home of the merge,
 * dispatchRoutes' own call, honoring the imported
 * SPARSE_WAKE_GATE_ENABLED kill switch), fail-open when no
 * token survives. routeMembership's sparse probe mirrors the expr so the
 * route flags describe the gated route. The legacy-hybrid BM25 route
 * lives inside one hybridSearch that cannot carry a per-route filter, so
 * --wake-gate --mode legacy-hybrid is rejected. split-rrf sparse route
 * only; the dense route never carries the gate clause. Echoed in the
 * artifact config block and the aggregates line.
 * --gate-variant production|prefer-gated|token-bypass|
 * prefer-gated-ungated-score (PLAN-coined-token TASK-005) picks which
 * wake-gate SHAPE the split-rrf sparse route rides; it requires
 * --wake-gate and changes nothing else. production is the shipped shape
 * AS IT NOW STANDS: the gate rides the imported sparseWakeGateExpr, and
 * since the TASK-009 landing (2026-11-15) that function omits the clause
 * for a fully token-shaped query, so this row MEANS post-landing
 * production, bypass-capable (coined-token findings §8(a) "Landing");
 * rows recorded before that landing describe the pre-landing always-
 * gated shape. prefer-gated dispatches the gated AND an
 * ungated search (the ungated request carries NO expr key at all: the
 * TASK-002b hazard, a conditional spread cannot drop it) and merges the
 * two answers into one candidate list before the shared client floor
 * (gated rows keep their gated ranks 1..m, ungated-only rows append in
 * ungated order, deduped by chunk_id; ranks, never rescores, because
 * lite rescores BM25 per scalar-filtered subset).
 * prefer-gated-ungated-score keeps that merged gated-first order but
 * floors every row on its UNGATED score (a gated row the ungated leg
 * never returned drops, fail closed). token-bypass drops the gate clause
 * entirely when every usable stripped query token is token-shaped (the
 * shipped isTokenShapedWakeQuery, imported from
 * packages/service/lib/search.js, the TASK-009 single landing home of
 * the shape; the pre-landing local copy is deleted). The
 * bench semantics live in packages/service/tests/integration/
 * coined-token-recall.live.test.ts. Omitted, the run is byte-identical
 * to the pre-variant harness; the variant and, on a token-bypass run,
 * its labeled-query bypass coverage ride the artifact config block only
 * when set. --probe id::query::expected-relative-path appends one
 * SYNTHETIC probe row (repeatable): the query dispatches under the same
 * variant, is scored against the single expected vault-relative path,
 * and lands in the artifact's probes array OUTSIDE the labeled
 * aggregates, never in queries-labels.mjs.
 *
 * Embeddings come from the production embedder itself:
 * packages/service/lib/embedder.js createEmbedder() loads standalone
 * (no Cordis host needed; verified 2026-11-12). The model id
 * (Xenova/multilingual-e5-small), the `query: ` prefix, the q8 dtype, and
 * the model cache dir all come from the defaults baked into
 * packages/service/lib + packages/core/lib constants — nothing retyped
 * here — so dense scores match what production would send.
 *
 * Determinism: same inputs (query set, knobs, collection state) produce
 * the same output; lite search is stable at this corpus size and every
 * client-side order is total (fused desc, then chunk_id asc). The JSON
 * artifact carries no timestamps for byte-stable diffs.
 *
 * Run (smoke, prints tables + aggregates, writes
 * scripts/eval/results/<label>.json):
 *   node scripts/eval/recall-eval.mjs --mode legacy-hybrid
 *   # split-rrf at the shipped production knobs (the values search.ts
 *   # exports, gate ON per SPARSE_WAKE_GATE_ENABLED; --min-score =
 *   # FUSED_SCORE_FLOOR 1/(k+2)):
 *   node scripts/eval/recall-eval.mjs --mode split-rrf --wake-gate \
 *     --dense-radius 0.78 --dense-range 1.0 --sparse-radius 4.75 \
 *     --rrf-k 60 --min-score 0.016129 --top-k 6 --oversample 2 \
 *     --label split-d078-s475-k60-m016129-wakegate
 * See scripts/eval/README.md for every knob and the label caveats.
 * @module scripts/eval/recall-eval
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const require = createRequire(import.meta.url)
const { MilvusClient, RRFRanker, MetricType } = require('@zilliz/milvus2-sdk-node')

// Production pieces imported, never retyped: the embedder (model id,
// query: prefix, cache layout via core constants), the exact search
// projection, tuning constants + status gate + BM25 stop-word strip from
// service/lib, and the shared names from core/lib.
const { createEmbedder } = await import('../../packages/service/lib/embedder.js')
const {
  SEARCH_OUTPUT_FIELDS,
  RRF_RANKER_K,
  DENSE_SEARCH_EF,
  CANDIDATE_OVERSAMPLE,
  SPARSE_WAKE_GATE_ENABLED,
  isTokenShapedWakeQuery,
  sparseQueryText,
  sparseQueryTokens,
  sparseWakeFilterTokens,
  sparseWakeGateExpr,
} = await import('../../packages/service/lib/search.js')
const { assertOk } = await import('../../packages/service/lib/milvus/ok.js')
const {
  MILVUS_COLLECTION,
  MILVUS_CONSISTENCY_LEVEL,
  MILVUS_FIELDS,
  SEARCH_DEFAULT_TOP_K,
} = await import('../../packages/core/lib/index.js')
const { EVAL_QUERIES, matchesLabel } = await import('./queries-labels.mjs')

const PORT_FILE = process.env.MEMLITE_JSON
  ?? '/home/derek/.dsh/obsidian-mem-db/.memlite.json'
const REQUEST_TIMEOUT_MS = 60_000
// The imported search.ts constants (RRF_RANKER_K, DENSE_SEARCH_EF,
// CANDIDATE_OVERSAMPLE) seed the CLI defaults and ef is never a knob, so
// harness defaults track production without restating its values; the
// CLI still overrides rrf-k and oversample per run.
const MODES = ['legacy-hybrid', 'split-rrf']
// The TASK-005 gate-shape variants (PLAN-coined-token). 'production' is
// the shipped shape and what an omitted --gate-variant dispatches; since
// the TASK-009 landing that shape is bypass-capable (the imported
// sparseWakeGateExpr omits the clause for token-shaped queries).
const GATE_VARIANTS = ['production', 'prefer-gated', 'token-bypass', 'prefer-gated-ungated-score']

// TokenShapeBypass decides the token-bypass variant from a query: the
// judged set is the usable stripped tokens (the imported sparseQueryTokens
// through the imported wake-gate legality filter), and the bypass fires
// only when that set is non-empty and every member is token-shaped. The
// shape predicate is the IMPORTED shipped isTokenShapedWakeQuery (the
// TASK-009 landing home in packages/service/src/search.ts; the pre-landing
// local copy is deleted, per the TASK-008 DEFER-TO-TASK-009 adjudication),
// so this harness rides exactly the production gate shape. Pure.
function tokenShapeBypass(query) {
  const usableTokens = sparseWakeFilterTokens(sparseQueryTokens(query))
  return {
    bypass: isTokenShapedWakeQuery(usableTokens),
    usableTokens,
  }
}

const USAGE = `recall-eval.mjs — offline recall metrics against the live production collection (read-only)

Usage:
  node scripts/eval/recall-eval.mjs --mode MODE [knobs]

  --mode ${MODES.join(' | ')}     dispatch shape (required)
  --dense-radius N     dense COSINE radius; EXCLUSIVE lower bound (split-rrf only)
  --dense-range  N     dense range_filter; INCLUSIVE upper bound (split-rrf only)
  --sparse-radius N    client-side BM25 floor: keep hits with -score >= N (split-rrf only)
  --keep-stopwords     send the RAW query to the BM25 route, skipping the production sparseQueryText stop-word strip (A/B baseline)
  --wake-gate          gate the BM25 route on stored wake_keywords intersecting the stripped query tokens (production SPARSE_WAKE_GATE parity); split-rrf sparse route only
  --gate-variant NAME  wake-gate dispatch shape (requires --wake-gate; split-rrf only): ${GATE_VARIANTS.join(' | ')}; omitted = production, the shipped shape as it now stands (post-TASK-009: bypass-capable for token-shaped queries)
  --probe SPEC         SYNTHETIC probe row, repeatable, SPEC = id::query::expected-vault-relative-path; dispatched under the run's variant, reported in the artifact's probes array outside the labeled aggregates (never added to queries-labels.mjs)
  --rrf-k N            RRF fusion k (default ${RRF_RANKER_K}, imported from search.ts); RRFRanker(k) in legacy-hybrid
  --min-score N        floor on FUSED scores before the top-k cut (default: none)
  --top-k N            page size (default ${SEARCH_DEFAULT_TOP_K})
  --oversample N       each route fetches topK * N candidates (default ${CANDIDATE_OVERSAMPLE}, imported from search.ts)
  --vault-path DIR     vault the queried collection mirrors (default: the production vault); labels stay vault-relative, the value is recorded in the artifact config block for provenance
  --label NAME         results file stem (default: the mode) -> scripts/eval/results/NAME.json
  --out PATH           explicit artifact path (overrides --label placement)
  --help               this text
`

function parseArgs(argv) {
  const opts = {
    mode: null,
    denseRadius: undefined,
    denseRange: undefined,
    sparseRadius: undefined,
    keepStopwords: false,
    wakeGate: false,
    gateVariant: null,
    probes: [],
    rrfK: RRF_RANKER_K,
    minScore: undefined,
    topK: SEARCH_DEFAULT_TOP_K,
    oversample: CANDIDATE_OVERSAMPLE,
    vaultPath: null,
    label: null,
    out: null,
  }
  const number = (flag, raw) => {
    const value = Number(raw)
    if (!Number.isFinite(value)) {
      throw new Error(`${flag} needs a number, got "${raw}"`)
    }
    return value
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    switch (arg) {
      case '--help':
      case '-h':
        opts.help = true
        break
      case '--mode':
        opts.mode = argv[++i]
        break
      case '--dense-radius':
        opts.denseRadius = number(arg, argv[++i])
        break
      case '--dense-range':
        opts.denseRange = number(arg, argv[++i])
        break
      case '--sparse-radius':
        opts.sparseRadius = number(arg, argv[++i])
        break
      case '--keep-stopwords':
        opts.keepStopwords = true
        break
      case '--wake-gate':
        opts.wakeGate = true
        break
      case '--gate-variant':
        opts.gateVariant = argv[++i]
        break
      case '--probe': {
        const parts = String(argv[++i] ?? '').split('::')
        if (parts.length !== 3 || parts.some((part) => part.trim() === '')) {
          throw new Error('--probe needs id::query::expected-vault-relative-path')
        }
        opts.probes.push({ id: parts[0], query: parts[1], expected: parts[2] })
        break
      }
      case '--rrf-k':
        opts.rrfK = number(arg, argv[++i])
        break
      case '--min-score':
        opts.minScore = number(arg, argv[++i])
        break
      case '--top-k':
        opts.topK = number(arg, argv[++i])
        break
      case '--oversample':
        opts.oversample = number(arg, argv[++i])
        break
      case '--vault-path':
        opts.vaultPath = resolve(argv[++i])
        break
      case '--label':
        opts.label = argv[++i]
        break
      case '--out':
        opts.out = resolve(argv[++i])
        break
      default:
        throw new Error(`unknown argument "${arg}" (see --help)`)
    }
  }
  if (opts.mode !== null && !MODES.includes(opts.mode)) {
    throw new Error(`--mode must be one of ${MODES.join(', ')}`)
  }
  if (opts.gateVariant !== null && !GATE_VARIANTS.includes(opts.gateVariant)) {
    throw new Error(`--gate-variant must be one of ${GATE_VARIANTS.join(', ')}`)
  }
  if (opts.topK < 1 || !Number.isInteger(opts.topK)) {
    throw new Error('--top-k must be a positive integer')
  }
  if (opts.oversample < 1) {
    throw new Error('--oversample must be >= 1')
  }
  return opts
}

const progress = (msg) => console.error(`[recall-eval] ${msg}`)

// normalize turns an SDK hit into the row shape the eval reasons over.
// chunk_id is Int64: stringified once here and used as the merge key.
function normalize(hit) {
  return {
    chunk_id: String(hit[MILVUS_FIELDS.chunkId] ?? hit.id ?? ''),
    source_path: String(hit[MILVUS_FIELDS.sourcePath] ?? ''),
    section_header: String(hit[MILVUS_FIELDS.sectionHeader] ?? ''),
    scope: String(hit[MILVUS_FIELDS.scope] ?? ''),
    score: Number(hit.score ?? 0),
  }
}

// standaloneHits unpacks client.search results: SDK returns results[qid][]
// for standalone search (radius-probe searchHits shape).
function standaloneHits(response) {
  const results = response?.results ?? []
  return (Array.isArray(results[0]) ? results[0] : results).map(normalize)
}

// sparseText renders the query text for a BM25 dispatch: production's
// strip (dispatchRoutes sends sparseQueryText; TASK-002), or the raw
// query under --keep-stopwords so one corpus answers the strip A/B
// (TASK-004/005). Every sparse call site goes through here.
function sparseText(query, opts) {
  return opts.keepStopwords ? query : sparseQueryText(query)
}

// wakeGateExpr merges the production sparse-leg wake gate into a
// sparse route's base filter expr through the imported
// sparseWakeGateExpr (docs/research/sparse-wake-gate-spec.md §"Gate
// definition") — dispatchRoutes' own call, never a restated copy of the
// clause build or the ` and ` join. Fail-open: flag off, the imported
// SPARSE_WAKE_GATE_ENABLED kill switch false (mirrors production;
// main() notes it once), or no usable token surviving legality → base
// expr unchanged, clause absent.
function wakeGateExpr(baseExpr, query, opts) {
  if (!opts.wakeGate) {
    return baseExpr
  }
  return sparseWakeGateExpr(baseExpr, query, SPARSE_WAKE_GATE_ENABLED)
}

// legacyHybrid replays the retired pre-split dispatchHybrid shape: one
// hybridSearch, per-route metric_type (G3), ef on the dense route only,
// RRFRanker(k), route AND page limit = candidateLimit, G10 projection.
// The BM25 data still goes through sparseText: the strip is a route-input
// rule production applies in dispatchRoutes, so every mode takes it under
// the same flag.
async function legacyHybrid(client, embedder, query, opts, candidateLimit) {
  const dense = await embedder.embedQuery(query)
  const response = assertOk(await client.hybridSearch({
    collection_name: MILVUS_COLLECTION,
    data: [
      {
        anns_field: MILVUS_FIELDS.denseVector,
        data: [dense],
        limit: candidateLimit,
        metric_type: MetricType.COSINE,
        params: { ef: DENSE_SEARCH_EF },
      },
      {
        anns_field: MILVUS_FIELDS.sparseVector,
        data: [sparseText(query, opts)],
        limit: candidateLimit,
        metric_type: MetricType.BM25,
      },
    ],
    rerank: RRFRanker(opts.rrfK),
    limit: candidateLimit,
    output_fields: [...SEARCH_OUTPUT_FIELDS],
    consistency_level: MILVUS_CONSISTENCY_LEVEL,
  }), 'hybridSearch')
  const fused = (response.results ?? []).map(normalize)
  return { page: fused }
}

// routeMembership reports dense/sparse membership for the printed route
// flags. In split-rrf the two standalone calls ARE the routes; in
// legacy-hybrid two extra probe searches (same limits, chunk_id-only
// projection, still read-only) recover the flags for the report.
async function routeMembership(client, embedder, query, opts, candidateLimit) {
  const dense = await embedder.embedQuery(query)
  const denseRes = assertOk(await client.search({
    collection_name: MILVUS_COLLECTION,
    anns_field: MILVUS_FIELDS.denseVector,
    data: [dense],
    limit: candidateLimit,
    metric_type: MetricType.COSINE,
    params: { ef: DENSE_SEARCH_EF },
    output_fields: [MILVUS_FIELDS.chunkId],
    consistency_level: MILVUS_CONSISTENCY_LEVEL,
  }), 'search(dense route membership)')
  const sparseMembershipExpr = wakeGateExpr(undefined, query, opts)
  const sparseRes = assertOk(await client.search({
    collection_name: MILVUS_COLLECTION,
    // Gated membership so route flags describe the gated route (the
    // dense membership search never carries the gate clause).
    ...(sparseMembershipExpr === undefined ? {} : { expr: sparseMembershipExpr }),
    anns_field: MILVUS_FIELDS.sparseVector,
    data: [sparseText(query, opts)],
    limit: candidateLimit,
    metric_type: MetricType.BM25,
    output_fields: [MILVUS_FIELDS.chunkId],
    consistency_level: MILVUS_CONSISTENCY_LEVEL,
  }), 'search(sparse route membership)')
  return {
    dense: standaloneHits(denseRes),
    sparse: standaloneHits(sparseRes),
  }
}

// hitId accepts either a normalized hit or a bare chunk_id string.
function hitId(hit) {
  return typeof hit === 'string' ? hit : hit.chunk_id
}

// sparseLeg runs one split-rrf BM25 search at the candidate limit and
// answers its normalized hits. The expr is the wake-gate shape:
// undefined means the request carries NO expr key at all, which is the
// ungated shape and the TASK-002b hazard this call site honors: an
// `expr: undefined` spread does not drop the filter the way deleting the
// key does (the bench mirrors this with withExpr's key DELETE).
async function sparseLeg(client, query, opts, expr, candidateLimit) {
  const response = assertOk(await client.search({
    collection_name: MILVUS_COLLECTION,
    // split-rrf sparse route only: the wake gate rides the scalar
    // filter, the dense route never carries the gate clause.
    ...(expr === undefined ? {} : { expr }),
    anns_field: MILVUS_FIELDS.sparseVector,
    data: [sparseText(query, opts)],
    limit: candidateLimit,
    metric_type: MetricType.BM25,
    params: {},
    output_fields: [...SEARCH_OUTPUT_FIELDS],
    consistency_level: MILVUS_CONSISTENCY_LEVEL,
  }), 'search(sparse)')
  return standaloneHits(response)
}

// splitRrf implements the TASK-004 candidate shape: standalone dense with
// the range band, standalone sparse, client-side BM25 floor, client-side
// RRF(k) fusion — the one way per-route cutoffs can work on lite 3.2.2
// (radius-tuning-findings.md §4 option 1).
//
// The sparse leg takes its SHAPE from --gate-variant (TASK-005): an
// omitted flag or 'production' dispatches the shipped single gated
// search (post-TASK-009: through the bypass-capable sparseWakeGateExpr)
// floored on each row's own score; 'prefer-gated' adds the
// ungated search and merges it behind the gated block (ranks, never
// rescores: lite rescores BM25 per scalar-filtered subset, so gated and
// ungated scores of one row are not on one scale);
// 'prefer-gated-ungated-score' keeps that merged order but floors every
// row on its UNGATED score, dropping a row the ungated leg never
// returned (fail closed); 'token-bypass' replaces the gated leg with the
// ungated one when every usable stripped token is token-shaped. The
// dense dispatch below is variant-independent.
async function splitRrf(client, embedder, query, opts, candidateLimit) {
  const dense = await embedder.embedQuery(query)
  const denseParams = { ef: DENSE_SEARCH_EF }
  if (opts.denseRadius !== undefined) {
    denseParams.radius = opts.denseRadius
  }
  if (opts.denseRange !== undefined) {
    denseParams.range_filter = opts.denseRange
  }
  const denseRes = assertOk(await client.search({
    collection_name: MILVUS_COLLECTION,
    anns_field: MILVUS_FIELDS.denseVector,
    data: [dense],
    limit: candidateLimit,
    metric_type: MetricType.COSINE,
    params: denseParams,
    output_fields: [...SEARCH_OUTPUT_FIELDS],
    consistency_level: MILVUS_CONSISTENCY_LEVEL,
  }), 'search(dense)')

  const variant = opts.gateVariant ?? 'production'
  const bypass = variant === 'token-bypass' ? tokenShapeBypass(query).bypass : false
  const useGated = variant !== 'token-bypass' || !bypass
  const useUngated = variant === 'prefer-gated'
    || variant === 'prefer-gated-ungated-score'
    || (variant === 'token-bypass' && bypass)
  // The merged candidate list the shared client floor and fusion read:
  // gated rows keep their gated ranks 1..m, ungated-only rows append in
  // ungated order, deduped by chunk_id (the fusion merge key). With only
  // a gated leg this is that leg's list, untouched.
  const merged = []
  const seen = new Set()
  const appendLeg = (hits) => {
    for (const hit of hits) {
      if (seen.has(hit.chunk_id)) {
        continue
      }
      seen.add(hit.chunk_id)
      merged.push(hit)
    }
  }
  let ungatedScores = null
  if (useGated) {
    appendLeg(await sparseLeg(client, query, opts, wakeGateExpr(undefined, query, opts), candidateLimit))
  }
  if (useUngated) {
    const ungated = await sparseLeg(client, query, opts, undefined, candidateLimit)
    ungatedScores = new Map(ungated.map((hit) => [hit.chunk_id, hit.score]))
    appendLeg(ungated)
  }
  const floorScore = variant === 'prefer-gated-ungated-score'
    ? (hit) => ungatedScores.get(hit.chunk_id)
    : (hit) => hit.score
  // Returned BM25 scores are negated relevance (best = most negative):
  // the floor keeps a hit when its relevance (-score) clears the value.
  // A row whose picked score is missing (the ungated-score variant saw
  // it only on the gated leg) drops, fail closed.
  const sparseHits = merged.filter((hit) => {
    const score = floorScore(hit)
    return score !== undefined
      && (opts.sparseRadius === undefined || -score >= opts.sparseRadius)
  })

  const denseHits = standaloneHits(denseRes)

  const fused = new Map()
  const contribute = (hits, weight) => {
    hits.forEach((hit, index) => {
      const rank = index + 1
      const entry = fused.get(hit.chunk_id) ?? { row: hit, fused: 0 }
      entry.fused += weight(rank)
      fused.set(hit.chunk_id, entry)
    })
  }
  contribute(denseHits, (rank) => 1 / (opts.rrfK + rank))
  contribute(sparseHits, (rank) => 1 / (opts.rrfK + rank))

  const page = [...fused.values()]
    .map((entry) => ({
      ...entry.row,
      // The page is ranked and reported by FUSED score; the raw route
      // score (COSINE or negated BM25) survives only in routeCandidates.
      score: entry.fused,
      routeScore: entry.row.score,
    }))
    .filter((row) => opts.minScore === undefined || row.score >= opts.minScore)
    .sort((a, b) => b.score - a.score || compareChunkIds(a.chunk_id, b.chunk_id))
  return {
    page,
    routes: { dense: denseHits, sparse: sparseHits },
  }
}

// compareChunkIds orders 16-digit ids ascending numerically (BigInt),
// falling back to string order for anything else.
function compareChunkIds(a, b) {
  if (/^\d+$/.test(a) && /^\d+$/.test(b)) {
    const left = BigInt(a)
    const right = BigInt(b)
    return left < right ? -1 : left > right ? 1 : 0
  }
  return a < b ? -1 : a > b ? 1 : 0
}

function classify(row, labels) {
  const hit = (list) => labelsOf(list).some((label) => matchesLabel(label, row))
  if (hit(labels.relevant)) return 'R'
  if (hit(labels.acceptable)) return 'A'
  if (hit(labels.forbidden)) return 'F'
  return '.'
}

function labelsOf(list) {
  return list ?? []
}

// queryMetrics computes the per-query row at the returned page.
// relevantLabelHits counts DISTINCT relevant labels satisfied, so a note
// with several chunks on the page is one recall point, not three.
function queryMetrics(entry, page) {
  const classes = page.map((row) => classify(row, entry))
  const count = (cls) => classes.filter((c) => c === cls).length
  const relevantLabels = labelsOf(entry.relevant)
  const hitLabels = relevantLabels.filter((label) => page.some((row) => matchesLabel(label, row)))
  const returned = page.length
  const relevant = count('R')
  const acceptable = count('A')
  const forbidden = count('F')
  return {
    returned,
    relevant,
    acceptable,
    forbidden,
    neutral: returned - relevant - acceptable - forbidden,
    relevantLabels: relevantLabels.length,
    relevantLabelHits: hitLabels.length,
    relevantMissed: relevantLabels.length - hitLabels.length,
    precisionAtK: returned === 0 ? null : relevant / returned,
    forbiddenRate: returned === 0 ? null : forbidden / returned,
    recallOfLabeled: relevantLabels.length === 0 ? null : hitLabels.length / relevantLabels.length,
  }
}

const fmt = (value) => (value === null ? ' n/a ' : value.toFixed(3))

function printQuery(entry, page, classes, metrics) {
  console.log(`\n=== ${entry.id} [${entry.origin}]`)
  console.log(`    q: ${entry.query.slice(0, 96)}`)
  for (let i = 0; i < page.length; i += 1) {
    const row = page[i]
    const header = row.section_header === '' ? '' : ` # ${row.section_header.slice(0, 36)}`
    console.log(
      `  ${String(i + 1).padStart(2)} ${classes[i]} ${row.routes.padEnd(5)} ${row.score.toFixed(6).padStart(9)}`
      + `  ${row.source_path}${header} [${row.scope}]`,
    )
  }
  console.log(
    `  rel=${metrics.relevant} acc=${metrics.acceptable} forb=${metrics.forbidden}`
    + ` missed=${metrics.relevantMissed}/${metrics.relevantLabels}`
    + ` P@k=${fmt(metrics.precisionAtK)} forbRate=${fmt(metrics.forbiddenRate)}`
    + ` recall=${fmt(metrics.recallOfLabeled)}`,
  )
}

function routeFlag(chunkId, routes) {
  const dense = routes.dense.some((hit) => hitId(hit) === chunkId)
  const sparse = routes.sparse.some((hit) => hitId(hit) === chunkId)
  if (dense && sparse) return 'both'
  if (dense) return 'dense'
  if (sparse) return 'sparse'
  return 'fused'
}

// runQuery dispatches one entry (labeled or synthetic probe) under the
// run's mode and variant, prints its table, and answers everything the
// artifact records. Shared verbatim by both loops so a synthetic probe
// row is measured by exactly the machinery the labeled rows ride.
async function runQuery(client, embedder, entry, opts, candidateLimit) {
  let dispatched
  if (opts.mode === 'legacy-hybrid') {
    dispatched = await legacyHybrid(client, embedder, entry.query, opts, candidateLimit)
    dispatched.routes = await routeMembership(client, embedder, entry.query, opts, candidateLimit)
  } else {
    dispatched = await splitRrf(client, embedder, entry.query, opts, candidateLimit)
  }
  const page = dispatched.page
    .filter((row) => opts.mode === 'split-rrf' || opts.minScore === undefined || row.score >= opts.minScore)
    .slice(0, opts.topK)
    .map((row) => ({ ...row, routes: routeFlag(row.chunk_id, dispatched.routes) }))
  const classes = page.map((row) => classify(row, entry))
  const metrics = queryMetrics(entry, page)
  printQuery(entry, page, classes, metrics)
  return { dispatched, page, classes, metrics }
}

// queryArtifact turns one runQuery answer plus its entry into the
// artifact's per-query record (the shape committed artifacts carry).
function queryArtifact(entry, run) {
  return {
    id: entry.id,
    origin: entry.origin,
    query: entry.query,
    labels: {
      relevant: labelsOf(entry.relevant),
      acceptable: labelsOf(entry.acceptable),
      forbidden: labelsOf(entry.forbidden),
    },
    ...(entry.note === undefined ? {} : { note: entry.note }),
    routeCandidates: {
      dense: run.dispatched.routes.dense.map((hit) => ({ chunk_id: hitId(hit), score: hit.score })),
      sparse: run.dispatched.routes.sparse.map((hit) => ({ chunk_id: hitId(hit), score: hit.score })),
    },
    returned: run.page.map((row) => ({
      chunk_id: row.chunk_id,
      source_path: row.source_path,
      section_header: row.section_header,
      scope: row.scope,
      score: row.score,
      routes: row.routes,
      classification: classify(row, entry),
    })),
    metrics: run.metrics,
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.help || opts.mode === null) {
    console.log(USAGE)
    process.exitCode = opts.help ? 0 : 2
    return
  }
  if (opts.mode === 'legacy-hybrid'
    && (opts.denseRadius !== undefined || opts.denseRange !== undefined || opts.sparseRadius !== undefined)) {
    progress('note: radius knobs are split-rrf only; lite ignores per-route radii inside hybridSearch (findings §4), so they are dropped in legacy-hybrid')
  }
  if (opts.wakeGate && opts.mode === 'legacy-hybrid') {
    throw new Error('--wake-gate is split-rrf only: the legacy-hybrid BM25 route lives inside one hybridSearch and cannot carry a per-route filter (gate the split-rrf sparse route instead)')
  }
  if (opts.gateVariant !== null && opts.mode === 'legacy-hybrid') {
    throw new Error('--gate-variant is split-rrf only: the variant reshapes the gated sparse route the legacy mode never dispatches standalone')
  }
  if (opts.gateVariant !== null && !opts.wakeGate) {
    throw new Error('--gate-variant variants the wake gate, so it requires --wake-gate (omit both flags for the ungated dispatch)')
  }
  if (opts.wakeGate && !SPARSE_WAKE_GATE_ENABLED) {
    progress('note: SPARSE_WAKE_GATE_ENABLED is false in the shipped lib; --wake-gate is a no-op, mirroring the production kill switch')
  }
  if (opts.vaultPath !== null) {
    progress(`measuring a collection mirrored from ${opts.vaultPath} (labels stay vault-relative)`)
  }

  const { port, pid } = JSON.parse(readFileSync(PORT_FILE, 'utf8'))
  progress(`attaching to live milvus-lite pid ${pid} port ${port} (read-only)`)
  const client = new MilvusClient({
    address: `127.0.0.1:${port}`,
    database: 'default',
    timeout: REQUEST_TIMEOUT_MS,
    logLevel: 'warn',
    telemetry: { enabled: false },
    pool: { max: 1, min: 1 },
    // Keepalive suppression per packages/service/src/milvus/client.ts.
    channelOptions: {
      'grpc.keepalive_time_ms': 86_400_000,
      'grpc.keepalive_permit_without_calls': 0,
    },
  })
  await client.connectPromise
  const version = assertOk(await client.getVersion(), 'getVersion')
  const rowCount = Number(assertOk(await client.count({ collection_name: MILVUS_COLLECTION }), 'count').data ?? 0)
  progress(`server ${version.version}, ${rowCount} rows in ${MILVUS_COLLECTION}`)
  if (rowCount === 0) {
    throw new Error(`${MILVUS_COLLECTION} is empty; nothing to evaluate (production guard, not a server fault)`)
  }

  const embedder = createEmbedder()
  const candidateLimit = opts.topK * opts.oversample
  const results = []
  let denseEmbedCalls = 0
  const embedded = new Map()
  const embed = async (text) => {
    if (!embedded.has(text)) {
      denseEmbedCalls += 1
      embedded.set(text, await embedder.embedQuery(text))
    }
    return embedded.get(text)
  }
  // Wrap the embedder so each query vector is computed once per run.
  const cachedEmbedder = { embedQuery: embed }

  // TASK-005 token-bypass COVERAGE: of the 17 LABELED queries, how many
  // would the bypass predicate fire on. Recorded (stdout + artifact) on
  // every token-bypass run; the labeled query set is the typical
  // natural-language traffic, so the count is what the bypass does and
  // does not touch. Synthetic probe rows never enter it.
  const bypassCoverage = opts.gateVariant === 'token-bypass'
    ? (() => {
      const firing = EVAL_QUERIES
        .filter((entry) => tokenShapeBypass(entry.query).bypass)
        .map((entry) => entry.id)
      return { queries: EVAL_QUERIES.length, firing: firing.length, firingQueryIds: firing }
    })()
    : null

  for (const entry of EVAL_QUERIES) {
    const run = await runQuery(client, cachedEmbedder, entry, opts, candidateLimit)
    results.push(queryArtifact(entry, run))
  }

  // Synthetic probe rows (--probe, TASK-005): the run's live token and
  // coined word aimed at the planted notes, dispatched under the same
  // variant and scored against their one expected vault-relative path.
  // They ride the artifact's probes array OUTSIDE the labeled aggregates
  // (the aggregates stay the committed 22-label math) and are never
  // written back into queries-labels.mjs.
  const probes = []
  for (const probe of opts.probes) {
    const entry = {
      id: probe.id,
      origin: 'synthetic',
      query: probe.query,
      relevant: [probe.expected],
      acceptable: [],
      forbidden: [],
      note: 'SYNTHETIC --probe row for this run only; never committed to queries-labels.mjs.',
    }
    const run = await runQuery(client, cachedEmbedder, entry, opts, candidateLimit)
    const surfaceRank = run.page.findIndex((row) => row.source_path === probe.expected) + 1
    probes.push({
      ...queryArtifact(entry, run),
      synthetic: true,
      expected: probe.expected,
      surfaced: surfaceRank > 0,
      // Fused page rank (1-based): the page is ordered by fused score,
      // so this is the probe's fused rank on the returned page.
      fusedPageRank: surfaceRank > 0 ? surfaceRank : null,
    })
  }

  const sum = (key) => results.reduce((total, r) => total + r.metrics[key], 0)
  const returnedTotal = sum('returned')
  const aggregates = {
    queries: results.length,
    returned: returnedTotal,
    relevant: sum('relevant'),
    acceptable: sum('acceptable'),
    forbidden: sum('forbidden'),
    neutral: sum('neutral'),
    relevantLabels: sum('relevantLabels'),
    relevantLabelHits: sum('relevantLabelHits'),
    relevantMissed: sum('relevantMissed'),
    precisionAtK: returnedTotal === 0 ? null : sum('relevant') / returnedTotal,
    forbiddenRate: returnedTotal === 0 ? null : sum('forbidden') / returnedTotal,
    recallOfLabeled: sum('relevantLabels') === 0 ? null : sum('relevantLabelHits') / sum('relevantLabels'),
  }
  console.log(
    `\n=== AGGREGATES mode=${opts.mode} topK=${opts.topK} oversample=${opts.oversample}`
    + ` rrfK=${opts.rrfK} minScore=${opts.minScore ?? 'none'}`
    + ` denseRadius=${opts.denseRadius ?? 'none'} denseRange=${opts.denseRange ?? 'none'}`
    + ` sparseRadius=${opts.sparseRadius ?? 'none'} keepStopwords=${opts.keepStopwords}`
    + ` wakeGate=${opts.wakeGate}`
    + ` gateVariant=${opts.gateVariant ?? 'default(production)'}`,
  )
  console.log(
    `  queries=${aggregates.queries} returned=${aggregates.returned}`
    + ` relevant=${aggregates.relevant} acceptable=${aggregates.acceptable}`
    + ` forbidden=${aggregates.forbidden} neutral=${aggregates.neutral}`,
  )
  console.log(
    `  precision@k=${fmt(aggregates.precisionAtK)}`
    + ` forbidden-rate=${fmt(aggregates.forbiddenRate)}`
    + ` recall-of-labeled=${aggregates.relevantLabelHits}/${aggregates.relevantLabels}=${fmt(aggregates.recallOfLabeled)}`,
  )
  if (bypassCoverage !== null) {
    console.log(
      `  token-bypass coverage: the bypass fires on ${bypassCoverage.firing}`
      + ` of ${bypassCoverage.queries} labeled queries`
      + ` [${bypassCoverage.firingQueryIds.join(', ') || 'none'}]`,
    )
  }
  for (const probe of probes) {
    console.log(
      `  probe ${probe.id}: surfaced ${probe.surfaced ? 'YES' : 'NO'}`
      + ` fused-page-rank=${probe.fusedPageRank ?? '-'} expected=${probe.expected}`,
    )
  }

  const label = opts.label ?? opts.mode
  const outPath = opts.out ?? join(HERE, 'results', `${label}.json`)
  mkdirSync(dirname(outPath), { recursive: true })
  writeFileSync(outPath, `${JSON.stringify({
    harness: 'scripts/eval/recall-eval.mjs',
    server: { version: version.version, rowCount },
    collection: MILVUS_COLLECTION,
    config: {
      mode: opts.mode,
      topK: opts.topK,
      oversample: opts.oversample,
      rrfK: opts.rrfK,
      minScore: opts.minScore ?? null,
      denseRadius: opts.denseRadius ?? null,
      denseRange: opts.denseRange ?? null,
      sparseRadius: opts.sparseRadius ?? null,
      keepStopwords: opts.keepStopwords,
      wakeGate: opts.wakeGate,
      // Provenance only, and only when overridden: a default (production)
      // run's artifact stays byte-identical to the committed ones.
      ...(opts.vaultPath === null ? {} : { vaultPath: opts.vaultPath }),
      ...(opts.gateVariant === null ? {} : { gateVariant: opts.gateVariant }),
      ...(bypassCoverage === null ? {} : { tokenBypassCoverage: bypassCoverage }),
      denseEf: DENSE_SEARCH_EF,
      embedder: embedder.modelId,
      embedCalls: denseEmbedCalls,
    },
    aggregates,
    queries: results,
    ...(probes.length === 0 ? {} : { probes }),
  }, null, 2)}\n`)
  progress(`artifact: ${outPath}`)

  await client.closeConnection()
}

main().catch((error) => {
  console.error('[recall-eval] FATAL', error)
  process.exitCode = 1
})

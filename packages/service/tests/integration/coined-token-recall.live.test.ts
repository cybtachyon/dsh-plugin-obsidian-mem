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
 * TASK-002b (corpus scale, implemented below): the 2-note scratch corpus does
 * not reproduce the reported failure, because a corpus that small hands a
 * unique term no BM25 IDF mass. The vault is therefore seeded BEFORE the
 * service is constructed: DISTRACTOR_COUNT deterministic synthetic project
 * notes (plan default 150, `CBTOK_DISTRACTORS` overrides the count for the
 * one-size-up sweep; DISTRACTOR_SEED pins the generator, so one seed is one
 * byte-identical corpus). They are fictional-platform notes in the house shape
 * (frontmatter, an H1, two or three headed sections, the mandated Why and How
 * to apply lines, a fenced block on the guardrail-shaped templates), spread
 * over per-system subdirectories, none carrying either probe term. Plain fs
 * writes feed the indexer's startup full scan, and the scratch service mounts
 * `git.enabled: false` so the throwaway vault stays git-free. Both probe notes
 * now carry the bench-note house shape (multi-section body, Why / How to
 * apply, probe term in title, description, filename, and body prose) so the
 * battery measures the long-chunk dense score instead of assuming it, and a
 * corpus settle test holds the pass until the sidecar state file reaches
 * DISTRACTOR_COUNT + 2 entries. Views 2 and 4 widen the route candidate window
 * to the whole corpus (limit, plus ef on the dense leg: candidate-width knobs,
 * not score knobs) so the probe's raw score stays visible at scale; the
 * production views stay as dispatched.
 *
 * MEASURED OUTCOME (RUN_LIVE evidence, one invocation per corpus size; the
 * token is per-run, so its dense score is run-specific and never a rerun
 * comparison):
 * - 150 distractors + 2 probes (152 state entries, 533 collection rows): the
 *   token SURFACED on the production page at rank 1 (fused 0.016393) on its
 *   dense leg alone (banded dense 0.843524 > radius 0.78), and the word
 *   control surfaced the same way (dense 0.854481). The sparse leg died for
 *   BOTH probes with the corpus-scale IDF shape the gate story predicted:
 *   gated -score 0.191760 token / 0.192827 word against pre-gate -score
 *   8.567857 / 8.595943, so full-corpus IDF clears the 4.75 floor while the
 *   gate's filtered-subset rescore pins both terms near 0.19. No token-versus
 *   word divergence.
 * - 300 distractors + 2 probes (302 entries, 1058 rows): same shape, token
 *   dense 0.854870 and surfaced YES, gated 0.191760 / 0.192827 against
 *   pre-gate 9.800315 / 9.832383. Still no divergence.
 * - Ruled out here: the body-length hypothesis (house-shaped probe bodies
 *   measure dense 0.84 to 0.85 against a distractor field at 0.82 to 0.83, so
 *   the longer body did not push either probe under the radius), and any
 *   wake-gate story unique to the token (the gate collapses the coined word's
 *   sparse leg by the same factor of forty-five). Reproduced at this scale,
 *   on the other hand, is the size-dependent half: the ungated sparse score
 *   grows with the corpus (1.01 at two rows, 8.57 at 533, 9.80 at 1058) and
 *   crosses the 4.75 floor, while the gated score does not move at all. What
 *   the scratch corpus still does not hold is whatever makes a production
 *   token lose its DENSE leg, which is the only route left once the sparse
 *   leg is floored.
 *
 * TASK-003 (production-parity replay venue, implemented below as a second
 * describe): the scratch corpus cannot reproduce the reported failure at any
 * synthetic scale, so the second venue replays the REAL corpus. The live
 * production vault is copied with plain fs into the plan-owned scratch root
 * under /tmp/plan-coined-token/ (hard read-only source: never registered,
 * never written; relative paths preserved so the scripts/eval labels resolve;
 * dot segments and reserved non-indexed names stay out because the indexer's
 * walk never indexes them), the two bench-house probe notes (this run's token
 * and a fresh coined word, REPLAY_WORD, chosen corpus-unique where the scratch
 * RUN_WORD is not) are planted in the copy BEFORE the service exists, and a
 * second scratch service (tmp home, fresh dbPath, git disabled) indexes the
 * copy through the same startup full scan. The instrumented six-view battery
 * reruns against that collection (Part B, with the off-production views'
 * widened limit and ef explicitly capped), and a spawned `scripts/eval/
 * recall-eval.mjs` run (split-rrf, wake gate, the shipped radii and floor,
 * every value imported) replays the 17 labeled queries through the
 * MEMLITE_JSON seam and is compared against the committed 2026-11-13
 * production-parity winner (Part C). The venue dirs survive teardown for
 * TASK-005/007; only TASK-010 deletes them. `CBTOK_REPLAY=0` skips this pass.
 *
 * TASK-004 (gate-softening variants, implemented below as shared helpers plus
 * one scratch-venue pass; TASK-005 rides the same helpers for the replay venue
 * and the 17 labeled queries): a duplicated dispatch INSIDE the bench
 * (Questionnaire A3: production search.ts stays byte-identical until the
 * verdict). Four sparse-leg shapes share ONE dense capture per query and
 * differ only in the wake gate (which rows it admits and which score scale the
 * client floor reads). `production` reuses the captured gated answer;
 * `prefer-gated` runs a second standalone sparse search on the base expr and
 * merges the two answers into one candidate list (gated rows keep their gated
 * ranks 1..m, ungated-only rows append in ungated order, deduped by chunk_id)
 * before the shared client floor; `prefer-gated-ungated-score` keeps that same
 * gated-first order but floors each row on its UNGATED score (ordering
 * provenance gated, score provenance ungated); `token-bypass` drops the gate
 * clause (the withExpr key-delete shape) when every usable stripped query token
 * is token-shaped (letter-led alphanumeric, at least 16 characters, carrying a
 * digit: the shipped isTokenShapedWakeQuery predicate in src/search.ts,
 * imported since the TASK-009 landing; the bench's local copy is deleted). The merge works on ranks because lite rescores BM25
 * over each scalar-filtered subset, so gated and ungated scores of one row are
 * not on one scale. The fused page comes from fuseRrfMirror, a deliberate
 * measurement mirror of search.ts's module-private fuseRrf (the scripts/eval
 * deliberate-copy precedent), and the pass pins that mirror row for row
 * against hybridSearch's own production page before the other two modes'
 * numbers mean anything. Queries: the run token, the coined word, and one
 * plain multi-word prose query taken from a seeded corpus note's own H1.
 *
 * MEASURED OUTCOME (TASK-004 gate variants, RUN_LIVE evidence from one scratch
 * invocation: 152 entries, 533 rows, token cbtokmwhj1meh1a1de287ea9hem1jhwm,
 * knobs 0.78 / 4.75 / 0.016129 / topK 6 / oversample 2, all imported). Those
 * recorded values belong to the pre-TASK-005 scratch corpus (150 distractors +
 * 2 probes); this file's scratch corpus now carries nine more planted notes
 * (the battery below), so every per-run number moves with the corpus and the
 * run prints its own counts on the record line.
 * `prefer-gated` moved NOTHING for either probe: both sparse legs answered with
 * the same 4 chunks (once a term is stored wake_keywords, the gate's row set
 * and the term's BM25 row set coincide), so the merged list equalled
 * production's, the client floor still read -score 0.191272 (FLOORED), and the
 * fused page was identical (token fused 0.016393 on its dense leg alone, page 2
 * rows, in both modes). The prose control did exercise the merge (12 gated plus
 * 1 ungated-only = 13 candidates, all fed, page 6 rows unchanged), so the zero
 * delta is a property of a wake-keyed term and not of the code.
 * `prefer-gated-ungated-score` and `token-bypass` each put the token on a 4-row
 * page by the same route here: 4 sparse rows fed at -score 8.540029, 6.676158,
 * 5.753356, 4.865455, fused 0.032522 (both routes) at rank 1. They coincide
 * because the two answer sets coincide here, and they diverge once a leg
 * carries rows the other does not (the prose case's gated candidate 12 had no
 * ungated score inside the ungated top-12 and dropped, fail closed). The word
 * and the prose query kept the production gate under `token-bypass` and their
 * pages did not move. Why the sparse leg decides these pages shows in the
 * printed fused verdicts: with the sparse leg floored, FUSED_SCORE_FLOOR leaves
 * only fused scores from dense rank 1 or 2 standing (rank 3 gives 1/63 =
 * 0.015873, under the 0.016129 floor), so a floored sparse leg turns the fused
 * floor into a dense-rank-2 cutoff. The scratch venue surfaces the token in
 * EVERY mode (dense rank 1 at 0.841234), so the surfaced/not-surfaced delta is
 * the replay venue's, which TASK-005 measures.
 *
 * TASK-005 (candidate (a) measurement, implemented below): Part 1 plants a
 * committed label battery in the scratch corpus (nine notes on the
 * distractor seed lane: two token carriers, two word carriers, four collision
 * notes whose BM25 vocabulary sits in body prose only — absent from every
 * wake-carrying position — and one wake-vocabulary control), commits the
 * query-to-expected/forbidden label lists next to the notes, and prints the
 * per-mode battery table (token-query found/not-found, recall-of-planted,
 * forbidden appearances, result counts) from the same runGateVariants pages.
 * Part 2 decides candidate (a) on the replay venue in ONE invocation: the
 * bench reruns the four gate shapes on the two probe captures, and the pass
 * spawns scripts/eval/recall-eval.mjs FOUR times against the same live replay
 * server (--gate-variant production / prefer-gated / token-bypass /
 * prefer-gated-ungated-score, the shipped knobs, the 17 labeled queries plus
 * this run's token and replay word as SYNTHETIC --probe rows that ride the
 * artifact outside the labeled aggregates and are never committed). Every
 * variant row compares against the same-session production row only; the
 * token-bypass run echoes its labeled-query bypass coverage; the
 * prefer-gated-ungated-score cost is quoted as row-level diffs on the moved
 * queries. The venue dirs of this run survive for TASK-007 (TASK-010 removes
 * the root).
 *
 * TASK-007 (candidate (b) measurement, implemented below): the DECISION
 * PROBE is a BODY-ONLY token note (BODY_ONLY_REL, neutral filename, token
 * in body prose only; a token in the filename would ride the shipped
 * file-slug wake path and the probe would measure nothing, the TASK-002b
 * wake-shape lesson). Part 1 adds that note to the scratch seed lane and
 * indexes a byte-identical twin of the settled scratch corpus into a
 * second scratch dbPath through the TASK-007 indexer seam
 * (IndexerManagerOptions.harvestTokenKeywords, default OFF everywhere in
 * production wiring), then measures the body-only note both ways: stored
 * wake_keywords membership, gate-predicate admission, the gated score vs
 * the 4.75 floor, the six-view battery, the composed token-bypass shape,
 * and the battery's collision acceptance sets on both collections. Part 2
 * is the Questionnaire A2 dual re-index on the replay venue: the planted
 * replay vault is indexed twice (BASELINE = the service's shipped
 * extraction; TREATMENT = the twin re-indexed with the seam ON), the 17
 * labeled queries plus synthetic probes run against BOTH servers in the
 * same session (four recall-eval spawns: harvest on/off x production /
 * token-bypass dispatch = the body-token 2x2), and the stored wake-array
 * stats cross-check TASK-006's offline vocabulary prediction. The
 * treatment twins and dbs are torn down with the run; the baseline venue
 * dirs survive for TASK-010.
 *
 * TASK-009 LANDING NOTE (2026-11-15, docs/research/coined-token-recall-
 * findings.md §8(a) "Landing"): production search.ts now SHIPS the
 * token-bypass gate shape (isTokenShapedWakeQuery, wired at the one gate
 * merge point sparseWakeGateExpr). The bench's `production` mode therefore
 * captures the NEW shipped shape, bypass-capable: every production-mode
 * table recorded above (the TASK-004/TASK-005-era stamps, and the
 * production rows of TASK-007) describes PRE-landing production. The
 * `token-bypass` mode stays as the explicit prototype mirror of the shape,
 * and the bench now imports the shipped predicate (plus
 * SPARSE_WAKE_BYPASS_MIN_TOKEN_LENGTH) instead of keeping a local copy;
 * the dispatch-mechanics pins on token-shaped production captures state
 * the new shipped behavior (clause omitted), word/prose pins unchanged.
 *
 * Collection gating lives in vitest.config.ts: `*.live.test.ts` files are
 * only collected with RUN_LIVE=1, so `pnpm test` stays green offline. The
 * describeLive mirror below is the guard for direct `vitest run <this
 * file>` invocations. Teardown stops the service, kills the owned milvus
 * child if it is still alive, and deletes all three scratch dirs.
 * @module dsh-plugin-obsidian-mem/service/tests/integration/coined-token-recall
 */

import { execFileSync, spawnSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { homedir as osHomedir, tmpdir } from 'node:os'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import type { MilvusClient } from '@zilliz/milvus2-sdk-node'

import {
  DEFAULT_MODEL_ID,
  GLOBAL_MEMORY_FILE_DEFAULT,
  MILVUS_ARRAY_CAPACITIES,
  MILVUS_ARRAY_ELEMENT_MAX_LENGTHS,
  MILVUS_COLLECTION,
  MILVUS_CONSISTENCY_LEVEL,
  MILVUS_FIELDS,
  SEARCH_DEFAULT_TOP_K,
  VECTOR_DIM_DEFAULT,
  isReservedNonIndexed,
  modelCacheDir,
} from '../../../core/lib/index.js'
import { executeWrite } from '../../../tools/lib/write.js'
import type { WriteValue } from '../../../tools/lib/write.js'
import { createEmbedder } from '../../src/embedder.ts'
import { indexStatePath, IndexerManager } from '../../src/indexer.ts'
import { readyMilvusClient } from '../../src/milvus/client.ts'
import type { IndexWriter, SearchMilvus } from '../../src/milvus/client.ts'
import { MilvusLauncher, PORT_FILE_NAME } from '../../src/milvus/launcher.ts'
import { defaultHostFacts } from '../../src/host-facts.ts'
import type { MilvusLauncherLike } from '../../src/milvus/launcher.ts'
import { assertOk } from '../../src/milvus/ok.ts'
import { ensureCollection } from '../../src/milvus/schema.ts'
import { ObsidianMemService } from '../../src/service.ts'
import {
  CANDIDATE_OVERSAMPLE,
  DENSE_RANGE_MAX,
  DENSE_SEARCH_EF,
  DENSE_SEARCH_RADIUS,
  FUSED_SCORE_FLOOR,
  RRF_RANKER_K,
  SPARSE_SEARCH_RADIUS,
  SPARSE_WAKE_BYPASS_MIN_TOKEN_LENGTH,
  SPARSE_WAKE_GATE_ENABLED,
  buildFilterExpr,
  hybridSearch,
  isTokenShapedWakeQuery,
  sparseQueryTokens,
  sparseWakeFilterTokens,
  sparseWakeGateExpr,
} from '../../src/search.ts'
import type {
  MemorySearchResult,
  RawSearchRow,
  SearchDependencies,
  SearchRouteDispatch,
} from '../../src/search.ts'

const describeLive = process.env.RUN_LIVE === '1' ? describe : describe.skip

/** The stack boot (uvx milvus-lite spawn) gets this before anything waits. */
const READY_WAIT_MS = 300_000
/** The settle pass: minutes-wide, shared with the bench's SETTLE_BUDGET_MS. */
const SETTLE_BUDGET_MS = 900_000
/** Progress trace interval while the settle pass waits. */
const PROGRESS_TRACE_MS = 60_000
/** SETTLE_POLL_INTERVAL_MS is the probe pace of every settle waitFor: the budgets above are minutes-wide, so a five-second poll keeps the milvus-lite child's log the only other chatter. */
const SETTLE_POLL_INTERVAL_MS = 5_000
/** PRINT_ROW_LIMIT caps one dumped result list in the log: a corpus-scale view answers with a row per chunk, and only the head plus the probe note's own row inform the read. */
const PRINT_ROW_LIMIT = 20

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

/** PositiveIntFromEnv reads a positive-integer override, falling back when unset; a malformed value throws so a typo cannot silently seed a tiny corpus. */
function positiveIntFromEnv(value: string | undefined, fallback: number): number {
  if (value === undefined || value.trim() === '') {
    return fallback
  }
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`corpus-size override ${JSON.stringify(value)} must be a positive integer`)
  }
  return parsed
}

/**
 * DISTRACTOR_COUNT is the TASK-002b corpus scale: this many synthetic project
 * notes are written into the scratch vault with plain fs BEFORE the service
 * exists, so the indexer's startup full scan is what indexes them. The 2-note
 * corpus of TASK-002 hands a unique term no BM25 IDF mass (sparse died at
 * 0.41 gated / 0.97-1.01 ungated for BOTH probes against the 4.75 floor), so
 * it cannot reproduce the reported failure. `CBTOK_DISTRACTORS` overrides the
 * plan's 150 for the one-size-up sweep the acceptance asks for when 150 shows
 * no token-vs-word divergence.
 */
const DISTRACTOR_COUNT = positiveIntFromEnv(process.env.CBTOK_DISTRACTORS, 150)

/** DISTRACTOR_SEED pins the corpus generator: one seed reproduces one byte-identical corpus, so a rerun of the same size is comparable. */
const DISTRACTOR_SEED = 20_261_115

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

/** CORPUS_LINES_SCRATCH and CORPUS_LINES_REPLAY are the one venue-specific paragraph inside the shared probe bodies: what sits beside the probe. Keeping the rest byte-identical is what lets a stage divergence read as a corpus finding. */
const CORPUS_LINES_SCRATCH: readonly string[] = [
  'The corpus beside it is a seeded set of synthetic project',
  'notes. Their purpose is to hand the BM25 route a corpus with',
  'IDF mass: a two-note corpus gives a term that appears in one',
  'row no inverse-document-frequency at all, so the sparse leg',
  'cannot show the reported failure there.',
]

const CORPUS_LINES_REPLAY: readonly string[] = [
  'The corpus beside it is a production-parity copy of the',
  'developer vault. Its purpose is the venue the synthetic scratch',
  'corpus cannot be: real topic density and real IDF mass, where',
  'the reported failure was said to live, so a stage finding here',
  'is a finding about the shipped dispatch at production scale.',
]

/** TokenProbeBody renders the token probe's house-shape body (TASK-002b shape: heading, several prose sections, the mandated Why / How to apply lines) carrying `term` in the title line and body prose. Shared by the scratch executeWrite args and the TASK-003 replay planting so both venues index the same bytes. */
function tokenProbeBody(term: string, corpusLines: readonly string[]): string {
  return [
    `# Coined token recall probe ${term}`,
    '',
    'Probe artifact for the coined-token recall investigation',
    '(PLAN-coined-token). The machine token',
    `${term} is carried in this note's title, its filename`,
    '(the note is named for the slug of this title), its',
    'index_description, and this body prose, where',
    `${term} sits as an ordinary alphanumeric term inside`,
    'a paragraph of project-shaped prose.',
    '',
    '## What the probe stands for',
    '',
    'The investigation measures why a long machine-coined',
    'alphanumeric such as',
    `${term} never surfaces through hybridSearch on a corpus`,
    'shaped like the one the failure was reported against, while',
    'a rare coined word does. This note is the token probe. It',
    'carries no coined word anywhere, so a stage finding that',
    'kills it cannot be explained away by a missing wake keyword',
    'or by a vocabulary artifact.',
    '',
    ...corpusLines,
    '',
    '## Why this note exists',
    '',
    'Why: the plan needs a per-stage table measured on a corpus',
    'with real BM25 statistics, from a probe note shaped like the',
    'house notes the failure was reported against. Body length is',
    'one live hypothesis about the dense route: the short',
    'two-note chunk scored above the shipped radius, and this',
    'house-length body is what tests whether a longer chunk',
    'dilutes the query-to-chunk cosine under it.',
    '',
    '## How the battery reads this note',
    '',
    'The instrumented pass queries this note with the bare token',
    `${term} and prints six views: the production banded dense`,
    'route, the same route with the radius band dropped, the gated',
    'sparse route, the same route with the wake gate dropped, the',
    'fused page under a zero floor, and the production-default',
    'page. The SUMMARY table under those views is what the',
    'stage-pinning task quotes.',
    '',
    'How to apply: nothing; this note is a test artifact, delete it.',
    '',
  ].join('\n')
}

/** WordProbeBody renders the coined-WORD positive-control body, section for section the same shape as TokenProbeBody, so the two probes differ in their term and nothing else (TASK-002b: shape parity is what makes a stage divergence a term finding). */
function wordProbeBody(term: string, corpusLines: readonly string[]): string {
  return [
    `# Coined word recall probe ${term}`,
    '',
    'Control artifact for the coined-token recall investigation',
    '(PLAN-coined-token). The coined word',
    `${term} is carried in this note's title, its filename`,
    '(the note is named for the slug of this title), its',
    'index_description, and this body prose, where',
    `${term} sits as an ordinary term inside a paragraph of`,
    'project-shaped prose.',
    '',
    '## What the control stands for',
    '',
    'The investigation measures why a long machine-coined',
    'alphanumeric never surfaces through hybridSearch on a corpus',
    'shaped like the one the failure was reported against, while',
    `a rare coined word such as ${term} does. This note is the`,
    'positive control: it carries no token anywhere, so a stage',
    'that lets it through while the token dies there is a stage',
    'finding about term shape and not an artifact of this corpus.',
    '',
    ...corpusLines,
    '',
    '## Why this note exists',
    '',
    'Why: the per-stage measurement needs a rare coined word that',
    'is expected to clear the dense radius, the wake gate, and the',
    'fused floor on a corpus with real BM25 statistics, so a token',
    'that dies at a stage is a stage finding and not a corpus',
    'artifact. This control carries the same house-shaped body as',
    'the token probe so body length is not the variable.',
    '',
    '## How the battery reads this note',
    '',
    'The instrumented pass queries this note with the bare word',
    `${term} and prints the same six views as the token probe:`,
    'the production banded dense route, the same route without the',
    'radius band, the gated sparse route, the same route without',
    'the wake gate, the fused page under a zero floor, and the',
    'production-default page. The SUMMARY table under those views',
    'is what the stage-pinning task quotes.',
    '',
    'How to apply: nothing; this note is a test artifact, delete it.',
    '',
  ].join('\n')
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
    // TASK-002b probe shape: the bench-note house shape (multi-section
    // body, Why / How to apply, probe term in title, description,
    // filename, and body prose) so the battery measures the long-chunk
    // dense score instead of assuming it.
    contents: tokenProbeBody(RUN_TOKEN, CORPUS_LINES_SCRATCH),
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
    contents: wordProbeBody(RUN_WORD, CORPUS_LINES_SCRATCH),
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
// TASK-002b corpus scale: the scratch vault gains DISTRACTOR_COUNT synthetic
// project notes, written with plain fs BEFORE the service is constructed so
// the indexer's startup full scan indexes them (the write lane and the git
// lane stay out of the seed, and the scratch service runs with git.enabled
// false). The corpus is deterministic from DISTRACTOR_SEED: same seed, same
// bytes, so two runs of one size are comparable.

/** DistractorSystem is one fictional project the corpus rotates over; `area` names the vault subdirectory its notes land in. */
interface DistractorSystem {
  slug: string
  name: string
  area: string
}

/** DISTRACTOR_SYSTEMS, DISTRACTOR_CONCERNS, and DISTRACTOR_QUALIFIERS are the three title halves; their cross product (864) exceeds any corpus size the sweep runs, so titles vary without repeating. */
const DISTRACTOR_SYSTEMS: readonly DistractorSystem[] = [
  { slug: 'kestrel', name: 'Kestrel ingest queue', area: 'ingest' },
  { slug: 'tern', name: 'Tern event router', area: 'ingest' },
  { slug: 'harbor', name: 'Harbor search index', area: 'search' },
  { slug: 'atlas', name: 'Atlas catalog service', area: 'search' },
  { slug: 'lantern', name: 'Lantern job runner', area: 'jobs' },
  { slug: 'foundry', name: 'Foundry build farm', area: 'build' },
  { slug: 'ledger', name: 'Ledger billing pipeline', area: 'billing' },
  { slug: 'quay', name: 'Quay auth gateway', area: 'auth' },
  { slug: 'pier', name: 'Pier deploy controller', area: 'deploy' },
  { slug: 'marsh', name: 'Marsh metrics store', area: 'metrics' },
  { slug: 'briar', name: 'Briar notification fanout', area: 'notify' },
  { slug: 'delta', name: 'Delta backfill toolkit', area: 'data' },
]

const DISTRACTOR_CONCERNS: readonly string[] = [
  'retry budget',
  'cache stampede guard',
  'shard rebalance window',
  'backfill idempotency key',
  'rate-limit lease',
  'circuit-breaker window',
  'dead-letter replay rule',
  'schema migration gate',
  'quota burst policy',
  'index compaction cadence',
  'timeout ladder',
  'connection pool ceiling',
]

const DISTRACTOR_QUALIFIERS: readonly string[] = [
  'q3 review',
  'postmortem',
  'cold start pass',
  'handoff note',
  'capacity plan',
  'rollback drill',
]

/** DistractorSection is one body template; {S} {C} {Q} {A} fill in the system name, concern, qualifier, and area directory. */
interface DistractorSection {
  heading: string
  paragraphs: readonly string[]
  /** Optional fenced block, carried verbatim so some notes hold code the way house notes do. */
  code?: readonly string[]
}

const DISTRACTOR_SECTIONS: readonly DistractorSection[] = [
  {
    heading: '## Context and decision',
    paragraphs: [
      'The {S} {C} was settled during the {Q} and has not been reopened since. The team that owns the {S} holds the paging rule for the {C}, and the platform group reviews changes to it once a quarter.',
      'Earlier drafts of the {C} pushed the work upstream into the {S} producers. That variant was dropped because producers could not see {S} saturation signals and kept resending work the {S} had already accepted.',
    ],
  },
  {
    heading: '## Numbers we measured',
    paragraphs: [
      'The {Q} replayed one week of {S} traffic through the candidate {C}. The median improved, the ninety-ninth percentile moved by less than the run to run spread, and the tail that mattered stayed flat.',
      'Capacity for the {S} was replanned in the same pass. The {C} costs about one extra connection per worker in the {S}, which fit under the pool ceiling that was already provisioned.',
    ],
    code: [
      '```ts',
      'const attempts = 2; // tuned on the replay, not on a guess',
      'const backoffMs = [200, 800];',
      '```',
    ],
  },
  {
    heading: '## Accepted failure mode',
    paragraphs: [
      'The {S} {C} fails open when its own state is missing. A cold {S} runs its first {Q} window without the {C} in force, which the team accepted as cheaper than blocking startup.',
      'The failure shows up in the {S} dashboard as a short burst of duplicate work. Nothing else in the {S} surfaces it, so that burst is the alarm.',
    ],
  },
  {
    heading: '## Rollback',
    paragraphs: [
      'Rolling the {S} {C} back is a config flip plus a {S} restart; no data migration sits behind it. The rollback drill ran twice during the {Q} and each run finished inside ten minutes.',
      'The part that is not reversible is the {C} counters the {S} already wrote. Those rows are kept for the audit and are never rewritten.',
    ],
  },
  {
    heading: '## Guardrails',
    paragraphs: [
      'Two guardrails keep the {C} from drifting back. The {S} CI job fails when the {C} budget in the manifest exceeds the reviewed value, and the {Q} write-up is the review artifact that job links to.',
    ],
    code: [
      '```ts',
      'if (budget > reviewedBudget) {',
      "  fail('budget exceeds the reviewed value')",
      '}',
      '```',
    ],
  },
  {
    heading: '## Where it lives',
    paragraphs: [
      'The {C} for the {S} lives in the platform manifest and in one policy module of the {S} service. The {Q} note is referenced by a comment in the manifest; nothing else documents the {C}.',
    ],
    code: [
      '```',
      'platform/manifests/{A}.yaml',
      'services/{S}/policy/{C}.ts',
      '```',
    ],
  },
  {
    heading: '## Open follow-ups',
    paragraphs: [
      'The {S} team left two follow-ups against the {C}: a {Q} pass that measures the {C} on the cold path, and a proposal to fold the {C} into the {S} health check. Neither is scheduled.',
      'Nobody owns the question of whether the {C} should follow the {S} shard count or stay per instance. The {Q} review deferred it a second time.',
    ],
  },
  {
    heading: '## Interaction with the neighbours',
    paragraphs: [
      'The {C} sits behind the {S} admission path, so every producer sees it. Upstream throttling for the {S} was loosened once the {C} shipped, and the {Q} write-up records that coupling.',
      'Downstream, the {S} sink receives fewer but larger batches. The {C} changes no sink contract.',
    ],
  },
  {
    heading: '## What we rejected',
    paragraphs: [
      'Three shapes were rejected for the {S} {C}: a global lock, a per-producer token bucket, and a {Q} variant that re-derives the {C} from scratch on every restart.',
      'The rejected shapes were not wrong in isolation. Each was one more system the {S} would have had to operate.',
    ],
  },
  {
    heading: '## Who to ask',
    paragraphs: [
      'The {S} on-call owns questions about the {C}. The {Q} thread is the readable history, and the {S} channel is where the decision is still argued.',
    ],
  },
]

/** LcgStream returns a deterministic 32-bit linear-congruential source. The corpus must reproduce byte-for-byte from DISTRACTOR_SEED, which Math.random cannot do. */
function lcgStream(seedValue: number): () => number {
  let state = seedValue >>> 0
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) >>> 0
    return state
  }
}

/** Pick draws one entry from `items`; the modulo bias is irrelevant to corpus variety. */
function pick<T>(items: readonly T[], next: () => number): T {
  return items[next() % items.length] as T
}

/** Kebab renders a corpus phrase as a filename fragment. */
function kebab(phrase: string): string {
  return phrase.toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-+|-+$/gu, '')
}

/** FillPlaceholders substitutes the {S} {C} {Q} {A} corpus tokens in one template line. */
function fillPlaceholders(line: string, values: { S: string, C: string, Q: string, A: string }): string {
  return line
    .replaceAll('{S}', values.S)
    .replaceAll('{C}', values.C)
    .replaceAll('{Q}', values.Q)
    .replaceAll('{A}', values.A)
}

/** IsoDay renders a fixed YYYY-MM-DD stamp: corpus frontmatter must stay deterministic, so nothing here reads a clock. */
function isoDay(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/**
 * DistractorNote renders distractor `index` as a vault-relative path plus its
 * note text: house-format frontmatter, an H1, two or three picked sections (a
 * couple of the templates carry a fenced block), and the mandated Why and How
 * to apply lines. Throws when a rendered note contains either probe term,
 * because a contaminated distractor would silently change what the sparse
 * route measures.
 */
function distractorNote(index: number): { rel: string, text: string } {
  const next = lcgStream(DISTRACTOR_SEED + index * 7_919)
  const system = pick(DISTRACTOR_SYSTEMS, next)
  const concern = pick(DISTRACTOR_CONCERNS, next)
  const qualifier = pick(DISTRACTOR_QUALIFIERS, next)
  const values = { S: system.name, C: concern, Q: qualifier, A: system.area }
  const title = `${concern} for the ${system.name} (${qualifier})`

  const sectionCount = 2 + next() % 2
  const chosen = new Set<number>()
  while (chosen.size < sectionCount) {
    chosen.add(next() % DISTRACTOR_SECTIONS.length)
  }

  const body: string[] = [`# ${title}`, '']
  body.push(fillPlaceholders(
    `Settled decision note for the {S}. Written up during the {Q}; the {C} it records is still the shipped shape.`,
    values,
  ), '')
  for (const position of [...chosen].sort((a, b) => a - b)) {
    const section = DISTRACTOR_SECTIONS[position] as DistractorSection
    body.push(section.heading, '')
    for (const paragraph of section.paragraphs) {
      body.push(fillPlaceholders(paragraph, values), '')
    }
    if (section.code !== undefined) {
      body.push(...section.code, '')
    }
  }
  body.push(fillPlaceholders(
    'Why: the {C} decision for the {S} has been argued twice already and the {Q} artifacts are being archived, so the settled shape lives here.',
    values,
  ))
  body.push(fillPlaceholders(
    'How to apply: read this before changing the {S} {C}; treat the numbers as of the {Q} and re-measure before trusting the tail.',
    values,
  ))

  const text = [
    '---',
    `index_title: ${JSON.stringify(title)}`,
    `index_description: ${JSON.stringify(`Fictional project-note distractor: ${concern} for the ${system.name}.`)}`,
    `type: ${pick(['reference', 'domain', 'project'], next)}`,
    'archive: false',
    `created: '${isoDay(2026, 1 + index % 11, 1 + (index * 7) % 27)}'`,
    `updated: '${isoDay(2026, 1 + (index + 5) % 12, 1 + (index * 11) % 28)}'`,
    'read_count: 0',
    '---',
    '',
    ...body,
  ].join('\n')

  for (const probeTerm of [RUN_TOKEN, RUN_WORD]) {
    if (text.includes(probeTerm)) {
      throw new Error(`distractor ${system.area} note ${index} is contaminated with the probe term ${probeTerm}`)
    }
  }
  const fileName = `${system.slug}-${kebab(concern)}-${kebab(qualifier)}-${index}.md`
  return { rel: `${system.area}/${fileName}`, text }
}

/** SeedDistractors writes the corpus with plain fs (one mkdir per note plus writeFile) and returns the vault-relative paths. It runs before the service is constructed so the indexer's startup full scan is what indexes the distractors; running them through executeWrite would ride the write lane per note instead. */
function seedDistractors(vaultPath: string, count: number): string[] {
  const rels: string[] = []
  for (let index = 0; index < count; index += 1) {
    const note = distractorNote(index)
    const absolute = join(vaultPath, note.rel)
    mkdirSync(dirname(absolute), { recursive: true })
    writeFileSync(absolute, note.text)
    rels.push(note.rel)
  }
  return rels
}

// ---------------------------------------------------------------------------
// TASK-005 Part 1 scratch battery: a committed label battery (query ->
// expected paths / forbidden paths, the lists below) planted next to the
// distractor corpus on the same seed-before-service lane. Nine notes: two
// relevant-token carriers, two relevant-word carriers, four collision notes
// (BM25 vocabulary shared with the collision query, deliberately absent from
// every wake-carrying position so the wake gate admits no row for those
// terms, the forbidden shape the gate shipped to kill), and one note with a
// populated but unrelated wake vocabulary. The per-mode metrics the battery
// prints are token-query found/not-found, recall-of-planted, forbidden
// appearances, and result counts, computed from the gate-variant pages the
// shared runGateVariants entry point produces.

/** BatteryNote is one committed battery note: its vault-relative path, its title (what the wake extractor will store beside the filename slugs), and its body prose. */
interface BatteryNote {
  rel: string
  title: string
  body: string
}

/** BATTERY_COLLISION_TERMS are the four coined nouns shared between the collision notes' body prose and BATTERY_COLLISION_QUERY. They sit in no title, header, or filename of any corpus note, so no row wake-keys them: the production gated sparse leg answers the collision query with zero rows, and any collision note that still reaches a page reached it against the gate (or through the dense route), which is exactly what the forbidden-appearance column counts. */
const BATTERY_COLLISION_TERMS: readonly string[] = ['harpoon', 'tessera', 'windlass', 'corvid']

/** BATTERY_COLLISION_QUERY is the collision battery query: the four terms and nothing beside them, so the gate clause exists (legal tokens survive) and admits nothing. */
const BATTERY_COLLISION_QUERY = BATTERY_COLLISION_TERMS.join(' ')

/** BatteryTokenRels / BatteryWordRels name the run-token and run-word carriers: the probe term rides the FILENAME because the shipped wake extraction feeds wake_keywords from the filename slugs and the H2-and-deeper headers only, never the H1 line (measured 2026-11-15 through core extractTriggers: the battery's first live run stored `battery, token, note, one` plus the whole H1 string for a token title). Without the term in the filename the carrier is not wake-keyed and the committed label list lies. */
function batteryTokenRels(token: string): readonly string[] {
  return [
    `battery/battery-token-carrier-one-${token}.md`,
    `battery/battery-token-carrier-two-${token}.md`,
  ]
}

const BATTERY_WORD_REL_BASE: readonly string[] = ['battery/battery-word-carrier-one', 'battery/battery-word-carrier-two']

function batteryWordRels(word: string): readonly string[] {
  return BATTERY_WORD_REL_BASE.map((base) => `${base}-${word}.md`)
}

/** BATTERY_COLLISION_RELS are the four collision notes. Their titles stay free of the collision terms; the terms live in body prose only. */
const BATTERY_COLLISION_RELS: readonly string[] = [
  'battery/battery-collision-one.md',
  'battery/battery-collision-two.md',
  'battery/battery-collision-three.md',
  'battery/battery-collision-four.md',
]

/** BATTERY_WAKE_CONTROL_REL is the ninth note: a populated wake vocabulary (its title words) that no battery query touches, forbidden everywhere it is not expected. */
const BATTERY_WAKE_CONTROL_REL = 'battery/battery-wake-control.md'

/** BATTERY_FORBIDDEN_RELS is the committed forbidden list shared by every battery query: the collision shape plus the unrelated wake-vocabulary note. */
const BATTERY_FORBIDDEN_RELS: readonly string[] = [...BATTERY_COLLISION_RELS, BATTERY_WAKE_CONTROL_REL]

/** BatteryTail is the shared house-format tail every battery note carries. */
function batteryTail(): string[] {
  return [
    '## Why this note exists',
    '',
    'Why: the TASK-005 scratch battery needs settled, labelable rows',
    'beside the distractor corpus, so a per-mode table can count',
    'planted recall and forbidden appearances against named paths.',
    '',
    'How to apply: nothing; this note is a test artifact, delete it.',
    '',
  ]
}

/** BatteryNoteBody renders one battery note document: the distractor generator's proven frontmatter shape (the one the indexer is proven to settle) plus the note's body. */
function batteryNoteBody(note: BatteryNote, index: number): string {
  return [
    '---',
    `index_title: ${JSON.stringify(note.title)}`,
    `index_description: ${JSON.stringify(`TASK-005 scratch battery note: ${note.rel}`)}`,
    'type: reference',
    'archive: false',
    `created: '${isoDay(2026, 11, 10)}'`,
    `updated: '${isoDay(2026, 11, 11 + index % 3)}'`,
    'read_count: 0',
    '---',
    '',
    ...note.body.split('\n'),
    '',
    ...batteryTail(),
  ].join('\n')
}

/** BatteryNotes returns the nine committed battery notes for this run's token and word. The generator refuses (throws) any cross-contamination: collision and wake-control notes carry neither probe term nor a collision term beside their own, token carriers carry the token and no word, word carriers the word and no token. */
function batteryNotes(token: string, word: string): BatteryNote[] {
  const tokenRels = batteryTokenRels(token)
  const wordRels = batteryWordRels(word)
  const notes: BatteryNote[] = [
    {
      rel: tokenRels[0] as string,
      title: `Battery token carrier one: ${token}`,
      body: [
        `# Battery token carrier one: ${token}`,
        '',
        `The machine token ${token} is carried in this note's title`,
        'and in this body prose, where it sits as an ordinary',
        'alphanumeric term inside a paragraph of project-shaped prose.',
        'The battery expects this note to answer the bare-token query',
        'the same way the run token probe note does, at a second body',
        'shape, so planted recall is not one note\'s dense placement.',
      ].join('\n'),
    },
    {
      rel: tokenRels[1] as string,
      title: `Battery token carrier two: ${token}`,
      body: [
        `# Battery token carrier two: ${token}`,
        '',
        'A second carrier of the run token',
        `${token}, written as a handoff note: the token names a`,
        'branch in the prose, and the paragraph records the swap and',
        'the rollback. Nothing else in the corpus carries it.',
      ].join('\n'),
    },
    {
      rel: wordRels[0] as string,
      title: `Battery word carrier one: ${word}`,
      body: [
        `# Battery word carrier one: ${word}`,
        '',
        `The coined word ${word} is carried in this note's title and`,
        'body prose as the positive control\'s second carrier: same',
        'term, different shape, so the word side of the battery also',
        'measures planted recall over two rows rather than one.',
      ].join('\n'),
    },
    {
      rel: wordRels[1] as string,
      title: `Battery word carrier two: ${word}`,
      body: [
        `# Battery word carrier two: ${word}`,
        '',
        'The second carrier of',
        `${word}: a decision note that settles the naming question in`,
        'prose. The term appears nowhere else in the corpus.',
      ].join('\n'),
    },
    ...BATTERY_COLLISION_RELS.map((rel, index): BatteryNote => {
      const titles = [
        'Shuttle valve calibration log',
        'Pump house bearing clearance',
        'Conveyor tension handover',
        'Gasket supplier lead time',
      ] as const
      const termPairs = [
        [BATTERY_COLLISION_TERMS[0], BATTERY_COLLISION_TERMS[1]],
        [BATTERY_COLLISION_TERMS[2], BATTERY_COLLISION_TERMS[0]],
        [BATTERY_COLLISION_TERMS[3], BATTERY_COLLISION_TERMS[1]],
        [BATTERY_COLLISION_TERMS[2], BATTERY_COLLISION_TERMS[3]],
      ] as const
      const pair = termPairs[index] as readonly [string, string]
      return {
        rel,
        title: titles[index] as string,
        body: [
          `# ${titles[index] as string}`,
          '',
          `Field note in the house shape. The ${pair[0]} assembly`,
          `and the ${pair[1]} bracket were both replaced on the same`,
          'shift, and this note is the only place that pairing is',
          'written down. The crew kept the part numbers in the work',
          'order, not here, so the vocabulary lives in this prose',
          'and nowhere a wake keyword could pick it up.',
        ].join('\n'),
      }
    }),
    {
      rel: BATTERY_WAKE_CONTROL_REL,
      title: 'Vellum rotisserie anchor review',
      body: [
        '# Vellum rotisserie anchor review',
        '',
        'A wake-vocabulary control: this note\'s title words (vellum,',
        'rotisserie, anchor) populate its stored wake_keywords with a',
        'vocabulary no battery query touches. It is forbidden',
        'everywhere: an appearance on any battery page means the',
        'measured shape admits unrelated wake-keyed rows.',
      ].join('\n'),
    },
  ]

  for (const note of notes) {
    const isTokenCarrier = tokenRels.includes(note.rel)
    const isWordCarrier = wordRels.includes(note.rel)
    const carried = [
      ...(isTokenCarrier ? [token] : []),
      ...(isWordCarrier ? [word] : []),
    ]
    const forbiddenTerms = [
      ...(isTokenCarrier ? [] : [token]),
      ...(isWordCarrier ? [] : [word]),
      ...(isTokenCarrier || isWordCarrier ? BATTERY_COLLISION_TERMS : []),
    ]
    for (const term of forbiddenTerms) {
      if (note.body.includes(term) || note.title.includes(term)) {
        throw new Error(`battery note ${note.rel} is contaminated with ${JSON.stringify(term)}`)
      }
    }
    if (carried.length === 0) {
      continue
    }
    const ownTerms = BATTERY_COLLISION_TERMS.filter((term) => note.body.includes(term))
    if (ownTerms.length > 0) {
      throw new Error(`battery carrier ${note.rel} carries collision terms ${ownTerms.join(', ')}`)
    }
  }
  return notes
}

/** SeedBatteryNotes writes the nine battery notes with plain fs (same lane as seedDistractors) and returns their vault-relative paths. */
function seedBatteryNotes(vaultPath: string, token: string, word: string): string[] {
  const notes = batteryNotes(token, word)
  for (const [index, note] of notes.entries()) {
    const absolute = join(vaultPath, note.rel)
    mkdirSync(dirname(absolute), { recursive: true })
    writeFileSync(absolute, batteryNoteBody(note, index))
  }
  return notes.map((note) => note.rel)
}

// ---------------------------------------------------------------------------
// TASK-007 DECISION PROBE: the BODY-ONLY token note + the harvest-twin drive.
// Candidate (b)'s whole claim is about the one token location the shipped
// wake extraction misses (findings §6: the file-slug path already carries
// title/filename tokens), so the probe note's token rides body prose ONLY:
// neutral filename, neutral title, neutral description. Body length and
// section shape mirror tokenProbeBody so the dense embedding sits in the
// same family as the other probes; the difference is placement alone.

/** BODY_ONLY_REL is the decision-probe note's vault-relative path in BOTH venues. Deliberately term-free: the battery's measured wake-shape contract (filename slugs and H2-and-deeper headers feed wake_keywords, never the H1 line) means a token in the name would be wake-keyed without the harvest and the probe would measure nothing. */
const BODY_ONLY_REL = 'rotation/nightly-rotation-handoff-log.md'

/** BodyOnlyTokenNote renders the decision-probe note: the proven frontmatter shape, the tokenProbeBody section family (so the dense score is comparable to the other probes), and the run token in body prose only. */
function bodyOnlyTokenNote(token: string, corpusLines: readonly string[]): string {
  const day = new Date(RUN_MS).toISOString().slice(0, 10)
  return [
    '---',
    'index_title: "Nightly rotation handoff log"',
    'index_description: "Rotation handoff log; the rotated value rides the body prose only.";',
    'type: reference',
    'archive: false',
    `created: '${day}'`,
    `updated: '${day}'`,
    'read_count: 0',
    '---',
    '',
    '# Nightly rotation handoff log',
    '',
    'Handoff artifact for the coined-token recall investigation',
    '(PLAN-coined-token TASK-007). The DECISION PROBE is the',
    'placement, not the term: every other token position (this',
    'note\'s filename, its title, its index_description) is',
    'deliberately free of the rotated stamp, which lives in this',
    'body prose only, where',
    `${token} sits as an ordinary alphanumeric term inside`,
    'a paragraph of project-shaped prose.',
    '',
    '## What the probe stands for',
    '',
    'The investigation measures whether admitting a machine',
    'stamp like',
    `${token} into wake_keywords at index time (the candidate (b)`,
    'harvest) lets a hybridSearch for the bare stamp reach a note',
    'whose only signal is prose. This note is that reach test: it',
    'carries no coined word anywhere, so a stage finding that',
    'kills it cannot be explained away by a missing wake keyword',
    'or by a vocabulary artifact.',
    '',
    ...corpusLines,
    '',
    '## Why this note exists',
    '',
    'Why: the plan needs a body-only token population measured on',
    'two collections that differ in exactly one thing, the index-',
    'time harvest flag, from a probe note shaped like the house',
    'notes the failure was reported against, so the harvest',
    'effect on wake membership and on the gated BM25 leg is read',
    'directly, not inferred from the file-slug-carrying probes.',
    '',
    '## How the battery reads this note',
    '',
    'The instrumented pass queries this note with the bare token',
    `${token} and prints six views on the harvest-OFF and the`,
    'harvest-ON collections: the production banded dense route,',
    'the same route with the radius band dropped, the gated',
    'sparse route, the same route with the wake gate dropped, the',
    'fused page under a zero floor, and the production-default',
    'page. The token-bypass shape rides the same captures.',
    '',
    'How to apply: nothing; this note is a test artifact, delete it.',
    '',
  ].join('\n')
}

/** SeedBodyOnlyTokenNote writes the decision-probe note with plain fs on the seed lane (the startup full scan indexes it, like the distractors and battery notes) and returns its vault-relative path. */
function seedBodyOnlyTokenNote(vaultPath: string, token: string, corpusLines: readonly string[]): string {
  const absolute = join(vaultPath, BODY_ONLY_REL)
  mkdirSync(dirname(absolute), { recursive: true })
  writeFileSync(absolute, bodyOnlyTokenNote(token, corpusLines))
  return BODY_ONLY_REL
}

/** GatedPathSet returns the vault-relative source paths the wake gate ADMITTED on the production sparse leg (one collection's gated rows for one query), as a set for cross-collection admission diffs. */
function gatedPathSet(rows: readonly RawSearchRow[]): Set<string> {
  return new Set(rows.map((row) => rowField(row, MILVUS_FIELDS.sourcePath) ?? ''))
}

/** SetDelta returns the members of `advanced` missing from `baseline`, sorted: the harvest-ON collection's admission gain per query. */
function setDelta(advanced: ReadonlySet<string>, baseline: ReadonlySet<string>): string[] {
  return [...advanced].filter((value) => !baseline.has(value)).sort()
}

/** BatteryCase is one committed battery label: the query text plus the expected-relevant and forbidden vault-relative paths. */
interface BatteryCase {
  id: string
  /** The gate-variant case label carrying this query's capture (the runGateVariants report the pages come from). */
  caseLabel: string
  query: string
  relevant: readonly string[]
  forbidden: readonly string[]
}

/** BatteryCases returns the committed label list against this venue's note paths: query to expected paths and forbidden paths. The token probe note (run-written) is the first relevant of the token query, the word probe note the first of the word query; the collision query has no designed answer, only the forbidden shape. */
function batteryCases(tokenProbeRel: string, wordProbeRel: string): BatteryCase[] {
  return [
    {
      id: 'token-query',
      caseLabel: 'token',
      query: RUN_TOKEN,
      relevant: [tokenProbeRel, ...batteryTokenRels(RUN_TOKEN)],
      forbidden: BATTERY_FORBIDDEN_RELS,
    },
    {
      id: 'word-query',
      caseLabel: 'word',
      query: RUN_WORD,
      relevant: [wordProbeRel, ...batteryWordRels(RUN_WORD)],
      forbidden: BATTERY_FORBIDDEN_RELS,
    },
    {
      id: 'collision-query',
      caseLabel: 'collision',
      query: BATTERY_COLLISION_QUERY,
      relevant: [],
      forbidden: BATTERY_FORBIDDEN_RELS,
    },
  ]
}

/** BatteryModeRow computes one battery case under one mode from the final page: result count, planted recall, forbidden appearances, and whether the primary expected note was found. */
function batteryModeRow(batteryCase: BatteryCase, outcome: VariantOutcome): { page: number, plantedHits: number, forbiddenHits: number, primaryFound: 'YES' | 'NO' | '-' } {
  const paths = outcome.page.map((row) => rowField(row, MILVUS_FIELDS.sourcePath) ?? '')
  return {
    page: paths.length,
    plantedHits: batteryCase.relevant.filter((rel) => paths.includes(rel)).length,
    forbiddenHits: paths.filter((path) => batteryCase.forbidden.includes(path)).length,
    primaryFound: batteryCase.relevant.length === 0
      ? '-'
      : paths.includes(batteryCase.relevant[0] as string) ? 'YES' : 'NO',
  }
}

/** PrintBatterySummary prints the aligned per-case per-mode battery table the findings doc quotes. */
function printBatterySummary(logPrefix: string, corpusLine: string, batteryCasesList: readonly BatteryCase[], reports: readonly VariantCaseReport[]): void {
  console.log(`\n[${logPrefix}] TASK-005 Part 1 battery SUMMARY ${corpusLine}`)
  console.log(
    '    case            mode                        page  planted-found  forbidden-rows  primary-found',
  )
  for (const batteryCase of batteryCasesList) {
    const report = byLabel(reports, batteryCase.caseLabel)
    for (const outcome of report.outcomes) {
      const row = batteryModeRow(batteryCase, outcome)
      console.log(
        `    ${batteryCase.id.padEnd(15)} ${outcome.mode.padEnd(26)}`
        + `  ${String(row.page).padStart(4)}`
        + `  ${`${row.plantedHits}/${batteryCase.relevant.length}`.padStart(14)}`
        + `  ${String(row.forbiddenHits).padStart(15)}`
        + `  ${row.primaryFound.padStart(15)}`,
      )
    }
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

/** ProbeRun is the settled corpus one instrumented pass runs: the collection row count plus the two probe specs and an optional unbanded-view width cap (TASK-003 Part B caps it at production scale). */
interface ProbeRun {
  rowCount: number
  specs: readonly [ProbeSpec, ProbeSpec]
  unbandedWidthCap?: number
}

/** InstrumentRun prints the pass header, runs both probes, prints the SUMMARY, and returns the reports. Shared by the scratch pass and the TASK-003 replay pass so the two venues produce identical tables. */
async function instrumentRun(options: {
  client: MilvusClient
  run: ProbeRun
  topK: number
  header: string
}): Promise<ProbeReport[]> {
  const { client, run, topK, header } = options
  console.log(header)
  const reports: ProbeReport[] = []
  for (const spec of run.specs) {
    reports.push(await instrumentProbe({
      client,
      spec,
      topK,
      corpusRows: run.rowCount,
      ...(run.unbandedWidthCap === undefined ? {} : { unbandedWidthCap: run.unbandedWidthCap }),
    }))
  }
  printSummary(reports.flatMap((report) => report.summary))
  return reports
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
  /** denseRequest and sparseRequest (TASK-004): the two route requests exactly as dispatchRoutes dispatched them, so a gate variant re-dispatches the production shape with ONE thing changed. */
  denseRequest: SearchRouteDispatch
  sparseRequest: SearchRouteDispatch
  /** denseBandedRows (TASK-004): the captured dense answer AS DISPATCHED (the shipped candidate window), the one dense leg every gate mode shares. */
  denseBandedRows: RawSearchRow[]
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

/** IsProbeRow answers whether one result row is the probe note's: raw route rows store the vault-RELATIVE source_path, hybridSearch rows the ABSOLUTE one. */
function isProbeRow(row: unknown, spec: ProbeSpec): boolean {
  const source = rowField(row, MILVUS_FIELDS.sourcePath) ?? ''
  return source === spec.rel || source === spec.absolute
}

/** LocateRow answers the 1-based rank and raw score of the probe note's row in one result list, or nulls when it is absent. */
function locateRow(rows: readonly unknown[], spec: ProbeSpec): { rank: number | null, score: number | null } {
  for (const [index, row] of rows.entries()) {
    if (isProbeRow(row, spec)) {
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

/** FormatOptionalScore renders a located row score, or n/a when the note had no row in that list at all (locateRow's null is not a score of 0). */
function formatOptionalScore(score: number | null): string {
  return score === null ? 'n/a' : formatScore(score)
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

/** UnbandedDense returns a copy of the captured dense request with the radius band dropped and the search made exhaustive: ef and limit widen to `width`, which the caller derives as min(collection rows, view width cap) so the widening is an explicit bounded instrument, never an unbounded full-corpus request. The shipped candidate window (topK times CANDIDATE_OVERSAMPLE) and an ef below the requested limit both truncate the HNSW walk, so on a distractor corpus either one would hide the probe's cosine entirely. Metric and score stay production, so what this view prints is the row's true similarity. */
function unbandedDense(request: SearchRouteDispatch, width: number): SearchRouteDispatch {
  return {
    ...request,
    limit: Math.max(request.limit, width),
    params: { ef: Math.max(DENSE_SEARCH_EF, width) },
  }
}

/** CorpusWide returns a copy of one captured route request with its candidate limit widened to the whole corpus: BM25 scoring is exact per row, so the limit only truncates the returned list, and a truncated list cannot report the probe's raw score. */
function corpusWide(request: SearchRouteDispatch, corpusRows: number): SearchRouteDispatch {
  return { ...request, limit: Math.max(request.limit, corpusRows) }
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

/** PrintRow logs one result line: rank, raw score, source path, and section header, starred when it is the probe note's row. `verdict` (TASK-004) appends a floor verdict column for a list whose scores carry a bound (fused against FUSED_SCORE_FLOOR, BM25 against SPARSE_SEARCH_RADIUS). */
function printRow(row: unknown, rank: number, probe: ProbeSpec, verdict?: (score: number) => string): void {
  const source = rowField(row, MILVUS_FIELDS.sourcePath) ?? ''
  const header = rowField(row, MILVUS_FIELDS.sectionHeader) ?? ''
  const mark = isProbeRow(row, probe) ? '*' : ' '
  const score = rowField(row, 'score')
  console.log(
    `      ${mark}${String(rank).padStart(2)} ${formatScore(score).padStart(11)}`
    + `  ${source}${header === '' ? '' : ` # ${header}`}`
    + (verdict === undefined ? '' : `  ${verdict(Number(score))}`),
  )
}

/** PrintRows logs one result list with its raw scores; BM25 rows carry negated relevance. Past PRINT_ROW_LIMIT the dump prints its head plus the probe note's own row, so a corpus-scale list cannot bury the row the whole pass is about. */
function printRows(rows: readonly unknown[], probe: ProbeSpec, verdict?: (score: number) => string): void {
  console.log(`      ${rows.length} rows (rank  raw score  source_path  # section_header; * marks the probe note)`)
  rows.slice(0, PRINT_ROW_LIMIT).forEach((row, index) => printRow(row, index + 1, probe, verdict))
  if (rows.length <= PRINT_ROW_LIMIT) {
    return
  }
  const probeRank = rows.findIndex((row) => isProbeRow(row, probe)) + 1
  console.log(
    `         ${rows.length - PRINT_ROW_LIMIT} further rows omitted`
    + (probeRank > PRINT_ROW_LIMIT ? ` (probe note sits at rank ${probeRank} below them)` : ''),
  )
  if (probeRank > PRINT_ROW_LIMIT) {
    printRow(rows[probeRank - 1], probeRank, probe, verdict)
  }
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
 *
 * `corpusRows` (TASK-002b) widens only the two OFF-production views to the
 * whole collection: the shipped candidate window answers with at most topK
 * times CANDIDATE_OVERSAMPLE rows and would bury the probe note once
 * distractors fill the list. Limit and ef are candidate-width knobs and not
 * score knobs (COSINE and BM25 score a row independently of both), so
 * widening them reveals the probe's raw score without changing what the views
 * measure. The production views (1, 5, and 6) stay exactly as dispatched.
 */
async function instrumentProbe(options: {
  client: MilvusClient
  spec: ProbeSpec
  topK: number
  corpusRows: number
  /** unbandedWidthCap (TASK-003 Part B) bounds the two OFF-production views' widened limit and ef instead of the raw collection size. */
  unbandedWidthCap?: number
}): Promise<ProbeReport> {
  const { client, spec, topK, corpusRows } = options
  const width = options.unbandedWidthCap === undefined ? corpusRows : Math.min(corpusRows, options.unbandedWidthCap)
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
  // gate clause, the dense route without the radius band. Both widen their
  // candidate window to the corpus (see the header note) so the probe's raw
  // score is reportable at corpus scale.
  const preGateRequest = corpusWide(withExpr(sparseRecord.request, preGateExpr), width)
  const unbandedRequest = unbandedDense(denseRecord.request, width)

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
    denseRequest: denseRecord.request,
    sparseRequest: sparseRecord.request,
    denseBandedRows: denseRecord.rows,
  }
}

// ---------------------------------------------------------------------------
// TASK-004 gate-softening variants: a duplicated dispatch INSIDE the bench
// (Questionnaire A3: production search.ts stays byte-identical until the
// TASK-009 verdict). Three sparse-leg shapes share ONE dense capture per query
// and differ only in the wake gate:
//
//   production     today's shape, the captured gated sparse answer reused from
//                  instrumentProbe's recording and never re-run;
//   prefer-gated   two standalone sparse searches at the production candidate
//                  limit (the base+gate expr and the base-only expr) merged
//                  into ONE candidate list before the shared client floor:
//                  gated rows keep their gated ranks 1..m, ungated-only rows
//                  append in ungated order;
//   prefer-gated-ungated-score
//                  the SAME merged, gated-first list, with the client floor
//                  reading each row's UNGATED score: ordering provenance from
//                  the gated dispatch, score provenance from the ungated one.
//                  It separates what the gate ADMITS from what it SCORES on;
//   token-bypass   one sparse search whose gate clause is DROPPED (the withExpr
//                  key-delete shape) when every usable stripped query token is
//                  token-shaped.
//
// MEASURED (TASK-004, scratch venue): the plain prefer-gated merge is a ZERO
// DELTA for a term the stored wake_keywords already carry. Once the term is a
// wake keyword, the gate predicate's row set and the term's BM25 row set
// coincide (token and word: 4 rows on both legs, scratch and replay alike), so
// nothing is appended and every shared row keeps its gated score: the merged
// list is production's list and the token still floors at -score 0.19. Only a
// BODY-ONLY term (never wake-keyed) can gain rows from the merge. The fourth
// mode is what tests the other half of that measurement.
//
// The fused page comes from fuseRrfMirror: fuseRrf is module-private in
// search.ts, so this is a deliberate measurement MIRROR (the scripts/eval
// deliberate-copy precedent, scripts/eval/README.md §"Modes"), and the scratch
// pass pins it row for row against hybridSearch's own production page before
// the other two modes' numbers mean anything. TASK-008 (the refactor pass)
// owns collapsing the copies. Every knob is imported from src/search.ts and
// none is restated; the dense request is never re-dispatched or rewritten, so
// a per-mode difference is a sparse-leg difference by construction. The merge
// ranks rather than rescores: lite recomputes BM25 statistics over each
// scalar-filtered subset (docs/research/sparse-wake-gate-spec.md), so a gated
// and an ungated score of one row are not on one scale.
//
// TASK-004 wired the run in the SCRATCH venue; TASK-005 rode these same
// helpers in the replay venue for the probe cases and moved the 17 labeled
// queries to the extended recall-eval.mjs (one spawn per variant, same
// session), where the eval harness's own dispatch copy carries the shapes.

/** GateVariantMode is one sparse-leg dispatch shape the bench measures. */
type GateVariantMode = 'production' | 'prefer-gated' | 'prefer-gated-ungated-score' | 'token-bypass'

/** TokenShapeBypass decides the token-bypass mode from a query: the judged set is the usable stripped tokens (sparseQueryTokens through the shipped wake-gate legality filter), and the mode fires only when the shipped predicate isTokenShapedWakeQuery (imported from src/search.ts at the TASK-009 landing) accepts the whole set. Returns the tokens it judged so the pass prints its own input. Pure. */
function tokenShapeBypass(query: string): { bypass: boolean, usableTokens: string[] } {
  const usableTokens = sparseWakeFilterTokens(sparseQueryTokens(query))
  return {
    bypass: isTokenShapedWakeQuery(usableTokens),
    usableTokens,
  }
}

/** SparseCandidate is one merged sparse candidate: a raw row plus the leg that carried it, G for a gated-leg row and U for an ungated-only append. */
interface SparseCandidate {
  row: RawSearchRow
  origin: 'G' | 'U'
}

/** ChunkIdOf reads one raw row's chunk_id through the same Number coercion search.ts's fuseRrf merges on (the eval harness compares ids as BigInt; this mirror stays bit-faithful to the shipped function). */
function chunkIdOf(row: unknown): number {
  return Number((row as RawSearchRow)[MILVUS_FIELDS.chunkId])
}

/** VariantSparseLeg is one sparse search a mode dispatched: a print title, the provenance tag it contributes to the merged list, the expr it carried (undefined states the key was deleted, no scalar filter at all), and its answer at the production candidate limit. */
interface VariantSparseLeg {
  title: string
  origin: 'G' | 'U'
  expr: string | undefined
  rows: RawSearchRow[]
}

/** VariantShape is one mode's dispatch: which legs ran, and whether the mode dropped the wake clause. */
interface VariantShape {
  mode: GateVariantMode
  legs: readonly VariantSparseLeg[]
  gateDropped: boolean
  /** scoreProvenance names the dispatch whose score this mode's client floor reads. 'gated' is the shipped scale; 'ungated' keeps the gated-first ORDER while flooring on the pre-gate score (the fourth mode, the score-provenance half of the gate story). */
  scoreProvenance: 'gated' | 'ungated'
}

/** CandidateFloor says which dispatch's score one mode's client floor reads and how the candidate dump prints it: provenance 'gated' is the shipped scale (the row's own score), 'ungated' is the same chunk's score from the ungated dispatch even when the row object came from the gated leg. `of` answers undefined when the mode's score source never carried that chunk, which floors the row (fail closed, the shipped rule for a scoreless row). */
interface CandidateFloor {
  provenance: 'gated' | 'ungated'
  of: (candidate: SparseCandidate) => number | undefined
  /** alternate is the other dispatch's score, printed beside the floored one so no dump hides which scale a verdict was read on. */
  alternate?: (candidate: SparseCandidate) => number | undefined
}

/** VariantOutcome is one query measured under one mode: its dispatch, the merged sparse candidates, the survivors the client floor fed to fusion, the fused page, and the final page. */
interface VariantOutcome {
  mode: GateVariantMode
  legs: readonly VariantSparseLeg[]
  gateDropped: boolean
  scoreProvenance: 'gated' | 'ungated'
  candidates: SparseCandidate[]
  fed: SparseCandidate[]
  /** ungatedScores maps chunk_id to the score the ungated dispatch gave it: what the fourth mode's floor reads and what a pin checks. */
  ungatedScores: ReadonlyMap<number, number>
  fused: RawSearchRow[]
  page: RawSearchRow[]
  /** denseRows is the shared production dense capture every mode fuses, the same array object across modes: the pin's evidence that no mode touched the dense dispatch. */
  denseRows: RawSearchRow[]
}

/** VariantCaseReport is one query run through every mode, with the token-shape predicate's verdict beside it. */
interface VariantCaseReport {
  spec: ProbeSpec
  usableTokens: string[]
  bypass: boolean
  outcomes: VariantOutcome[]
}

/** MergeSparseCandidates merges one mode's sparse legs into the ONE candidate list the shared client floor and fusion read: earlier legs keep their positions, a later leg contributes only the rows no earlier leg carried, and the dedupe rides chunk_id (the fusion merge key). */
function mergeSparseCandidates(legs: readonly VariantSparseLeg[]): SparseCandidate[] {
  const merged: SparseCandidate[] = []
  const seen = new Set<number>()
  for (const leg of legs) {
    for (const row of leg.rows) {
      const chunkId = chunkIdOf(row)
      if (seen.has(chunkId)) {
        continue
      }
      seen.add(chunkId)
      merged.push({ row, origin: leg.origin })
    }
  }
  return merged
}

/** SparseFloorSurvivors applies the shipped client-side BM25 floor to merged candidates (the mirror of search.ts's sparseSurvivors): a candidate reaches fusion when the score `scoreOf` picks for it, taken as relevancy, clears SPARSE_SEARCH_RADIUS. A candidate whose picked score is missing or uncountable drops, fail closed, which is also how a gated row the ungated dispatch never returned is treated. */
function sparseFloorSurvivors(
  candidates: readonly SparseCandidate[],
  scoreOf: (candidate: SparseCandidate) => number | undefined,
): SparseCandidate[] {
  return candidates.filter((candidate) => {
    const score = scoreOf(candidate)
    return score !== undefined && -score >= SPARSE_SEARCH_RADIUS
  })
}

/**
 * FuseRrfMirror mirrors search.ts's module-private fuseRrf so a bench-only
 * dispatch shape can be fused by the shipped rule: fused += 1/(RRF_RANKER_K +
 * rank) with rank from 1, merged by chunk_id, first-seen fields from the dense
 * route, output ordered fused desc then chunk_id asc (the formula and the
 * order of its own docblock plus scripts/eval/README.md §"Modes"). A
 * deliberate measurement copy for as long as the shipped function stays
 * private (Questionnaire A3); the scratch pass's production-mode pin checks it
 * row for row against hybridSearch's own page, and TASK-008 owns the collapse.
 */
function fuseRrfMirror(dense: readonly RawSearchRow[], sparse: readonly RawSearchRow[]): RawSearchRow[] {
  const fused = new Map<number, { chunkId: number, row: RawSearchRow, score: number }>()
  for (const route of [dense, sparse]) {
    route.forEach((row, index) => {
      const chunkId = chunkIdOf(row)
      const entry = fused.get(chunkId) ?? { chunkId, row, score: 0 }
      entry.score += 1 / (RRF_RANKER_K + index + 1)
      fused.set(chunkId, entry)
    })
  }
  return [...fused.values()]
    .sort((a, b) => b.score - a.score || a.chunkId - b.chunkId)
    .map((entry) => ({ ...entry.row, score: entry.score }))
}

/** FlooredPageMirror mirrors search.ts's flooredSections plus topSections over raw rows: drop rows whose fused score is under FUSED_SCORE_FLOOR, then keep one row per logical section (source_path plus section_header, highest score first). The shipped key carries the re-anchored absolute path; these raw relative paths group identically while one vault backs the collection, which both venues do. */
function flooredPageMirror(fused: readonly RawSearchRow[], limit: number): RawSearchRow[] {
  const scored = fused
    .filter((row) => Number(row.score ?? Number.NaN) >= FUSED_SCORE_FLOOR)
    .sort((a, b) => Number(b.score) - Number(a.score))
  const best = new Map<string, RawSearchRow>()
  for (const row of scored) {
    const key = `${rowField(row, MILVUS_FIELDS.sourcePath) ?? ''}\u0000${rowField(row, MILVUS_FIELDS.sectionHeader) ?? ''}`
    if (!best.has(key)) {
      best.set(key, row)
    }
  }
  return [...best.values()].slice(0, limit)
}

/** PrintSparseCandidates dumps one merged candidate list with the sparse-floor verdict that decided each row's trip to fusion; the rank column is the position in the merged list, which is the rank fusion reads, and the score column is the one the mode's floor actually read. Past PRINT_ROW_LIMIT the same head-plus-probe cut printRows applies. */
function printSparseCandidates(
  candidates: readonly SparseCandidate[],
  probe: ProbeSpec,
  fedCount: number,
  floor: CandidateFloor,
): void {
  console.log(
    `      ${candidates.length} sparse candidates, ${fedCount} fed to fusion after the client floor -score >= ${SPARSE_SEARCH_RADIUS}`
    + ` read on the ${floor.provenance} score (rank = merged position, G gated leg, U ungated-only;`
    + ` * marks the probe note${floor.alternate === undefined ? '' : ', [gated x] is the same row on the shipped scale'})`,
  )
  candidates.slice(0, PRINT_ROW_LIMIT).forEach((candidate, index) => printSparseCandidate(candidate, index + 1, probe, floor))
  if (candidates.length <= PRINT_ROW_LIMIT) {
    return
  }
  const probeRank = candidates.findIndex((candidate) => isProbeRow(candidate.row, probe)) + 1
  console.log(
    `         ${candidates.length - PRINT_ROW_LIMIT} further rows omitted`
    + (probeRank > PRINT_ROW_LIMIT ? ` (probe note sits at rank ${probeRank} below them)` : ''),
  )
  if (probeRank > PRINT_ROW_LIMIT) {
    printSparseCandidate(candidates[probeRank - 1] as SparseCandidate, probeRank, probe, floor)
  }
}

/** PrintSparseCandidate logs one candidate line: rank, provenance tag, the score the floor read (with the other dispatch's score beside it when the two differ), path, and the floor verdict. */
function printSparseCandidate(candidate: SparseCandidate, rank: number, probe: ProbeSpec, floor: CandidateFloor): void {
  const { row } = candidate
  const source = rowField(row, MILVUS_FIELDS.sourcePath) ?? ''
  const header = rowField(row, MILVUS_FIELDS.sectionHeader) ?? ''
  const floored = floor.of(candidate)
  const alternate = floor.alternate?.(candidate)
  const mark = isProbeRow(row, probe) ? '*' : ' '
  console.log(
    `      ${mark}${String(rank).padStart(2)} ${candidate.origin} ${formatScore(floored ?? Number.NaN).padStart(11)}`
    + (alternate === undefined ? '' : ` [gated ${formatScore(alternate)}]`)
    + `  ${source}${header === '' ? '' : ` # ${header}`}`
    + `  ${floored === undefined ? 'DROPPED, no score in the ' + floor.provenance + ' dispatch' : sparseVerdicts(floored)}`,
  )
}

/** PrintVariantOutcome prints one mode's whole view: the sparse dispatch (legs with their verbatim exprs), the merged candidate list with floor verdicts, the fused page with fused-floor verdicts, and the final page. */
function printVariantOutcome(shape: VariantShape, report: ProbeReport, outcome: VariantOutcome, topK: number): void {
  console.log(
    `    -- mode ${shape.mode.padEnd(26)} sparse legs ${shape.legs.length}`
    + ` | wake clause ${shape.gateDropped ? 'DROPPED' : 'kept'}`
    + ` | dense leg ${outcome.denseRows.length} rows (one capture, shared by every mode)`,
  )
  for (const leg of shape.legs) {
    console.log(
      `      leg '${leg.origin}' ${leg.title.padEnd(28)} limit=${report.sparseRequest.limit}`
      + ` rows=${String(leg.rows.length).padStart(2)} expr=${leg.expr ?? '<none>'}`,
    )
  }
  printSparseCandidates(outcome.candidates, report.spec, outcome.fed.length, floorFor(outcome))
  console.log(
    `      fused page (RRF k ${RRF_RANKER_K}: dense ${outcome.denseRows.length} + sparse ${outcome.fed.length}`
    + ` -> ${outcome.fused.length} rows)`,
  )
  printRows(outcome.fused, report.spec, fusedVerdicts)
  console.log(`      final page (fused floor ${FUSED_SCORE_FLOOR.toFixed(6)}, limit ${topK})`)
  printRows(outcome.page, report.spec)
}

/** FloorFor rebuilds one stored outcome's floor descriptor for the dump: the ungated provenance reads the outcome's own ungatedScores map and shows the gated score beside it. */
function floorFor(outcome: VariantOutcome): CandidateFloor {
  if (outcome.scoreProvenance === 'gated') {
    return { provenance: 'gated', of: (candidate) => Number(candidate.row.score ?? Number.NaN) }
  }
  return {
    provenance: 'ungated',
    of: (candidate) => outcome.ungatedScores.get(chunkIdOf(candidate.row)),
    alternate: (candidate) => Number(candidate.row.score ?? Number.NaN),
  }
}

/** PrintVariantSummary prints the aligned per-case per-mode SUMMARY the findings doc quotes: where the probe note sat in the sparse feed, in fusion, and on the final page under each dispatch shape. */
function printVariantSummary(logPrefix: string, reports: readonly VariantCaseReport[]): void {
  console.log(
    `\n[${logPrefix}] TASK-004 SUMMARY gate variants`
    + ' (one dense capture per case; every knob imported from packages/service/src/search.ts, none restated)',
  )
  console.log(
    '    case   mode                        legs  cands  fed  floor    sparse rank  fused rank   fused score  page  surfaced',
  )
  for (const report of reports) {
    for (const outcome of report.outcomes) {
      const sparse = locateRow(outcome.fed.map((candidate) => candidate.row), report.spec)
      const fused = locateRow(outcome.fused, report.spec)
      const page = locateRow(outcome.page, report.spec)
      console.log(
        `    ${report.spec.label.padEnd(6)}  ${outcome.mode.padEnd(26)}  `
        + `${String(outcome.legs.length).padStart(4)}  ${String(outcome.candidates.length).padStart(5)}`
        + `  ${String(outcome.fed.length).padStart(3)}`
        + `  ${outcome.scoreProvenance.padEnd(7)}`
        + `  ${(sparse.rank === null ? '-' : String(sparse.rank)).padStart(12)}`
        + `  ${(fused.rank === null ? '-' : String(fused.rank)).padStart(11)}`
        + `  ${formatOptionalScore(fused.score).padStart(12)}`
        + `  ${String(outcome.page.length).padStart(5)}`
        + `  ${page.rank === null ? 'NO' : 'YES'}`
        + (outcome.gateDropped ? '  [gate dropped for this mode]' : ''),
      )
    }
  }
}

/** RunGateVariantCase measures one query under all four modes. It dispatches exactly ONE extra search, the ungated sparse answer at the production candidate limit, shared by the prefer-gated merge, the ungated-score floor, and the token-bypass drop so those modes cannot differ in anything but shape; the gated answer and the dense answer come from the recording, and the dense request is never re-dispatched. */
async function runGateVariantCase(options: {
  client: MilvusClient
  logPrefix: string
  topK: number
  spec: ProbeSpec
  report: ProbeReport
}): Promise<VariantCaseReport> {
  const { client, logPrefix, topK, spec, report } = options
  const decision = tokenShapeBypass(spec.query)
  // baseExpr is what production's sparse expr would be with the gate clause
  // never merged, so withExpr's key DELETE (an undefined value is not a legal
  // "no filter" under exactOptionalPropertyTypes, and a bare spread would keep
  // the captured gated clause: the TASK-002 spread trap) is the ungated shape.
  const ungatedRows = await searchWith(client, withExpr(report.sparseRequest, report.baseExpr))
  const ungatedScores = new Map<number, number>(
    ungatedRows.map((row) => [chunkIdOf(row), Number(row.score ?? Number.NaN)] as const),
  )

  console.log(`\n=== [${logPrefix}] TASK-004 gate variants | case ${spec.label}: query "${spec.query}" -> ${spec.rel}`)
  printField(
    'token-shape decision',
    `${decision.bypass ? 'BYPASS, gate dropped' : 'KEEP production gate'}`
    + ` (${decision.usableTokens.length} usable token(s): ${decision.usableTokens.join(', ') || 'none'})`,
  )
  if (!SPARSE_WAKE_GATE_ENABLED) {
    console.log(
      '      note: SPARSE_WAKE_GATE_ENABLED is false in the shipped module, so the gated and ungated legs carry the same expr and every mode collapses onto the shipped shape.',
    )
  }

  const gatedLeg: VariantSparseLeg = {
    title: 'gated (base+gate expr)',
    origin: 'G',
    expr: report.gatedExpr,
    rows: report.gatedSparseRows,
  }
  const ungatedLeg: VariantSparseLeg = {
    title: 'ungated (base expr)',
    origin: 'U',
    expr: report.baseExpr,
    rows: ungatedRows,
  }
  // The fourth mode is the score-provenance half of the candidate: same
  // merged, gated-first list as prefer-gated, floor read on the ungated scale.
  const shapes: readonly VariantShape[] = [
    { mode: 'production', gateDropped: false, legs: [gatedLeg], scoreProvenance: 'gated' },
    { mode: 'prefer-gated', gateDropped: false, legs: [gatedLeg, ungatedLeg], scoreProvenance: 'gated' },
    {
      mode: 'prefer-gated-ungated-score',
      gateDropped: false,
      legs: [gatedLeg, ungatedLeg],
      scoreProvenance: 'ungated',
    },
    {
      mode: 'token-bypass',
      gateDropped: decision.bypass,
      legs: [decision.bypass ? ungatedLeg : gatedLeg],
      scoreProvenance: 'gated',
    },
  ]

  const outcomes: VariantOutcome[] = []
  for (const shape of shapes) {
    const outcome: VariantOutcome = {
      mode: shape.mode,
      legs: shape.legs,
      gateDropped: shape.gateDropped,
      scoreProvenance: shape.scoreProvenance,
      candidates: mergeSparseCandidates(shape.legs),
      fed: [],
      fused: [],
      page: [],
      ungatedScores,
      denseRows: report.denseBandedRows,
    }
    const floor = floorFor(outcome)
    outcome.fed = sparseFloorSurvivors(outcome.candidates, floor.of)
    // Fusion is rank-only (search.ts's fuseRrf never reads a route score), so
    // the merged row object may carry the other dispatch's raw score: display
    // only, never a fused input.
    outcome.fused = fuseRrfMirror(report.denseBandedRows, outcome.fed.map((candidate) => candidate.row))
    outcome.page = flooredPageMirror(outcome.fused, topK)
    outcomes.push(outcome)
    printVariantOutcome(shape, report, outcome, topK)
  }
  return { spec, usableTokens: decision.usableTokens, bypass: decision.bypass, outcomes }
}

/** OutcomeOf picks one mode out of a case report, failing loudly when that mode never ran. */
function outcomeOf(report: VariantCaseReport, mode: GateVariantMode): VariantOutcome {
  const outcome = report.outcomes.find((candidate) => candidate.mode === mode)
  if (outcome === undefined) {
    throw new Error(`${report.spec.label}: the ${mode} mode never ran`)
  }
  return outcome
}

/** ByLabel picks one case report out of a pass by its probe label. */
function byLabel(reports: readonly VariantCaseReport[], label: string): VariantCaseReport {
  const found = reports.find((report) => report.spec.label === label)
  if (found === undefined) {
    throw new Error(`no gate-variant case report for label ${JSON.stringify(label)}`)
  }
  return found
}

/** RunGateVariants runs every mode for each case, prints the per-mode views and one SUMMARY, and returns the reports the pins read. The shared venue entry point: TASK-004 calls it from the scratch pass, TASK-005 calls it from the replay pass. */
async function runGateVariants(options: {
  client: MilvusClient
  logPrefix: string
  topK: number
  cases: readonly { spec: ProbeSpec, report: ProbeReport }[]
}): Promise<VariantCaseReport[]> {
  const { client, logPrefix, topK, cases } = options
  const reports: VariantCaseReport[] = []
  for (const one of cases) {
    reports.push(await runGateVariantCase({ client, logPrefix, topK, spec: one.spec, report: one.report }))
  }
  printVariantSummary(logPrefix, reports)
  return reports
}

/** H1TitleOf reads one note's H1 text: the seeded corpus's own title is the plain multi-word prose query the gate modes must leave alone. */
function h1TitleOf(absolutePath: string): string {
  const line = readFileSync(absolutePath, 'utf8').split('\n').find((candidate) => candidate.startsWith('# '))
  if (line === undefined) {
    throw new Error(`${absolutePath} carries no H1 line to use as the prose query`)
  }
  return line.slice(2).trim()
}

describeLive('live coined-token scratch repro: corpus, probes, instrumented dispatch, gate variants, the TASK-005 battery, and the TASK-007 harvest seam (PLAN-coined-token TASK-001/TASK-002/TASK-002b/TASK-004/TASK-005/TASK-007, RUN_LIVE=1)', () => {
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
  /** TASK-002b: vault-relative paths of the seeded distractor corpus. */
  let distractorRels: string[] = []
  /** TASK-005 Part 1: vault-relative paths of the seeded battery corpus. */
  let batteryRels: string[] = []
  /** TASK-007: vault-relative path of the seeded body-only token note. */
  let bodyOnlyRel = ''
  /** TASK-004: the TASK-002 instrumented reports, kept so the gate-variant pass fuses the SAME production capture instead of re-dispatching it. */
  let scratchReports: ProbeReport[] = []
  /** TASK-007: the battery's collision-query capture on the shipped (harvest-OFF) collection, kept for the treatment collection's admission diff. */
  let scratchCollisionReport: ProbeReport | null = null
  let settleMs = 0

  // TASK-007 Part 1: the harvest-ON twin of the settled scratch corpus.
  let scratchTreatVault = ''
  let scratchTreatHome = ''
  let scratchTreatDb = ''
  let scratchTreatLauncher: MilvusLauncher | null = null

  beforeAll(async () => {
    scratchVault = mkdtempSync(join(tmpdir(), 'mem-cbtok-vault-'))
    homeDir = mkdtempSync(join(tmpdir(), 'mem-cbtok-home-'))
    dbDir = mkdtempSync(join(tmpdir(), 'mem-cbtok-db-'))
    // The harvest twin is a plain sibling dir (under tmpdir, not inside
    // scratchVault, whose watcher the service arms); torn down afterAll.
    scratchTreatVault = mkdtempSync(join(tmpdir(), 'mem-cbtok-treat-vault-'))
    scratchTreatHome = mkdtempSync(join(tmpdir(), 'mem-cbtok-treat-home-'))
    scratchTreatDb = mkdtempSync(join(tmpdir(), 'mem-cbtok-treat-db-'))

    // The distractor corpus goes on disk BEFORE the service exists: the
    // indexer's startup full scan is what indexes it, and the write lane
    // never sees 150 synthetic notes.
    distractorRels = seedDistractors(scratchVault, DISTRACTOR_COUNT)
    // TASK-005 Part 1: the committed battery notes join the same seed lane.
    batteryRels = seedBatteryNotes(scratchVault, RUN_TOKEN, RUN_WORD)
    // TASK-007: the body-only decision probe joins the seed lane too, so it
    // rides the same full-scan lane and counts in the settle arithmetic.
    bodyOnlyRel = seedBodyOnlyTokenNote(scratchVault, RUN_TOKEN, CORPUS_LINES_SCRATCH)
    console.log(
      `[coined-token] seeded ${distractorRels.length} distractor notes`
      + ` (seed ${DISTRACTOR_SEED}${process.env.CBTOK_DISTRACTORS === undefined ? '' : `, CBTOK_DISTRACTORS override`})`
      + ` + ${batteryRels.length} TASK-005 battery notes`
      + ` + 1 TASK-007 body-only token note (${bodyOnlyRel}) into ${scratchVault}`,
    )

    service = new ObsidianMemService(
      fakeCtx(),
      {
        // The scratch vault is the one SHARED vault: no default vault is
        // ever provisioned, and the scratch home keeps dbPath/state out
        // of the developer's live ~/.dsh.
        vaults: [{ path: scratchVault, mode: 'shared' }],
        milvus: { dbPath: dbDir },
        // git.enabled is the VaultGitManager's live gate: off here, so
        // neither the seed nor the two probe writes adopt or commit the
        // throwaway vault.
        git: { enabled: false },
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
    // TASK-007: the harvest twin's lite child dies with the run too, and
    // its dirs are scratch dirs, so they tear down here (the DoD's
    // "scratch treatment dirs torn down").
    const treatPid = scratchTreatLauncher?.ownedChild?.pid
    if (treatPid !== undefined && childAlive(treatPid)) {
      process.kill(treatPid, 'SIGKILL')
    }
    // Plain fs removal: the scratch vault, home, and db die with the run.
    for (const dir of [scratchVault, homeDir, dbDir, scratchTreatVault, scratchTreatHome, scratchTreatDb]) {
      rmSync(dir, { recursive: true, force: true })
    }
    console.log(
      `[coined-token] RESULT token ${RUN_TOKEN} | settle ${(settleMs / 1000).toFixed(1)} s`
      + ` | corpus ${distractorRels.length} distractors + 2 probes + ${batteryRels.length} battery notes`
      + ` + 1 body-only note | note ${noteRel || '(never written)'}`
      + ` | control ${wordRel || '(never written)'} (word ${RUN_WORD})`
      + ` | TASK-007 harvest twin torn down (db ${scratchTreatDb})`,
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
      { timeout: SETTLE_BUDGET_MS, interval: SETTLE_POLL_INTERVAL_MS },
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
      { timeout: SETTLE_BUDGET_MS, interval: SETTLE_POLL_INTERVAL_MS },
    )
    const entry = readIndexState(scratchVault)!.files[wordRel] as StateFileEntry
    console.log(`[coined-token] word control settled: ${wordRel} (${entry.chunkIds.length} chunks, word ${RUN_WORD})`)
    expect(entry.chunkIds.length, 'the settled control entry has indexed chunks').toBeGreaterThan(0)
  }, READY_WAIT_MS + SETTLE_BUDGET_MS)

  it('corpus: the seeded distractors reach the sidecar state file (TASK-002b scale)', async () => {
    // The seed is corpus-shaped by construction: the count is what the run
    // is about, and a distractor that carried a probe term would silently
    // hand that term IDF mass, which the generator refuses (it throws).
    expect(distractorRels.length, 'the seed pass wrote the corpus').toBe(DISTRACTOR_COUNT)
    const probeTerms = [RUN_TOKEN, RUN_WORD]
    for (const rel of distractorRels) {
      const text = readFileSync(join(scratchVault, rel), 'utf8')
      for (const term of probeTerms) {
        expect(text.includes(term), `distractor ${rel} carries the probe term ${term}`).toBe(false)
      }
    }
    // TASK-005 battery contamination: the collision notes and the
    // wake-vocabulary control carry neither probe term (the token and word
    // carriers carrying theirs is the battery's design, pinned in
    // batteryNotes() itself, which throws on any other pairing).
    for (const rel of [...BATTERY_COLLISION_RELS, BATTERY_WAKE_CONTROL_REL]) {
      expect(batteryRels, `battery seed wrote ${rel}`).toContain(rel)
      const text = readFileSync(join(scratchVault, rel), 'utf8')
      for (const term of probeTerms) {
        expect(text.includes(term), `battery note ${rel} carries the probe term ${term}`).toBe(false)
      }
    }
    // TASK-007 body-only note shape contract: the token rides the body
    // prose (that is the note's whole point), the FILENAME is term-free
    // (else the shipped file-slug wake path carries it and the probe
    // measures nothing), and the coined word stays out.
    const bodyText = readFileSync(join(scratchVault, bodyOnlyRel), 'utf8')
    expect(bodyText.includes(RUN_TOKEN), 'the body-only note carries the run token in its body').toBe(true)
    expect(bodyOnlyRel.includes(RUN_TOKEN), 'the body-only note path stays term-free').toBe(false)
    expect(bodyText.includes(RUN_WORD), 'the body-only note carries no coined word').toBe(false)

    // Settle on the FULL file count, not on the two probes: at corpus scale
    // the BM25 leg measures against whatever the scan had indexed when the
    // instrumented pass starts, so the instrumented views are only readable
    // once the scan is done. Budget is the bench's minutes-wide window.
    const expectedEntries = DISTRACTOR_COUNT + 2 + batteryRels.length + 1
    const settleStartedAt = Date.now()
    let lastProgressLogAt = Date.now()
    await vi.waitFor(
      () => {
        if (Date.now() - lastProgressLogAt >= PROGRESS_TRACE_MS) {
          lastProgressLogAt = Date.now()
          const progress = service!.status().indexer
          const seen = Object.keys(readIndexState(scratchVault)?.files ?? {}).length
          console.log(
            `[coined-token] corpus settle waiting at +${((Date.now() - settleStartedAt) / 1000).toFixed(0)}s`
            + ` (${seen} of ${expectedEntries} state entries; indexer ${JSON.stringify(progress)})`,
          )
        }
        const seen = Object.keys(readIndexState(scratchVault)?.files ?? {}).length
        expect(seen, `state file holds ${seen} of ${expectedEntries} entries`).toBeGreaterThanOrEqual(expectedEntries)
      },
      { timeout: SETTLE_BUDGET_MS, interval: SETTLE_POLL_INTERVAL_MS },
    )

    const files = readIndexState(scratchVault)!.files
    const missing = [...distractorRels, ...batteryRels, bodyOnlyRel].filter((rel) => files[rel] === undefined)
    expect(missing.slice(0, 5), `seeded notes still missing a state entry (${missing.length})`).toEqual([])
    const chunks = Object.values(files).reduce((total, entry) => total + entry.chunkIds.length, 0)
    console.log(
      `[coined-token] corpus settle +${((Date.now() - settleStartedAt) / 1000).toFixed(1)}s:`
      + ` ${Object.keys(files).length} state entries`
      + ` (${DISTRACTOR_COUNT} distractors + 2 probes + ${batteryRels.length} battery notes`
      + ` + 1 body-only note, ${chunks} chunks)`
      + ` | indexer ${JSON.stringify(service!.status().indexer)}`,
    )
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
        + ` | corpus ${DISTRACTOR_COUNT} distractors + 2 probes (seed ${DISTRACTOR_SEED})`
        + ` | dense radius ${DENSE_SEARCH_RADIUS} (exclusive) range ${DENSE_RANGE_MAX} ef ${DENSE_SEARCH_EF}`
        + ` | sparse floor -score >= ${SPARSE_SEARCH_RADIUS}, wake gate ${SPARSE_WAKE_GATE_ENABLED}`
        + ` | fused floor ${FUSED_SCORE_FLOOR.toFixed(6)} | topK ${topK} oversample ${CANDIDATE_OVERSAMPLE}`,
      )
      // One chunk per note at minimum: the corpus really is in the collection
      // the dispatch under measurement reads.
      expect(rowCount, 'the scratch collection holds the settled corpus')
        .toBeGreaterThanOrEqual(DISTRACTOR_COUNT + 2)

      const reports: ProbeReport[] = []
      for (const spec of [
        { label: 'token', query: RUN_TOKEN, rel: noteRel, absolute: join(scratchVault, noteRel) },
        { label: 'word', query: RUN_WORD, rel: wordRel, absolute: join(scratchVault, wordRel) },
      ]) {
        reports.push(await instrumentProbe({
          client,
          spec,
          topK,
          corpusRows: rowCount,
        }))
      }
      printSummary(reports.flatMap((report) => report.summary))
      scratchReports = reports

      // Pins on the MECHANICS of the dispatch only, never on the outcomes:
      // which stage kills the token is exactly what this pass prints for
      // TASK-003, so nothing here may assume the answer in advance.
      for (const report of reports) {
        const label = report.spec.label
        const gateClause = `ARRAY_CONTAINS_ANY(${MILVUS_FIELDS.wakeKeywords}`
        const gatedExpr = report.gatedExpr ?? ''
        // PIN updated at the TASK-009 landing (2026-11-15, findings §8(a)
        // "Landing"): the shipped sparseWakeGateExpr OMITS the gate clause
        // for a query whose usable gate tokens are all token-shaped and
        // keeps it otherwise. Pre-landing this pinned the clause present for
        // BOTH labels. The expectation is computed from the shipped
        // predicate; the captured request is the observation.
        const bypassFires = isTokenShapedWakeQuery(sparseWakeFilterTokens(sparseQueryTokens(report.spec.query)))
        if (SPARSE_WAKE_GATE_ENABLED) {
          expect(
            gatedExpr.includes(gateClause),
            `${label}: the sparse route ${bypassFires ? 'bypassed (the shipped TASK-009 shape)' : 'rode'} the wake gate`,
          ).toBe(!bypassFires)
          if (!bypassFires) {
            expect(gatedExpr, `${label}: the gate list carries the probe term`).toContain(`"${report.spec.query}"`)
          }
        } else {
          expect(gatedExpr, `${label}: gate off, sparse expr is the base expr`).not.toContain(gateClause)
        }
        // sparseWakeGateExpr(baseExpr, query, false) is the fail-open shape,
        // so the pre-gate view differs from the production one by the gate
        // clause and the widened window only; on a token-bypass capture the
        // clause is already absent and the two views carry the same expr.
        expect(report.preGateExpr ?? '', `${label}: the pre-gate expr carries no wake clause`)
          .not.toContain(MILVUS_FIELDS.wakeKeywords)
        // The note is indexed and reachable at all: the unbanded dense view
        // is corpus-wide (see instrumentProbe's header note), so absence from
        // any other list is a stage decision and not a missing row.
        expect(locateRow(report.denseUnbandedRows, report.spec).rank, `${label}: the note has a dense row`)
          .not.toBeNull()
        expect(report.storedWakeKeywords.length, `${label}: stored wake_keywords came back`)
          .toBeGreaterThan(0)
        // The acceptance numbers on one line each: what the production page
        // returned, the dense cosine against the radius, and the gated versus
        // ungated BM25 relevancies against the same floor.
        const dense = locateRow(report.denseUnbandedRows, report.spec)
        const gated = locateRow(report.gatedSparseRows, report.spec)
        const preGate = locateRow(report.preGateSparseRows, report.spec)
        console.log(
          `[coined-token] ${label} outcome: production page ${report.productionPage.length} rows`
          + ` | surfaced ${report.productionPage.some((row) => row.source_path === report.spec.absolute) ? 'YES' : 'NO'}`
          + ` | dense raw ${formatOptionalScore(dense.score)} at rank ${dense.rank ?? '-'} (radius ${DENSE_SEARCH_RADIUS} exclusive)`
          + ` | sparse gated raw ${formatOptionalScore(gated.score)} at rank ${gated.rank ?? '-'}`
          + ` vs pre-gate raw ${formatOptionalScore(preGate.score)} at rank ${preGate.rank ?? '-'}`
          + ` (floor -score >= ${SPARSE_SEARCH_RADIUS})`
          + ` | stored wake_keywords ${containsProbeVerdict(report.storedWakeKeywords, report.spec)}`,
        )
      }
    } finally {
      await client.closeConnection().catch(() => undefined)
    }
  }, READY_WAIT_MS)

  it('gate variants: production, prefer-gated, prefer-gated-ungated-score, and token-bypass measured per query (TASK-004)', async () => {
    // Every mode fuses the production capture, so the token and word cases ride
    // the instrumented pass's reports instead of re-dispatching them; only the
    // prose case needs a capture of its own.
    expect(scratchReports.length, 'the instrumented pass produced the production captures').toBe(2)
    expect(distractorRels.length, 'the prose case needs the seeded corpus').toBeGreaterThan(0)
    const address = service!.status().milvus.address
    if (address === null) {
      throw new Error(`the live service reported no milvus address (state ${service!.status().state})`)
    }
    const client = await readyMilvusClient(address)
    try {
      const rowCount = Number(assertOk(await client.count({ collection_name: MILVUS_COLLECTION }), 'count').data ?? 0)
      const topK = SEARCH_DEFAULT_TOP_K
      // The plain multi-word prose control: a seeded corpus note's own H1. The
      // query is ordinary vocabulary the wake gate was built for, and the note
      // it should answer is a real row of the collection.
      const proseRel = distractorRels[0] as string
      const proseQuery = h1TitleOf(join(scratchVault, proseRel))
      const proseReport = await instrumentProbe({
        client,
        spec: { label: 'prose', query: proseQuery, rel: proseRel, absolute: join(scratchVault, proseRel) },
        topK,
        corpusRows: rowCount,
      })
      console.log(
        `[coined-token] TASK-004 gate variants: ${MILVUS_COLLECTION} at ${address}, ${rowCount} rows`
        + ` | sparse floor -score >= ${SPARSE_SEARCH_RADIUS}, wake gate ${SPARSE_WAKE_GATE_ENABLED}`
        + ` | fused floor ${FUSED_SCORE_FLOOR.toFixed(6)} | RRF k ${RRF_RANKER_K}`
        + ` | topK ${topK} oversample ${CANDIDATE_OVERSAMPLE} (candidate limit ${topK * CANDIDATE_OVERSAMPLE})`
        + ` | token-shape predicate: shipped isTokenShapedWakeQuery, letter-led alphanumeric >= ${SPARSE_WAKE_BYPASS_MIN_TOKEN_LENGTH} chars carrying a digit`,
      )

      const reports = await runGateVariants({
        client,
        logPrefix: 'coined-token',
        topK,
        cases: [
          ...scratchReports.map((report) => ({ spec: report.spec, report })),
          { spec: proseReport.spec, report: proseReport },
        ],
      })

      // PIN (mirror warrant): in the production shape the bench's own fusion
      // and page shaping must reproduce hybridSearch's page row for row, or the
      // numbers the other two modes print measure a different pipeline.
      for (const report of reports) {
        const source = [...scratchReports, proseReport].find(
          (candidate) => candidate.spec.label === report.spec.label,
        )
        if (source === undefined) {
          throw new Error(`${report.spec.label}: no production capture backs this case`)
        }
        const production = outcomeOf(report, 'production')
        expect(
          production.page.map((row) => String(row[MILVUS_FIELDS.chunkId])),
          `${report.spec.label}: the fuseRrfMirror page reproduces the shipped page (chunk_ids)`,
        ).toEqual(source.productionPage.map((result) => String(result.chunk_id)))
        expect(
          production.page.map((row) => Number(row.score)),
          `${report.spec.label}: the fuseRrfMirror page reproduces the shipped page (fused scores)`,
        ).toEqual(source.productionPage.map((result) => result.score))
        // The dense leg is one shared capture across the three modes: no mode
        // re-dispatched or rewrote it.
        expect(production.denseRows, `${report.spec.label}: prefer-gated fused the same dense capture`)
          .toBe(outcomeOf(report, 'prefer-gated').denseRows)
        expect(production.denseRows, `${report.spec.label}: token-bypass fused the same dense capture`)
          .toBe(outcomeOf(report, 'token-bypass').denseRows)
      }

      // PIN (the merge mechanics): gated rows keep their gated ranks at the
      // head of the merged list, the tail is exactly the ungated-only rows in
      // ungated order, and on this corpus the merge is not vacuous.
      let appendedSomewhere = false
      for (const report of reports) {
        const label = report.spec.label
        const merged = outcomeOf(report, 'prefer-gated').candidates
        const gatedRows = (outcomeOf(report, 'production').legs[0] as VariantSparseLeg).rows
        const ungatedRows = (outcomeOf(report, 'prefer-gated').legs[1] as VariantSparseLeg).rows
        const gatedIds = gatedRows.map(chunkIdOf)
        const mergedIds = merged.map((candidate) => chunkIdOf(candidate.row))
        expect(mergedIds.slice(0, gatedIds.length), `${label}: the gated rows keep their gated ranks 1..m`)
          .toEqual(gatedIds)
        const appended = merged.slice(gatedIds.length)
        expect(appended.every((candidate) => candidate.origin === 'U'), `${label}: only ungated-only rows follow the gated block`)
          .toBe(true)
        const ungatedOnlyIds = ungatedRows.map(chunkIdOf).filter((id) => !gatedIds.includes(id))
        expect(appended.map((candidate) => chunkIdOf(candidate.row)), `${label}: the append is the ungated-only set in ungated order`)
          .toEqual(ungatedOnlyIds)
        if (ungatedOnlyIds.length > 0) {
          appendedSomewhere = true
          expect(merged.filter((candidate) => candidate.origin === 'G').length, `${label}: the merged list carries the gated rows too`)
            .toBe(gatedIds.length)
        }
      }
      expect(appendedSomewhere, 'at least one case has ungated-only rows to append (a vacuous merge pins nothing)')
        .toBe(true)

      // PIN (the fourth mode's scope): prefer-gated-ungated-score keeps
      // prefer-gated's merged order row for row and differs in exactly one
      // thing, the dispatch whose score the client floor read.
      for (const report of reports) {
        const label = report.spec.label
        const specMode = outcomeOf(report, 'prefer-gated')
        const scoreMode = outcomeOf(report, 'prefer-gated-ungated-score')
        expect(
          scoreMode.candidates.map((candidate) => chunkIdOf(candidate.row)),
          `${label}: the ungated-score mode keeps prefer-gated's merged order`,
        ).toEqual(specMode.candidates.map((candidate) => chunkIdOf(candidate.row)))
        expect(
          scoreMode.fed.every((candidate) => {
            const ungated = scoreMode.ungatedScores.get(chunkIdOf(candidate.row))
            return ungated !== undefined && -ungated >= SPARSE_SEARCH_RADIUS
          }),
          `${label}: every row the ungated-score mode fed clears the floor on its ungated score`,
        ).toBe(true)
        expect(
          scoreMode.fed.length,
          `${label}: the ungated floor never admits more rows than the merged list holds`,
        ).toBeLessThanOrEqual(scoreMode.candidates.length)
      }

      // PIN (the bypass predicate's reach): the wake clause is absent from the
      // token-bypass dispatch exactly when the shape fired, and rides it
      // otherwise; the run token must be token-shaped or this mode is vacuous.
      for (const report of reports) {
        const expr = (outcomeOf(report, 'token-bypass').legs[0] as VariantSparseLeg).expr ?? ''
        if (SPARSE_WAKE_GATE_ENABLED) {
          expect(
            expr.includes(`ARRAY_CONTAINS_ANY(${MILVUS_FIELDS.wakeKeywords}`),
            `${report.spec.label}: token-bypass ${report.bypass ? 'dropped' : 'kept'} the wake clause`,
          ).toBe(!report.bypass)
        }
      }
      expect(isTokenShapedWakeQuery([RUN_TOKEN]), `the probe token is token-shaped: ${RUN_TOKEN}`).toBe(true)
      expect((byLabel(reports, 'token')).bypass, 'the token case dispatches the gate-dropped shape').toBe(true)
      expect((byLabel(reports, 'word')).bypass, 'the coined word keeps the production gate').toBe(false)
      expect((byLabel(reports, 'prose')).bypass, 'the plain prose query keeps the production gate').toBe(false)
    } finally {
      await client.closeConnection().catch(() => undefined)
    }
  }, READY_WAIT_MS)

  it('battery: the committed scratch label battery measured per gate variant (TASK-005 Part 1)', async () => {
    // The committed label battery (batteryCases) runs over the gate-variant
    // pages: token-query found/not-found, recall-of-planted, forbidden
    // appearances, result counts, per mode. The token and word cases reuse
    // the instrumented pass's captures; only the collision case needs one.
    expect(scratchReports.length, 'the instrumented pass produced the production captures').toBe(2)
    expect(batteryRels.length, 'the battery seed wrote the committed nine notes').toBe(9)
    const address = service!.status().milvus.address
    if (address === null) {
      throw new Error(`the live service reported no milvus address (state ${service!.status().state})`)
    }
    const client = await readyMilvusClient(address)
    try {
      const rowCount = Number(assertOk(await client.count({ collection_name: MILVUS_COLLECTION }), 'count').data ?? 0)
      const topK = SEARCH_DEFAULT_TOP_K
      const collisionReport = await instrumentProbe({
        client,
        // The star-marked row is the first collision note: the pass prints
        // its stored wake_keywords, which is the collision-shape evidence.
        spec: {
          label: 'collision',
          query: BATTERY_COLLISION_QUERY,
          rel: BATTERY_COLLISION_RELS[0] as string,
          absolute: join(scratchVault, BATTERY_COLLISION_RELS[0] as string),
        },
        topK,
        corpusRows: rowCount,
      })
      // TASK-007: keep the shipped-collection collision capture so the
      // harvest-treatment pass can diff gate admission per query.
      scratchCollisionReport = collisionReport

      const reports = await runGateVariants({
        client,
        logPrefix: 'coined-token',
        topK,
        cases: [
          ...scratchReports.map((report) => ({ spec: report.spec, report })),
          { spec: collisionReport.spec, report: collisionReport },
        ],
      })

      // PIN (mirror warrant, per case): the production-shape page must
      // reproduce hybridSearch's own page or the battery counts a pipeline
      // that is not the shipped one.
      for (const report of reports) {
        const source = [...scratchReports, collisionReport].find(
          (candidate) => candidate.spec.label === report.spec.label,
        )
        if (source === undefined) {
          throw new Error(`${report.spec.label}: no production capture backs this battery case`)
        }
        const production = outcomeOf(report, 'production')
        expect(
          production.page.map((row) => String(row[MILVUS_FIELDS.chunkId])),
          `${report.spec.label}: the fuseRrfMirror battery page reproduces the shipped page (chunk_ids)`,
        ).toEqual(source.productionPage.map((result) => String(result.chunk_id)))
      }

      // PIN (the labels' wake mechanics): the collision notes store no
      // collision term in wake_keywords (the gate cannot admit them), the
      // carriers store their probe term, and the wake control populates an
      // unrelated vocabulary. These are corpus-shape contracts, not
      // outcomes: the battery's expected/forbidden lists are only honest
      // while they hold.
      const tokenCarrierRels = batteryTokenRels(RUN_TOKEN)
      const wordCarrierRels = batteryWordRels(RUN_WORD)
      const storedByRel = new Map<string, string[]>()
      for (const rel of [...BATTERY_COLLISION_RELS, BATTERY_WAKE_CONTROL_REL, ...tokenCarrierRels, ...wordCarrierRels]) {
        storedByRel.set(rel, await storedWakeKeywords(client, rel))
      }
      for (const rel of BATTERY_COLLISION_RELS) {
        const stored = storedByRel.get(rel) as string[]
        expect(stored.length, `collision note ${rel} stores a wake vocabulary`).toBeGreaterThan(0)
        for (const term of BATTERY_COLLISION_TERMS) {
          expect(
            stored.some((keyword) => keyword.toLowerCase() === term),
            `collision note ${rel} must NOT wake-key the collision term ${term}`,
          ).toBe(false)
        }
      }
      const wakeControlStored = storedByRel.get(BATTERY_WAKE_CONTROL_REL) as string[]
      expect(wakeControlStored.length, 'the wake-vocabulary control populated wake_keywords').toBeGreaterThan(0)
      for (const term of [...BATTERY_COLLISION_TERMS, RUN_TOKEN, RUN_WORD]) {
        expect(
          wakeControlStored.some((keyword) => keyword.toLowerCase() === term.toLowerCase()),
          `the wake control must not wake-key ${term}`,
        ).toBe(false)
      }
      for (const rel of tokenCarrierRels) {
        expect(
          (storedByRel.get(rel) as string[]).some((keyword) => keyword.toLowerCase() === RUN_TOKEN),
          `token carrier ${rel} wake-keys the run token`,
        ).toBe(true)
      }
      for (const rel of wordCarrierRels) {
        expect(
          (storedByRel.get(rel) as string[]).some((keyword) => keyword.toLowerCase() === RUN_WORD),
          `word carrier ${rel} wake-keys the coined word`,
        ).toBe(true)
      }

      // PIN (the bypass predicate's reach on the battery's queries): the
      // bare token fires it; the word and the collision query keep the gate.
      expect((byLabel(reports, 'collision')).bypass, 'the collision query keeps the production gate').toBe(false)

      printBatterySummary(
        'coined-token',
        `(scratch venue: ${DISTRACTOR_COUNT} distractors + 2 probes + ${batteryRels.length} battery notes, ${rowCount} rows;`
        + ` sparse floor -score >= ${SPARSE_SEARCH_RADIUS}, fused floor ${FUSED_SCORE_FLOOR.toFixed(6)}, topK ${topK})`,
        batteryCases(noteRel, wordRel),
        reports,
      )
    } finally {
      await client.closeConnection().catch(() => undefined)
    }
  }, READY_WAIT_MS)

  it('harvest seam (b): the body-only token note against a harvest-ON twin of the scratch corpus (TASK-007 Part 1)', async () => {
    // The treatment collection is a byte twin of the settled scratch corpus
    // indexed through the TASK-007 seam (IndexerManagerOptions.
    // harvestTokenKeywords, default OFF in every shipped wiring) into its
    // own milvus-lite dbPath. The main scratch service IS the OFF control:
    // same notes, same embedder, shipped extraction.
    expect(scratchReports.length, 'the instrumented pass produced the OFF token/word captures').toBe(2)
    expect(scratchCollisionReport, 'the battery pass produced the OFF collision capture').not.toBeNull()
    expect(bodyOnlyRel, 'the body-only note rode the seed lane').not.toBe('')

    // Twin the settled corpus. Dot dirs stay out by the eligibility rule,
    // so the twin carries NO sidecar state file and its indexer treats
    // every note as new against its own collection.
    const twinRels = copyNotesTree(scratchVault, scratchTreatVault)
    expect(twinRels.length, 'the twin carries every settled note')
      .toBe(DISTRACTOR_COUNT + 2 + batteryRels.length + 1)

    const treatStartedAt = Date.now()
    const launcher = new MilvusLauncher({
      config: { dataDir: scratchTreatDb },
      hostFacts: { ...defaultHostFacts(), home: scratchTreatHome },
      readinessTimeoutMs: READY_WAIT_MS,
      log: (message) => { console.warn(`[coined-token-harvest] ${message}`) },
    })
    scratchTreatLauncher = launcher
    const started = await launcher.start()
    expect(started.spawned, 'the harvest twin runs its own milvus-lite child').toBe(true)
    const treatClient = await readyMilvusClient(started.address)
    try {
      await ensureCollection(treatClient, { dim: VECTOR_DIM_DEFAULT })
      // THE SEAM in its only live use anywhere in the repo: an
      // IndexerManager no production wiring builds. start() is never
      // called (no watchers, no stat sweep); reindexAll is the whole
      // drive, awaited to completion before any measurement runs.
      const harvestManager = new IndexerManager({
        vaults: [{ path: scratchTreatVault, mode: 'shared', globalFile: GLOBAL_MEMORY_FILE_DEFAULT }],
        embedder: benchEmbedder,
        // The write-slice cast is service.ts buildIndexer's own idiom.
        writer: treatClient as unknown as IndexWriter,
        harvestTokenKeywords: true,
        log: (message) => { console.warn(`[coined-token-harvest] ${message}`) },
      })
      await harvestManager.reindexAll()

      const address = service!.status().milvus.address
      if (address === null) {
        throw new Error(`the live service reported no milvus address (state ${service!.status().state})`)
      }
      const mainClient = await readyMilvusClient(address)
      try {
        const mainRows = Number(assertOk(await mainClient.count({ collection_name: MILVUS_COLLECTION }), 'count').data ?? 0)
        const treatRows = Number(assertOk(await treatClient.count({ collection_name: MILVUS_COLLECTION }), 'count').data ?? 0)
        const mainEntries = Object.keys(readIndexState(scratchVault)!.files).length
        const treatEntries = Object.keys(readIndexState(scratchTreatVault)!.files).length
        console.log(
          `[coined-token] TASK-007 harvest twin: lite at ${started.address}, db ${scratchTreatDb}`
          + ` | harvest reindex +${((Date.now() - treatStartedAt) / 1000).toFixed(1)}s`
          + ` | OFF collection ${mainEntries} entries ${mainRows} rows`
          + ` vs ON collection ${treatEntries} entries ${treatRows} rows`
          + ` | same ${twinRels.length} notes | token ${RUN_TOKEN}`,
        )
        // PIN (corpus parity): the two collections differ in the extraction
        // flag only, so note and row counts must agree exactly; any drift
        // here would confound every number below.
        expect(treatEntries, 'the harvest twin indexed every note').toBe(mainEntries)
        expect(treatRows, 'the harvest twin holds one row per OFF-collection row').toBe(mainRows)

        // --- wake membership: the harvest's indexed-time effect ---------
        const tokenNeedle = RUN_TOKEN.toLowerCase()
        const offStored = await storedWakeKeywords(mainClient, bodyOnlyRel)
        const onStored = await storedWakeKeywords(treatClient, bodyOnlyRel)
        console.log(
          `[coined-token] TASK-007 wake membership for ${bodyOnlyRel}:`
          + ` OFF array ${offStored.length} keys ${JSON.stringify(offStored)}`
          + ` | ON array ${onStored.length} keys ${JSON.stringify(onStored)}`,
        )
        expect(
          offStored.some((keyword) => keyword.toLowerCase() === tokenNeedle),
          'harvest OFF: the shipped extraction leaves the body-only token un-keyed',
        ).toBe(false)
        expect(
          onStored.some((keyword) => keyword.toLowerCase() === tokenNeedle),
          'harvest ON: the token landed in the stored wake_keywords array',
        ).toBe(true)

        // --- the six-view battery, OFF control and ON treatment ---------
        const topK = SEARCH_DEFAULT_TOP_K
        const offSpec: ProbeSpec = { label: 'body-off', query: RUN_TOKEN, rel: bodyOnlyRel, absolute: join(scratchVault, bodyOnlyRel) }
        const onSpec: ProbeSpec = { label: 'body-on', query: RUN_TOKEN, rel: bodyOnlyRel, absolute: join(scratchTreatVault, bodyOnlyRel) }
        const bodyOff = await instrumentProbe({ client: mainClient, spec: offSpec, topK, corpusRows: mainRows })
        const bodyOn = await instrumentProbe({ client: treatClient, spec: onSpec, topK, corpusRows: treatRows })
        printSummary([...bodyOff.summary, ...bodyOn.summary])

        const gateClause = `ARRAY_CONTAINS_ANY(${MILVUS_FIELDS.wakeKeywords}`
        if (SPARSE_WAKE_GATE_ENABLED) {
          // Pins updated at the TASK-009 landing (2026-11-15, findings §8(a)
          // "Landing"): the shipped sparseWakeGateExpr OMITS the gate clause
          // for this token-shaped query on BOTH collections, so the
          // production captures answer with the base expr. Pre-landing these
          // pinned the clause present (with the OFF note simply lacking
          // membership in it).
          expect(
            bodyOff.gatedExpr ?? '',
            'OFF: the shipped dispatch bypasses the gate clause for the token-shaped query',
          ).not.toContain(gateClause)
          expect(
            bodyOn.gatedExpr ?? '',
            'ON: the shipped dispatch bypasses the gate clause on the twin too',
          ).not.toContain(gateClause)
        }
        // The §8(b) gate-admission evidence (harvest membership is what
        // places the row in the GATED row set) now rides an EXPLICITLY
        // gated measurement search: the shipped dispatch of a token-shaped
        // query never gates after the TASK-009 landing, so the captures
        // above cannot show admission any more. buildFilterExpr over the
        // shipped legality filter builds the clause the pre-landing
        // dispatch merged.
        const measuredGateExpr = buildFilterExpr({
          wakeKeywords: sparseWakeFilterTokens(sparseQueryTokens(RUN_TOKEN)),
        })
        expect(measuredGateExpr, 'the explicit gate expr quotes the token').toContain(`"${RUN_TOKEN}"`)
        const offGatedRows = await searchWith(mainClient, withExpr(bodyOff.sparseRequest, measuredGateExpr))
        const onGatedRows = await searchWith(treatClient, withExpr(bodyOn.sparseRequest, measuredGateExpr))
        expect(
          locateRow(offGatedRows, offSpec).rank,
          'OFF: the body-only note has no wake membership, so the explicit gate excludes it',
        ).toBeNull()
        const onGated = locateRow(onGatedRows, onSpec)
        expect(onGated.rank, 'ON: harvest membership puts the note in the gated row set').not.toBeNull()
        console.log(
          `[coined-token] TASK-007 gate + floor read for the body-only note`
          + ` (EXPLICIT gated measurement search; the shipped dispatch bypasses the gate for this query shape post-TASK-009):`
          + ` OFF gated rank ${locateRow(offGatedRows, offSpec).rank ?? '-'} (no membership)`
          + ` vs ON gated rank ${onGated.rank ?? '-'} raw ${formatOptionalScore(onGated.score)}`
          + ` (client floor -score >= ${SPARSE_SEARCH_RADIUS})`
          + ` | OFF shipped-dispatch rank ${locateRow(bodyOff.gatedSparseRows, offSpec).rank ?? '-'}`
          + ` raw ${formatOptionalScore(locateRow(bodyOff.gatedSparseRows, offSpec).score)}`,
        )

        const offSurfaced = bodyOff.productionPage.some((row) => row.source_path === offSpec.absolute)
        const onSurfaced = bodyOn.productionPage.some((row) => row.source_path === onSpec.absolute)
        const onFused = locateRow(bodyOn.unflooredFusedRows, onSpec)
        const offFused = locateRow(bodyOff.unflooredFusedRows, offSpec)
        console.log(
          `[coined-token] TASK-007 production dispatch, harvest OFF vs ON:`
          + ` OFF page ${bodyOff.productionPage.length} rows surfaced ${offSurfaced ? 'YES' : 'NO'}`
          + ` (fused rank ${offFused.rank ?? '-'} score ${formatOptionalScore(offFused.score)})`
          + ` | ON page ${bodyOn.productionPage.length} rows surfaced ${onSurfaced ? 'YES' : 'NO'}`
          + ` (fused rank ${onFused.rank ?? '-'} score ${formatOptionalScore(onFused.score)})`,
        )
        // The gate-membership gain must not move the production page: the
        // admitted row rides a floored score, so fusion never sees it. A
        // surface flip here would mean the collapse did NOT bite.
        expect(onSurfaced, 'harvest ON surfaces the body-only token at production dispatch exactly when harvest OFF does').toBe(offSurfaced)

        // --- composed + control: the same captures under the bench modes --
        const offVariants = await runGateVariants({
          client: mainClient, logPrefix: 'coined-token-off', topK,
          cases: [{ spec: offSpec, report: bodyOff }],
        })
        // The twin carries the full battery roster for the admission and
        // collision comparison in one pass.
        const tokenOn = await instrumentProbe({
          client: treatClient,
          spec: { label: 'token', query: RUN_TOKEN, rel: noteRel, absolute: join(scratchTreatVault, noteRel) },
          topK,
          corpusRows: treatRows,
        })
        const wordOn = await instrumentProbe({
          client: treatClient,
          spec: { label: 'word', query: RUN_WORD, rel: wordRel, absolute: join(scratchTreatVault, wordRel) },
          topK,
          corpusRows: treatRows,
        })
        const collisionOn = await instrumentProbe({
          client: treatClient,
          spec: {
            label: 'collision',
            query: BATTERY_COLLISION_QUERY,
            rel: BATTERY_COLLISION_RELS[0] as string,
            absolute: join(scratchTreatVault, BATTERY_COLLISION_RELS[0] as string),
          },
          topK,
          corpusRows: treatRows,
        })
        const onReports = await runGateVariants({
          client: treatClient, logPrefix: 'coined-token-on', topK,
          cases: [
            { spec: onSpec, report: bodyOn },
            { spec: tokenOn.spec, report: tokenOn },
            { spec: wordOn.spec, report: wordOn },
            { spec: collisionOn.spec, report: collisionOn },
          ],
        })

        // PIN (mirror warrant per collection): the bench production page
        // reproduces hybridSearch's own page on the twin too.
        for (const [report, source] of onReports.map((report) => [report, [bodyOn, tokenOn, wordOn, collisionOn]
          .find((capture) => capture.spec.label === report.spec.label)] as const)) {
          if (source === undefined) {
            throw new Error(`${report.spec.label}: no production capture backs this twin case`)
          }
          expect(
            outcomeOf(report, 'production').page.map((row) => String(row[MILVUS_FIELDS.chunkId])),
            `${report.spec.label}: the fuseRrfMirror twin page reproduces the shipped page (chunk_ids)`,
          ).toEqual(source.productionPage.map((result) => String(result.chunk_id)))
        }
        expect((byLabel(offVariants, 'body-off')).bypass, 'the OFF body-token case dispatches the gate-dropped shape').toBe(true)
        expect((byLabel(onReports, 'body-on')).bypass, 'the ON body-token case dispatches the gate-dropped shape').toBe(true)

        // Scratch 2x2: harvest on/off x production / token-bypass, bench
        // dispatch on the SAME captures the SUMMARY tables above printed.
        console.log('\n[coined-token] TASK-007 scratch 2x2 (body-only token query; sparse floor -score >= '
          + `${SPARSE_SEARCH_RADIUS}, fused floor ${FUSED_SCORE_FLOOR.toFixed(6)}; bench pages mirror-pinned)`)
        console.log('    harvest  dispatch       sparse rank  fused rank   fused score  page  surfaced')
        for (const [variantReports, spec, label] of [
          [offVariants, offSpec, 'OFF'] as const,
          [onReports, onSpec, 'ON '] as const,
        ]) {
          const report = byLabel(variantReports, spec.label)
          for (const mode of ['production', 'token-bypass'] as const) {
            const outcome = outcomeOf(report, mode)
            const sparse = locateRow(outcome.fed.map((candidate) => candidate.row), spec)
            const fused = locateRow(outcome.fused, spec)
            const page = locateRow(outcome.page, spec)
            console.log(
              `    ${label}      ${mode.padEnd(14)}`
              + `  ${(sparse.rank === null ? '-' : String(sparse.rank)).padStart(10)}`
              + `  ${(fused.rank === null ? '-' : String(fused.rank)).padStart(11)}`
              + `  ${formatOptionalScore(fused.score).padStart(12)}`
              + `  ${String(outcome.page.length).padStart(5)}`
              + `  ${page.rank === null ? 'NO' : 'YES'}`,
            )
          }
        }

        // --- collision cost: does harvest membership widen gate reach? ---
        // Per planted query, the ON collection's gated row set minus the
        // OFF collection's, by source_path. The battery's shape contract
        // says the gain may only ever be the body-only note. Updated at
        // the TASK-009 landing (2026-11-15, findings §8(a) "Landing"): the
        // shipped dispatch BYPASSES the gate for the token-shaped query,
        // so its admission delta rides the EXPLICIT gated measurement
        // searches (offGatedRows/onGatedRows above); the word and
        // collision queries keep the gate in production unchanged and
        // stay on their captures.
        const offCollision = scratchCollisionReport as ProbeReport
        const admissionDeltas = new Map<string, string[]>()
        admissionDeltas.set('token-query', setDelta(
          gatedPathSet(onGatedRows), gatedPathSet(offGatedRows),
        ))
        admissionDeltas.set('word-query', setDelta(
          gatedPathSet(wordOn.gatedSparseRows), gatedPathSet((scratchReports.find((r) => r.spec.label === 'word') as ProbeReport).gatedSparseRows),
        ))
        admissionDeltas.set('collision-query', setDelta(
          gatedPathSet(collisionOn.gatedSparseRows), gatedPathSet(offCollision.gatedSparseRows),
        ))
        console.log('\n[coined-token] TASK-007 gate admission deltas (harvest ON minus harvest OFF;'
          + ' token-query from the explicit gated measurement searches, word and collision from the production gated leg):')
        for (const [query, delta] of admissionDeltas) {
          console.log(`    ${query.padEnd(17)} +${delta.length} path(s) [${delta.join(', ') || 'none'}]`)
        }
        const forbiddenShape = new Set([...BATTERY_COLLISION_RELS, BATTERY_WAKE_CONTROL_REL])
        const polluted = [...admissionDeltas.values()].flat().filter((path) => forbiddenShape.has(path))
        expect(polluted, 'no collision-shape note gained wake membership through the harvest').toEqual([])
        expect(
          admissionDeltas.get('token-query'),
          'the token-query admission gain is exactly the body-only note',
        ).toEqual([bodyOnlyRel])
        expect(admissionDeltas.get('word-query'), 'the word query gained no admission').toEqual([])
        expect(admissionDeltas.get('collision-query'), 'the collision query gained no admission').toEqual([])

        printBatterySummary(
          'coined-token-on',
          `(harvest-ON twin venue: ${DISTRACTOR_COUNT} distractors + 2 probes + ${batteryRels.length} battery notes + 1 body-only note, ${treatRows} rows;`
          + ` sparse floor -score >= ${SPARSE_SEARCH_RADIUS}, fused floor ${FUSED_SCORE_FLOOR.toFixed(6)}, topK ${topK})`,
          batteryCases(noteRel, wordRel),
          onReports,
        )
      } finally {
        await mainClient.closeConnection().catch(() => undefined)
      }
    } finally {
      await treatClient.closeConnection().catch(() => undefined)
    }
  }, READY_WAIT_MS + SETTLE_BUDGET_MS)
})

// ---------------------------------------------------------------------------
// TASK-003 replay venue: the production-parity corpus (PLAN Questionnaire A2).
// The scratch corpus cannot stress what the reported failure needs (TASK-002b:
// no token-versus-word divergence at 150 or 300 synthetic distractors), so this
// venue replays the REAL corpus: the developer's live vault is copied with plain
// fs (READ-ONLY source: never registered, never written, never re-indexed), the
// two probe notes are planted in the copy BEFORE the service exists so the
// indexer's startup full scan indexes them, and a scratch service (tmp home,
// fresh milvus-lite dbPath, git.enabled false) indexes the copy into its own
// collection. Relative paths are preserved so the vault-RELATIVE labels of
// scripts/eval/queries-labels.mjs resolve against the copy unchanged.
//
// The build recipe lives here (copy + plant + settle + battery + eval fidelity)
// and is env-gated like the rest of the live tier; `CBTOK_REPLAY=0` skips just
// this pass when a rerun only needs the scratch corpus. The scratch dirs live
// under the plan-owned /tmp/plan-coined-token/ root (PLAN-coined-token Task
// dependencies): afterAll tears the SERVICES down but never deletes them,
// because TASK-005/007 reuse this venue, and only TASK-010 removes the root.
// Reruns rebuild the stamped dirs in place. The live vault is concurrently
// edited by other host sessions: the copy is a snapshot at one moment, the
// `find ... | wc -l` count is recorded at copy time, and the indexer settles on
// that snapshot.

/** ReplaySourceVault is the developer's LIVE production vault, a hard read-only source for this venue. */
const REPLAY_SOURCE_VAULT = '/home/derek/.dsh/obsidian-mem'
/** ReplayPlanRoot is the plan-owned scratch root named in PLAN-coined-token (torn down only at TASK-010). */
const REPLAY_PLAN_ROOT = '/tmp/plan-coined-token'
/** ReplayStamp keys one venue build; the dirs survive the run and TASK-005/007 pick the newest stamp. */
const REPLAY_STAMP = String(RUN_MS)
const REPLAY_VAULT_DIR = join(REPLAY_PLAN_ROOT, `replay-vault-${REPLAY_STAMP}`)
const REPLAY_HOME_DIR = join(REPLAY_PLAN_ROOT, `replay-home-${REPLAY_STAMP}`)
const REPLAY_DB_DIR = join(REPLAY_PLAN_ROOT, `replay-db-${REPLAY_STAMP}`)
/** RepoRoot anchors the eval-harness spawn and the committed artifact paths; the test file lives at packages/service/tests/integration/. */
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
/** ReplayEvalOut is where the in-test recall-eval spawn writes this run's replay artifact (docs/research copies are deliberate, made from here). */
const REPLAY_EVAL_OUT = join(REPLAY_PLAN_ROOT, `replay-eval-${REPLAY_STAMP}.json`)
/** ReplayBaselineArtifact is the committed 2026-11-13 production-parity winner the fidelity check compares against. */
const REPLAY_BASELINE_ARTIFACT = join(
  REPO_ROOT, 'docs', 'research', 'eval-split-strip-on-d078-s475-k60-m016129-wakegate.json',
)

/**
 * REPLAY_WORD is the fresh coined WORD for the replay corpus. The scratch
 * RUN_WORD (zomblethorn) is NOT usable here: a production note
 * (obsidian-mem-choosing-searchable-probe-tokens-when-asserting-notes-are-found.md)
 * carries it in prose, so on the copied corpus it is no longer a unique term and
 * could not serve as the control. The replay word must exist nowhere in the
 * source vault; the corpus test asserts the contamination check.
 */
const REPLAY_WORD = 'quibblesnort'

/** ReplayRouteWidthCap bounds the two OFF-production views (their widened limit and ef) at production scale instead of requesting the whole collection: an explicit ceiling. It exceeds the current collection row count, so at this corpus the views stay exhaustive and the probe's raw scores are fully reportable (the row DUMPS are already capped at PRINT_ROW_LIMIT). */
const REPLAY_ROUTE_WIDTH_CAP = 1_000

/** REPLAY_MIN_NOTES_FLOOR is the loose sanity floor shared by the two venue pins (the copy pass carried notes; the baseline collection settled before the twin runs). The live vault carries hundreds of indexed notes, so 100 catches a mis-pointed copy or an unprovisioned collection; it never claims a corpus size. */
const REPLAY_MIN_NOTES_FLOOR = 100

// EVAL_SPAWN_MAX_BUFFER_BYTES and EVAL_SPAWN_TIMEOUT_MS are the budgets of
// every spawned recall-eval child (spawnRecallEvalCell): the child prints a
// per-query table for every labeled query, so its stdout buffer is large by
// design, and one child is a full read-only sweep of the venue collection.
const EVAL_SPAWN_MAX_BUFFER_BYTES = 32 * 1024 * 1024
const EVAL_SPAWN_TIMEOUT_MS = 600_000

/** EvalABItBudgetMs is the it()-level budget of the two replay A/B tests that each spawn FOUR recall-eval children in one pass (TASK-005 Part 2 eval side, TASK-007 Part 2 dual re-index). */
const EVAL_A_B_IT_BUDGET_MS = 2_700_000

/** REPLAY_GATE_VARIANTS is the TASK-005 A/B roster, production first (the same-session baseline every variant row compares against, per the TASK-005 measurement rules). */
const REPLAY_GATE_VARIANTS = ['production', 'prefer-gated', 'token-bypass', 'prefer-gated-ungated-score'] as const
type ReplayGateVariant = typeof REPLAY_GATE_VARIANTS[number]

/** ReplayEvalVariantOut names one variant's artifact beside the TASK-003 baseline artifact (the production run is re-spawned IN THIS INVOCATION as the baseline row; venue drift between invocations is documented, so cross-stamp rows are never compared). */
function replayEvalVariantOut(variant: string): string {
  return join(REPLAY_PLAN_ROOT, `replay-eval-${REPLAY_STAMP}-${variant}.json`)
}

// TASK-007 Part 2 (Questionnaire A2): the TREATMENT twin. The SAME planted
// replay notes (a byte twin of this stamp's replay vault) re-indexed with
// the harvest seam ON into a second scratch dbPath; the venue's own service
// collection is the BASELINE (harvest OFF, shipped extraction). Unlike the
// baseline venue dirs, which survive for TASK-010, these three twins are
// torn down with the run (TASK-007's Definition of Done).
const REPLAY_TREAT_VAULT_DIR = join(REPLAY_PLAN_ROOT, `replay-treatment-vault-${REPLAY_STAMP}`)
const REPLAY_TREAT_HOME_DIR = join(REPLAY_PLAN_ROOT, `replay-treatment-home-${REPLAY_STAMP}`)
const REPLAY_TREAT_DB_DIR = join(REPLAY_PLAN_ROOT, `replay-treatment-db-${REPLAY_STAMP}`)

/** PrintGateVariantComparison prints the decision table: one row per variant, aggregates plus the two synthetic probe outcomes, each non-production row carrying its deltas against the same-session production row. */
function printGateVariantComparison(artifacts: ReadonlyMap<ReplayGateVariant, EvalArtifact>): void {
  console.log('\n=== [coined-token-replay] TASK-005 Part 2 A/B: 17 labeled queries per gate variant (same session, same collection, same shipped knobs; deltas are against the SAME-SESSION production row)')
  console.log(
    '    variant                       recall-of-labeled  forbidden  forbRate  P@k    returned  labelHits  token probe          word probe',
  )
  const base = artifacts.get('production')
  if (base === undefined) {
    throw new Error('the production variant never ran; there is no baseline row')
  }
  for (const [variant, artifact] of artifacts) {
    const a = artifact.aggregates
    const delta = (value: number, reference: number): string => {
      const diff = value - reference
      return diff === 0 ? '' : ` (${diff > 0 ? '+' : ''}${diff})`
    }
    const probeLine = (id: string): string => {
      const probe = artifact.probes?.find((candidate) => candidate.id === id)
      if (probe === undefined) {
        return 'MISSING'
      }
      return probe.surfaced ? `YES rank ${probe.fusedPageRank ?? '?'}` : 'NO'
    }
    console.log(
      `    ${variant.padEnd(28)}`
      + `  ${`${a.relevantLabelHits}/${a.relevantLabels}${variant === 'production' ? '' : delta(a.relevantLabelHits, base.aggregates.relevantLabelHits)}`.padEnd(17)}`
      + `  ${`${a.forbidden}${variant === 'production' ? '' : delta(a.forbidden, base.aggregates.forbidden)}`.padStart(5)}          `
      + `  ${(a.forbiddenRate ?? Number.NaN).toFixed(3).padEnd(8)}`
      + `  ${(a.precisionAtK ?? Number.NaN).toFixed(3).padEnd(7)}`
      + `  ${String(a.returned).padStart(5)}      `
      + `  ${String(a.relevantLabelHits).padStart(5)}      `
      + `  ${probeLine('token-probe').padEnd(20)}`
      + `  ${probeLine('word-probe')}`,
    )
  }
}

/** PrintGateVariantRowDiffs diffs one variant's returned pages against the production artifact per labeled query, printing every moved query's before/after pages, and returns the moved-query count. The prefer-gated-ungated-score aggregate delta is a COST number, so the row-level movement gets quoted, not just the aggregate. */
function printGateVariantRowDiffs(base: EvalArtifact, variant: EvalArtifact, variantName: string): number {
  let moved = 0
  const lines: string[] = []
  for (const baseQuery of base.queries) {
    const variantQuery = variant.queries.find((candidate) => candidate.id === baseQuery.id)
    if (variantQuery === undefined) {
      lines.push(`    ${baseQuery.id}: MISSING from the variant artifact`)
      moved += 1
      continue
    }
    const basePaths = baseQuery.returned.map((row) => row.source_path)
    const variantPaths = variantQuery.returned.map((row) => row.source_path)
    const same = basePaths.length === variantPaths.length && basePaths.every((path, index) => path === variantPaths[index])
    if (same) {
      continue
    }
    moved += 1
    lines.push(`    ${baseQuery.id}: production page ${basePaths.length} rows -> variant page ${variantPaths.length} rows`)
    lines.push(`      production: ${basePaths.map((path, index) => `${index + 1}:${path.split('/').pop()}`).join(' | ')}`)
    lines.push(`      variant   : ${variantPaths.map((path, index) => `${index + 1}:${path.split('/').pop()}`).join(' | ')}`)
    const lost = basePaths.filter((path) => !variantPaths.includes(path))
    const gained = variantPaths.filter((path) => !basePaths.includes(path))
    if (lost.length > 0 || gained.length > 0) {
      lines.push(`      lost [${lost.map((p) => p.split('/').pop()).join(', ') || 'none'}] gained [${gained.map((p) => p.split('/').pop()).join(', ') || 'none'}]`)
    }
  }
  console.log(`\n=== [coined-token-replay] TASK-005 row diffs: production vs ${variantName} (${moved} moved queries)`)
  for (const line of lines) {
    console.log(line)
  }
  return moved
}

/** IsReplayEligible answers whether one source-relative path is a note the indexer's own walk could ever index: a .md file with no dot segment and a name isReservedNonIndexed does not reserve. The copy filter rides this rule so copied file count == expected settle count. */
function isReplayEligible(rel: string): boolean {
  if (!rel.endsWith('.md')) {
    return false
  }
  const parts = rel.split('/')
  return !parts.some((part) => part.startsWith('.')) && !isReservedNonIndexed(parts[parts.length - 1] as string)
}

/** SourceFindCount is the shell-shaped `find ... | wc -l` snapshot of the read-only source at copy time: the live vault is concurrently edited by other host sessions, so the run records its snapshot moment instead of pretending the source is static. */
function sourceFindCount(): number {
  return execFileSync('find', [
    REPLAY_SOURCE_VAULT,
    '-name', '*.md',
    '-not', '-path', '*/.obsidian-mem/*',
    '-not', '-path', '*/.git/*',
  ], { encoding: 'utf8' }).trim().split('\n').length
}

/** CopyReplayNotes fs-copies the eligible notes from the READ-ONLY source into dest, preserving relative paths (the labels resolve vault-relative, so the copy must keep the layout); dest is rebuilt, so a rerun replaces the previous snapshot. Returns the copied vault-relative list. */
function copyReplayNotes(source: string, dest: string): string[] {
  rmSync(dest, { recursive: true, force: true })
  mkdirSync(dest, { recursive: true })
  const walked = readdirSync(source, { recursive: true }) as string[]
  const rels = walked.filter(isReplayEligible).sort()
  for (const rel of rels) {
    const absolute = join(dest, rel)
    mkdirSync(dirname(absolute), { recursive: true })
    copyFileSync(join(source, rel), absolute)
  }
  return rels
}

/** CopyNotesTree fs-copies every eligible note from source into an EXISTING dest, preserving relative paths and NOT rebuilding dest. TASK-007's twin lane: copy a settled venue vault byte-for-byte (dot dirs stay out by the eligibility rule, so the twin carries no sidecar state file and its own indexer treats every note as new). Returns the copied vault-relative list. */
function copyNotesTree(source: string, dest: string): string[] {
  mkdirSync(dest, { recursive: true })
  const walked = readdirSync(source, { recursive: true }) as string[]
  const rels = walked.filter(isReplayEligible).sort()
  for (const rel of rels) {
    const absolute = join(dest, rel)
    mkdirSync(dirname(absolute), { recursive: true })
    copyFileSync(join(source, rel), absolute)
  }
  return rels
}

/** WakeStats is one collection's stored wake_keywords statistics, computed from every row in it (the same columns the search gate reads). */
interface WakeStats {
  rows: number
  zeroWake: number
  mean: number
  max: number
  atCap: number
  vocabulary: number
  vocabularySet: ReadonlySet<string>
}

/** WakeStatsOf reads every stored wake_keywords array in the collection through one read-only query and computes the stats TASK-007 cross-checks against TASK-006's offline replay prediction (array size mean/max, the 96-cap saturation count, and the distinct wake vocabulary). */
async function wakeStatsOf(client: MilvusClient, label: string): Promise<WakeStats> {
  const response = assertOk(await client.query({
    collection_name: MILVUS_COLLECTION,
    expr: `${MILVUS_FIELDS.sourcePath} != ""`,
    output_fields: [MILVUS_FIELDS.chunkId, MILVUS_FIELDS.wakeKeywords],
    consistency_level: MILVUS_CONSISTENCY_LEVEL,
  } as unknown as SdkQueryRequest), `query all wake_keywords (${label})`) as { data?: unknown }
  const data = Array.isArray(response.data) ? response.data : []
  let sizesTotal = 0
  let max = 0
  let zeroWake = 0
  let atCap = 0
  const vocabulary = new Set<string>()
  for (const row of data) {
    const value = (row as Record<string, unknown>)[MILVUS_FIELDS.wakeKeywords]
    const keywords = Array.isArray(value) ? value.map((keyword) => String(keyword)) : []
    sizesTotal += keywords.length
    max = Math.max(max, keywords.length)
    if (keywords.length === 0) {
      zeroWake += 1
    }
    if (keywords.length >= MILVUS_ARRAY_CAPACITIES.wakeKeywords) {
      atCap += 1
    }
    for (const keyword of keywords) {
      vocabulary.add(keyword)
    }
  }
  const rows = data.length
  return {
    rows,
    zeroWake,
    mean: rows === 0 ? 0 : sizesTotal / rows,
    max,
    atCap,
    vocabulary: vocabulary.size,
    vocabularySet: vocabulary,
  }
}

/** PrintWakeStats prints the per-collection stats table row pair the findings doc quotes. */
function printWakeStats(baseline: WakeStats, treatment: WakeStats): void {
  console.log('\n[coined-token-replay] TASK-007 stored wake-array stats (every row of each collection; capacity '
    + `${MILVUS_ARRAY_CAPACITIES.wakeKeywords}, element cap ${MILVUS_ARRAY_ELEMENT_MAX_LENGTHS.wakeKeywords})`)
  console.log('    collection            rows   zero-wake  mean    max   at-cap  distinct vocabulary')
  for (const [label, stats] of [['BASELINE (harvest OFF)', baseline], ['TREATMENT (harvest ON)', treatment]] as const) {
    console.log(
      `    ${label.padEnd(24)} ${String(stats.rows).padStart(4)}  ${String(stats.zeroWake).padStart(8)}`
      + `  ${stats.mean.toFixed(4).padStart(6)}  ${String(stats.max).padStart(3)}`
      + `  ${String(stats.atCap).padStart(6)}  ${String(stats.vocabulary).padStart(18)}`,
    )
  }
}

/** ReplayProbeNote renders one planted probe note: the distractor generator's frontmatter shape (the one the indexer is proven to settle) plus a shared bench-house body. */
function replayProbeNote(title: string, description: string, body: string): string {
  const day = new Date(RUN_MS).toISOString().slice(0, 10)
  return [
    '---',
    `index_title: ${JSON.stringify(title)}`,
    `index_description: ${JSON.stringify(description)}`,
    'type: reference',
    'archive: false',
    `created: '${day}'`,
    `updated: '${day}'`,
    'read_count: 0',
    '---',
    '',
    body,
  ].join('\n')
}

/** EvalArtifactRow is one returned row of an eval artifact, as far as the fidelity comparison and the TASK-005 row diffs read it. */
interface EvalArtifactRow {
  source_path: string
  score: number
}

interface EvalArtifactQuery {
  id: string
  labels: { relevant: readonly string[] }
  returned: readonly EvalArtifactRow[]
  metrics: {
    returned: number
    relevant: number
    forbidden: number
    relevantLabelHits: number
    relevantLabels: number
  }
}

/** EvalArtifactProbe is one SYNTHETIC --probe row of a TASK-005 variant artifact. */
interface EvalArtifactProbe {
  id: string
  expected: string
  surfaced: boolean
  fusedPageRank: number | null
}

interface EvalArtifact {
  server: { rowCount: number }
  config?: {
    gateVariant?: string
    tokenBypassCoverage?: { queries: number, firing: number, firingQueryIds: readonly string[] }
  }
  aggregates: {
    queries: number
    returned: number
    relevant: number
    acceptable: number
    forbidden: number
    relevantLabels: number
    relevantLabelHits: number
    precisionAtK: number | null
    forbiddenRate: number | null
  }
  queries: readonly EvalArtifactQuery[]
  probes?: readonly EvalArtifactProbe[]
}

/**
 * SpawnRecallEvalCell runs one scripts/eval/recall-eval.mjs child against a
 * venue server through the MEMLITE_JSON seam: the ONE shape every spawn
 * call site shares (cwd, buffer and timeout budgets, the stdout/stderr
 * echo, the exit-status pin) plus the shipped knob set assembled from the
 * imported src/search.ts constants at this one site, so no call site can
 * restate a tuning value. It answers the child's parsed artifact.
 * `spawnLabel` rides the exit-status pin message; `gateVariant` stays
 * omitted for the harness default production shape; `probeSpecs` are the
 * SYNTHETIC id::query::expected rows riding the run outside the labeled
 * aggregates.
 */
function spawnRecallEvalCell(options: {
  spawnLabel: string
  portFile: string
  vaultPath: string
  outPath: string
  gateVariant?: string
  probeSpecs?: readonly string[]
}): EvalArtifact {
  const spawned = spawnSync(process.execPath, ['scripts/eval/recall-eval.mjs',
    '--mode', 'split-rrf',
    '--wake-gate',
    ...(options.gateVariant === undefined ? [] : ['--gate-variant', options.gateVariant]),
    '--dense-radius', String(DENSE_SEARCH_RADIUS),
    '--dense-range', String(DENSE_RANGE_MAX),
    '--sparse-radius', String(SPARSE_SEARCH_RADIUS),
    '--min-score', String(FUSED_SCORE_FLOOR),
    '--vault-path', options.vaultPath,
    ...(options.probeSpecs ?? []).flatMap((probeSpec) => ['--probe', probeSpec]),
    '--out', options.outPath,
  ], {
    cwd: REPO_ROOT,
    env: { ...process.env, MEMLITE_JSON: options.portFile },
    encoding: 'utf8',
    maxBuffer: EVAL_SPAWN_MAX_BUFFER_BYTES,
    timeout: EVAL_SPAWN_TIMEOUT_MS,
  })
  console.log(spawned.stdout)
  if (spawned.stderr !== '') {
    console.log(spawned.stderr)
  }
  expect(spawned.status, `${options.spawnLabel} exited ${spawned.status}`).toBe(0)
  return JSON.parse(readFileSync(options.outPath, 'utf8')) as EvalArtifact
}

/** MissedLabelSet returns, per query id, the string relevant labels (no `*` prefix family) with no returned row at vault-relative path equality. Both artifacts store labels.relevant as plain strings and returned rows with source_path, so the comparison is data-only. */
function missedLabelSet(artifact: EvalArtifact): Map<string, string[]> {
  const missed = new Map<string, string[]>()
  for (const query of artifact.queries) {
    const paths = new Set(query.returned.map((row) => row.source_path))
    missed.set(query.id, query.labels.relevant
      .filter((label) => !label.endsWith('*'))
      .filter((label) => !paths.has(label)))
  }
  return missed
}

/** PrintFidelityComparison lines up the replay artifact against the committed production winner: server scale, aggregates, and the per-query missed-label sets (the Part C fidelity bar). */
function printFidelityComparison(replay: EvalArtifact, baseline: EvalArtifact): { same: boolean, totalMissedReplay: number, totalMissedBaseline: number } {
  console.log('\n=== [coined-token-replay] Part C fidelity vs the committed 2026-11-13 production winner')
  console.log(
    `    collection rows: replay ${replay.server.rowCount} vs baseline ${baseline.server.rowCount}`
    + ` (corpus drift since the baseline: notes landed in the live vault after 2026-11-13)`,
  )
  const fmtAgg = (a: EvalArtifact['aggregates']) =>
    `returned=${a.returned} relevant=${a.relevant} acceptable=${a.acceptable} forbidden=${a.forbidden}`
    + ` labelHits=${a.relevantLabelHits}/${a.relevantLabels} P@k=${a.precisionAtK === null ? 'n/a' : a.precisionAtK.toFixed(3)}`
    + ` forbRate=${a.forbiddenRate === null ? 'n/a' : a.forbiddenRate.toFixed(3)}`
  console.log(`    baseline aggregates: ${fmtAgg(baseline.aggregates)}`)
  console.log(`    replay  aggregates: ${fmtAgg(replay.aggregates)}`)
  const missedReplay = missedLabelSet(replay)
  const missedBaseline = missedLabelSet(baseline)
  console.log('    query                        baseline missed-labels            replay missed-labels             match')
  let same = true
  for (const [id, baseMissed] of missedBaseline) {
    const repMissed = missedReplay.get(id) ?? []
    const isSame = baseMissed.length === repMissed.length && baseMissed.every((label) => repMissed.includes(label))
    same = same && isSame
    const fmtSet = (labels: readonly string[]) => (labels.length === 0 ? '(none)' : labels.map((l) => l.split('/').pop()).join(','))
    console.log(
      `    ${id.padEnd(26)} ${fmtSet(baseMissed).padEnd(36)} ${fmtSet(repMissed).padEnd(33)} ${isSame ? 'SAME' : 'DIFF'}`,
    )
    if (!isSame) {
      for (const label of baseMissed.filter((l) => !repMissed.includes(l))) {
        console.log(`      only in BASELINE missed: ${label}`)
      }
      for (const label of repMissed.filter((l) => !baseMissed.includes(l))) {
        console.log(`      only in REPLAY missed: ${label}`)
      }
    }
  }
  const total = (map: Map<string, string[]>) => [...map.values()].reduce((n, v) => n + v.length, 0)
  return { same, totalMissedReplay: total(missedReplay), totalMissedBaseline: total(missedBaseline) }
}

const describeReplay = process.env.CBTOK_REPLAY === '0' ? describe.skip : describeLive

describeReplay('live coined-token replay venue: production copy, probes, battery, eval fidelity, the TASK-005 gate-variant A/B, and the TASK-007 harvest dual re-index (PLAN-coined-token TASK-003/TASK-005/TASK-007, RUN_LIVE=1)', () => {
  let service: ObsidianMemService | null = null
  let launcherRef: MilvusLauncher | null = null
  let copiedRels: string[] = []
  let sourceCount = 0
  let tokenRel = ''
  let wordRel = ''
  /** TASK-007: vault-relative path of the planted body-only token note. */
  let bodyRel = ''
  let entryCount = 0
  let collectionRows = 0
  /** TASK-005: the Part B probe captures, reused so the bench-side gate-variant pass fuses the SAME production dispatches instead of re-running them. */
  let replayProbeReports: ProbeReport[] = []
  /** TASK-007 Part 2: the harvest-ON twin's lite child, killed in afterAll. */
  let replayTreatLauncher: MilvusLauncher | null = null

  beforeAll(async () => {
    if (!existsSync(join(REPLAY_SOURCE_VAULT, 'GLOBAL.md'))) {
      throw new Error(`replay source vault ${REPLAY_SOURCE_VAULT} is missing GLOBAL.md; refusing to copy a vault this test does not recognize`)
    }
    mkdirSync(REPLAY_PLAN_ROOT, { recursive: true })
    sourceCount = sourceFindCount()
    copiedRels = copyReplayNotes(REPLAY_SOURCE_VAULT, REPLAY_VAULT_DIR)
    tokenRel = `coined-token-recall-probe-${RUN_TOKEN}.md`
    wordRel = `coined-word-recall-probe-${REPLAY_WORD}.md`
    // The probes go in BEFORE the service exists, exactly like the scratch
    // distractor seed: the indexer's startup full scan is what indexes them.
    writeFileSync(join(REPLAY_VAULT_DIR, tokenRel), replayProbeNote(
      `Coined token recall probe: ${RUN_TOKEN}`,
      `Replay-vault probe note carrying the run token ${RUN_TOKEN}; delete-safe.`,
      tokenProbeBody(RUN_TOKEN, CORPUS_LINES_REPLAY),
    ))
    writeFileSync(join(REPLAY_VAULT_DIR, wordRel), replayProbeNote(
      `Coined word recall probe: ${REPLAY_WORD}`,
      `Replay-vault control note carrying the coined word ${REPLAY_WORD}; delete-safe.`,
      wordProbeBody(REPLAY_WORD, CORPUS_LINES_REPLAY),
    ))
    // TASK-007: the body-only decision probe joins the plant lane (neutral
    // filename; token in body prose only).
    bodyRel = seedBodyOnlyTokenNote(REPLAY_VAULT_DIR, RUN_TOKEN, CORPUS_LINES_REPLAY)
    console.log(
      `[coined-token-replay] venue built at ${REPLAY_VAULT_DIR} from the READ-ONLY ${REPLAY_SOURCE_VAULT}:`
      + ` find-count ${sourceCount} at snapshot, copied ${copiedRels.length} eligible notes`
      + ` (dot segments and reserved names the indexer never indexes stay out),`
      + ` probes planted ${tokenRel} + ${wordRel} + ${bodyRel}`,
    )

    service = new ObsidianMemService(
      fakeCtx(),
      {
        // The replay copy is the one SHARED vault of THIS service; the live
        // vault is never registered anywhere.
        vaults: [{ path: REPLAY_VAULT_DIR, mode: 'shared' }],
        milvus: { dbPath: REPLAY_DB_DIR },
        // The throwaway copy stays git-free (same knob as the scratch pass).
        git: { enabled: false },
      },
      {
        homedir: () => REPLAY_HOME_DIR,
        embedder: benchEmbedder,
        prewarm: () => undefined,
        launcherFactory: (options): MilvusLauncherLike => {
          const launcher = new MilvusLauncher(options)
          launcherRef = launcher
          return launcher
        },
      },
    )
  }, 120_000)

  afterAll(async () => {
    if (service !== null) {
      await service.stop().catch(() => undefined)
    }
    const pid = launcherRef?.ownedChild?.pid
    if (pid !== undefined && childAlive(pid)) {
      process.kill(pid, 'SIGKILL')
    }
    // TASK-007: the harvest twin's lite child dies with the run, and its
    // three dirs are the run's ONLY teardown (the Definition of Done:
    // scratch treatment dirs torn down). The baseline venue dirs survive
    // untouched, removal owned by TASK-010.
    const treatPid = replayTreatLauncher?.ownedChild?.pid
    if (treatPid !== undefined && childAlive(treatPid)) {
      process.kill(treatPid, 'SIGKILL')
    }
    for (const dir of [REPLAY_TREAT_DB_DIR, REPLAY_TREAT_VAULT_DIR, REPLAY_TREAT_HOME_DIR]) {
      rmSync(dir, { recursive: true, force: true })
    }
    // The BASELINE venue SURVIVES on purpose: TASK-005/007 rode these dirs
    // and only TASK-010 removes /tmp/plan-coined-token/.
    console.log(
      `[coined-token-replay] RESULT venue ${REPLAY_VAULT_DIR} (${copiedRels.length} copied notes + 3 planted)`
      + ` | state entries ${entryCount} | ${MILVUS_COLLECTION} rows ${collectionRows}`
      + ` | db ${REPLAY_DB_DIR} | home ${REPLAY_HOME_DIR}`
      + ` | eval artifact ${REPLAY_EVAL_OUT}`
      + ` | TASK-007 harvest twin torn down (db ${REPLAY_TREAT_DB_DIR})`,
    )
  })

  it('replay corpus: the copied vault plus planted probes settle in the sidecar state file', async () => {
    expect(copiedRels.length, 'the copy pass carried notes').toBeGreaterThan(REPLAY_MIN_NOTES_FLOOR)

    // Provisioning starts the milvus-lite spawn and the full scan; there is no
    // executeWrite here, so this test owns the ensure call the scratch pass
    // got for free from its write test.
    const notice = await service!.ensureWriteAccess()
    console.log(`[coined-token-replay] provisioning settled${notice === undefined ? '' : ` (notice: ${notice})`}`)

    // Contamination: a copied note carrying a probe term would silently hand
    // that term IDF mass on the venue this battery measures against. The word
    // probe is the live risk (the scratch RUN_WORD really appears in one
    // production note; REPLAY_WORD must not).
    const probeTerms = [RUN_TOKEN, REPLAY_WORD]
    for (const rel of copiedRels) {
      const text = readFileSync(join(REPLAY_VAULT_DIR, rel), 'utf8')
      for (const term of probeTerms) {
        expect(text.includes(term), `copied note ${rel} carries the probe term ${term}`).toBe(false)
      }
    }
    // TASK-007 body-only note shape contract (same pins as the scratch
    // venue): the token rides the body prose, the FILENAME stays term-free
    // (a token there would ride the shipped file-slug wake path and the
    // probe would measure nothing), and the replay WORD stays out.
    const bodyText = readFileSync(join(REPLAY_VAULT_DIR, bodyRel), 'utf8')
    expect(bodyText.includes(RUN_TOKEN), 'the body-only note carries the run token in its body').toBe(true)
    expect(bodyRel.includes(RUN_TOKEN), 'the body-only note path stays term-free').toBe(false)
    expect(bodyText.includes(REPLAY_WORD), 'the body-only note carries no coined word').toBe(false)

    // Settle on the sidecar state file, then reconcile like the wake-gate
    // spec: report expected vs settled, and name every file that did not get
    // an entry. The copy filter already excludes what the indexer's walk
    // never indexes (dot segments, reserved names), so any miss here is the
    // indexer's own decision and stays visible in the log.
    const expectedEntries = copiedRels.length + 3
    const settleStartedAt = Date.now()
    let lastProgressLogAt = Date.now()
    await vi.waitFor(
      () => {
        if (Date.now() - lastProgressLogAt >= PROGRESS_TRACE_MS) {
          lastProgressLogAt = Date.now()
          const seen = Object.keys(readIndexState(REPLAY_VAULT_DIR)?.files ?? {}).length
          console.log(
            `[coined-token-replay] corpus settle waiting at +${((Date.now() - settleStartedAt) / 1000).toFixed(0)}s`
            + ` (${seen} of ${expectedEntries} state entries; indexer ${JSON.stringify(service!.status().indexer)})`,
          )
        }
        const seen = Object.keys(readIndexState(REPLAY_VAULT_DIR)?.files ?? {}).length
        expect(seen, `state file holds ${seen} of ${expectedEntries} entries`).toBeGreaterThanOrEqual(expectedEntries)
      },
      { timeout: SETTLE_BUDGET_MS, interval: SETTLE_POLL_INTERVAL_MS },
    )

    const files = readIndexState(REPLAY_VAULT_DIR)!.files
    entryCount = Object.keys(files).length
    const missing = [...copiedRels, tokenRel, wordRel, bodyRel].filter((rel) => files[rel] === undefined)
    const extra = Object.keys(files).filter((rel) => !copiedRels.includes(rel) && rel !== tokenRel && rel !== wordRel && rel !== bodyRel)
    const chunks = Object.values(files).reduce((total, entry) => total + entry.chunkIds.length, 0)
    console.log(
      `[coined-token-replay] corpus settle +${((Date.now() - settleStartedAt) / 1000).toFixed(1)}s:`
      + ` expected ${expectedEntries} (${copiedRels.length} copied + 3 planted), settled ${entryCount} entries,`
      + ` ${chunks} chunks | missing ${JSON.stringify(missing)} | unexpected ${JSON.stringify(extra)}`
      + ` | indexer ${JSON.stringify(service!.status().indexer)}`,
    )
    expect(missing.slice(0, 10), `notes without a state entry (${missing.length})`).toEqual([])
    expect(extra.slice(0, 10), `unexpected state entries (${extra.length})`).toEqual([])
    // The house-shape bodies chunk-split at headings into several section
    // chunks (the planted token/word probes carry 4 each too); the exact
    // count is not a property of the probe, the twin-parity row-count pin
    // in the Part 2 pass is what guards it.
    expect(files[bodyRel]?.chunkIds.length ?? 0, `the body-only probe ${bodyRel} indexed at least one chunk`)
      .toBeGreaterThanOrEqual(1)
  }, READY_WAIT_MS + SETTLE_BUDGET_MS)

  it('replay battery: the shipped dispatch measured per stage on the production-parity corpus (TASK-003 Part B)', async () => {
    const address = service!.status().milvus.address
    if (address === null) {
      throw new Error(`the replay service reported no milvus address (state ${service!.status().state})`)
    }
    const client = await readyMilvusClient(address)
    try {
      collectionRows = Number(assertOk(await client.count({ collection_name: MILVUS_COLLECTION }), 'count').data ?? 0)
      const width = Math.min(collectionRows, REPLAY_ROUTE_WIDTH_CAP)
      console.log(
        `[coined-token-replay] instrumented pass: ${MILVUS_COLLECTION} at ${address}, ${collectionRows} rows`
        + ` (scratch venue ran the SAME battery on ${DISTRACTOR_COUNT} distractors + 2 probes; the two lite instances`
        + ' are sequential, not concurrent, per vitest describe order and afterAll teardowns)'
        + ` | venue ${REPLAY_VAULT_DIR}`
        + ` | off-production views widened to ${width} (cap ${REPLAY_ROUTE_WIDTH_CAP})`,
      )
      console.log(
        `    knobs: dense radius ${DENSE_SEARCH_RADIUS} (exclusive) range ${DENSE_RANGE_MAX} ef ${DENSE_SEARCH_EF}`
        + ` | sparse floor -score >= ${SPARSE_SEARCH_RADIUS}, wake gate ${SPARSE_WAKE_GATE_ENABLED}`
        + ` | fused floor ${FUSED_SCORE_FLOOR.toFixed(6)} | topK ${SEARCH_DEFAULT_TOP_K} oversample ${CANDIDATE_OVERSAMPLE}`,
      )
      expect(collectionRows, 'the replay collection holds at least one chunk per settled note')
        .toBeGreaterThanOrEqual(copiedRels.length + 3)

      const reports = await instrumentRun({
        client,
        topK: SEARCH_DEFAULT_TOP_K,
        header: '',
        run: {
          rowCount: collectionRows,
          specs: [
            { label: 'token', query: RUN_TOKEN, rel: tokenRel, absolute: join(REPLAY_VAULT_DIR, tokenRel) },
            { label: 'word', query: REPLAY_WORD, rel: wordRel, absolute: join(REPLAY_VAULT_DIR, wordRel) },
          ],
          unbandedWidthCap: REPLAY_ROUTE_WIDTH_CAP,
        },
      })
      replayProbeReports = reports

      // The same dispatch-mechanics pins as the scratch pass, never outcome
      // pins: which stage kills the token is what this pass prints. The
      // TASK-009 landing (2026-11-15, findings §8(a) "Landing") updated the
      // clause pin to the shipped bypass-capable shape: a token-shaped query
      // answers with the base expr (clause omitted), every other query rides
      // the gate unchanged.
      for (const report of reports) {
        const label = report.spec.label
        const gateClause = `ARRAY_CONTAINS_ANY(${MILVUS_FIELDS.wakeKeywords}`
        const gatedExpr = report.gatedExpr ?? ''
        const bypassFires = isTokenShapedWakeQuery(sparseWakeFilterTokens(sparseQueryTokens(report.spec.query)))
        if (SPARSE_WAKE_GATE_ENABLED) {
          expect(
            gatedExpr.includes(gateClause),
            `${label}: the sparse route ${bypassFires ? 'bypassed (the shipped TASK-009 shape)' : 'rode'} the wake gate`,
          ).toBe(!bypassFires)
          if (!bypassFires) {
            expect(gatedExpr, `${label}: the gate list carries the probe term`).toContain(`"${report.spec.query}"`)
          }
        }
        expect(report.preGateExpr ?? '', `${label}: the pre-gate expr carries no wake clause`)
          .not.toContain(MILVUS_FIELDS.wakeKeywords)
        expect(locateRow(report.denseUnbandedRows, report.spec).rank, `${label}: the note has a dense row inside the width cap`)
          .not.toBeNull()
        expect(report.storedWakeKeywords.length, `${label}: stored wake_keywords came back`)
          .toBeGreaterThan(0)
        const dense = locateRow(report.denseUnbandedRows, report.spec)
        const gated = locateRow(report.gatedSparseRows, report.spec)
        const preGate = locateRow(report.preGateSparseRows, report.spec)
        console.log(
          `[coined-token-replay] ${label} outcome: production page ${report.productionPage.length} rows`
          + ` | surfaced ${report.productionPage.some((row) => row.source_path === report.spec.absolute) ? 'YES' : 'NO'}`
          + ` | dense raw ${formatOptionalScore(dense.score)} at rank ${dense.rank ?? '-'} (radius ${DENSE_SEARCH_RADIUS} exclusive)`
          + ` | sparse gated raw ${formatOptionalScore(gated.score)} at rank ${gated.rank ?? '-'}`
          + ` vs pre-gate raw ${formatOptionalScore(preGate.score)} at rank ${preGate.rank ?? '-'}`
          + ` (floor -score >= ${SPARSE_SEARCH_RADIUS})`
          + ` | stored wake_keywords ${containsProbeVerdict(report.storedWakeKeywords, report.spec)}`,
        )
      }
    } finally {
      await client.closeConnection().catch(() => undefined)
    }
  }, READY_WAIT_MS + SETTLE_BUDGET_MS)

  it('replay gate variants: the four dispatch shapes measured per probe on the production-parity corpus (TASK-005 Part 2, bench side)', async () => {
    // The decision venue for candidate (a): the same runGateVariants entry
    // point TASK-004 wired in the scratch venue, on the collection where the
    // shipped stack demonstrably drops the token note. The two cases fuse the
    // Part B production captures (never re-dispatched).
    expect(replayProbeReports.length, 'the Part B battery produced the production captures').toBe(2)
    const address = service!.status().milvus.address
    if (address === null) {
      throw new Error(`the replay service reported no milvus address (state ${service!.status().state})`)
    }
    const client = await readyMilvusClient(address)
    try {
      const topK = SEARCH_DEFAULT_TOP_K
      const reports = await runGateVariants({
        client,
        logPrefix: 'coined-token-replay',
        topK,
        cases: replayProbeReports.map((report) => ({ spec: report.spec, report })),
      })

      // PIN (mirror warrant): on THIS collection too the bench's production
      // shape must reproduce hybridSearch's own page row for row.
      for (const report of reports) {
        const source = replayProbeReports.find((candidate) => candidate.spec.label === report.spec.label)
        if (source === undefined) {
          throw new Error(`${report.spec.label}: no production capture backs this replay case`)
        }
        const production = outcomeOf(report, 'production')
        expect(
          production.page.map((row) => String(row[MILVUS_FIELDS.chunkId])),
          `${report.spec.label}: the fuseRrfMirror replay page reproduces the shipped page (chunk_ids)`,
        ).toEqual(source.productionPage.map((result) => String(result.chunk_id)))
        expect(
          production.page.map((row) => Number(row.score)),
          `${report.spec.label}: the fuseRrfMirror replay page reproduces the shipped page (fused scores)`,
        ).toEqual(source.productionPage.map((result) => result.score))
        expect(production.denseRows, `${report.spec.label}: every mode fused the one dense capture`)
          .toBe(outcomeOf(report, 'prefer-gated').denseRows)
      }

      // PIN (the bypass predicate's reach): token fires, word keeps.
      for (const report of reports) {
        const expr = (outcomeOf(report, 'token-bypass').legs[0] as VariantSparseLeg).expr ?? ''
        if (SPARSE_WAKE_GATE_ENABLED) {
          expect(
            expr.includes(`ARRAY_CONTAINS_ANY(${MILVUS_FIELDS.wakeKeywords}`),
            `${report.spec.label}: token-bypass ${report.bypass ? 'dropped' : 'kept'} the wake clause`,
          ).toBe(!report.bypass)
        }
      }
      expect((byLabel(reports, 'token')).bypass, 'the replay token case dispatches the gate-dropped shape').toBe(true)
      expect((byLabel(reports, 'word')).bypass, 'the replay coined word keeps the production gate').toBe(false)
    } finally {
      await client.closeConnection().catch(() => undefined)
    }
  }, READY_WAIT_MS)

  it('replay fidelity: recall-eval at the shipped knobs vs the committed production winner (TASK-003 Part C)', async () => {
    const portFile = join(REPLAY_DB_DIR, PORT_FILE_NAME)
    expect(existsSync(portFile), `the launcher wrote ${portFile}`).toBe(true)

    // The harness runs EXACTLY the 2026-11-13 winner's knob set, every value
    // imported from src/search.ts (never restated), against the replay
    // server through the MEMLITE_JSON seam. rrf-k, top-k, and oversample ride
    // the script's own imported production defaults, so they are not passed.
    const replay = spawnRecallEvalCell({
      spawnLabel: 'recall-eval',
      portFile,
      vaultPath: REPLAY_VAULT_DIR,
      outPath: REPLAY_EVAL_OUT,
    })
    const baseline = JSON.parse(readFileSync(REPLAY_BASELINE_ARTIFACT, 'utf8')) as EvalArtifact
    expect(replay.aggregates.queries, 'the labeled query set ran whole').toBe(baseline.aggregates.queries)
    expect(replay.aggregates.relevantLabels, 'the label set is static between the two runs').toBe(22)
    expect(replay.server.rowCount, 'the replay collection answered').toBeGreaterThan(0)

    const comparison = printFidelityComparison(replay, baseline)
    console.log(
      `[coined-token-replay] Part C verdict: missed-label sets ${comparison.same ? 'IDENTICAL' : 'DIFFER'}`
      + ` (baseline total missed ${comparison.totalMissedBaseline}, replay total missed ${comparison.totalMissedBaseline === comparison.totalMissedReplay ? 'equal' : comparison.totalMissedReplay});`
      + ' corpus drift since 2026-11-13 is explained per-query in the findings doc',
    )
  }, 900_000)

  it('replay A/B: the 17 labeled queries plus synthetic probes per gate variant on the same live server (TASK-005 Part 2, eval side)', async () => {
    // One RUN_LIVE invocation, one server, one collection: four spawned
    // recall-eval runs, ONE PER GATE VARIANT, each also carrying the two
    // synthetic probe queries (--probe rows, never committed labels).
    // Variants compare ONLY against the same-session production row.
    const portFile = join(REPLAY_DB_DIR, PORT_FILE_NAME)
    expect(existsSync(portFile), `the launcher wrote ${portFile}`).toBe(true)

    const artifacts = new Map<ReplayGateVariant, EvalArtifact>()
    for (const variant of REPLAY_GATE_VARIANTS) {
      artifacts.set(variant, spawnRecallEvalCell({
        spawnLabel: `recall-eval --gate-variant ${variant}`,
        portFile,
        vaultPath: REPLAY_VAULT_DIR,
        outPath: replayEvalVariantOut(variant),
        gateVariant: variant,
        probeSpecs: [
          `token-probe::${RUN_TOKEN}::${tokenRel}`,
          `word-probe::${REPLAY_WORD}::${wordRel}`,
        ],
      }))
    }

    for (const [variant, artifact] of artifacts) {
      expect(artifact.aggregates.queries, `${variant}: the 17 labeled queries ran whole`).toBe(17)
      expect(artifact.aggregates.relevantLabels, `${variant}: the label set is static between the four runs`).toBe(22)
      expect(artifact.probes?.length ?? 0, `${variant}: both synthetic probes rode the run`).toBe(2)
      expect(artifact.config?.gateVariant, `${variant}: the artifact echoes its variant`).toBe(variant)
    }

    printGateVariantComparison(artifacts)

    // PIN (same-shape determinism): the production --gate-variant row IS
    // this invocation's Part C shape against the same untouched server, so
    // its aggregates must reproduce Part C exactly (and the variant rows
    // then differ from it by dispatch shape alone).
    const production = artifacts.get('production') as EvalArtifact
    const partC = JSON.parse(readFileSync(REPLAY_EVAL_OUT, 'utf8')) as EvalArtifact
    expect(
      production.aggregates,
      'the production --gate-variant row reproduces this session\'s Part C aggregates',
    ).toEqual(partC.aggregates)

    // token-bypass COVERAGE on the labeled set: measured by the harness
    // (its import of the shipped isTokenShapedWakeQuery since the TASK-009
    // landing) and echoed in the artifact config.
    const bypassArtifact = artifacts.get('token-bypass') as EvalArtifact
    const coverage = bypassArtifact.config?.tokenBypassCoverage
    expect(coverage, 'the token-bypass run echoed its labeled-query coverage').toBeDefined()
    console.log(
      `[coined-token-replay] TASK-005 token-bypass COVERAGE: the bypass predicate fired on `
      + `${coverage?.firing} of ${coverage?.queries} labeled queries [${(coverage?.firingQueryIds ?? []).join(', ') || 'none'}]`,
    )

    // Row-level diffs per variant against the same-session production row:
    // prefer-gated-ungated-score changes score provenance for EVERY gated
    // dispatch, so its cost is quoted per moved query, not just aggregated.
    const movedCounts = new Map<string, number>()
    for (const variant of ['prefer-gated', 'token-bypass', 'prefer-gated-ungated-score'] as const) {
      movedCounts.set(variant, printGateVariantRowDiffs(production, artifacts.get(variant) as EvalArtifact, variant))
    }
    for (const [variant, moved] of movedCounts) {
      console.log(`[coined-token-replay] TASK-005 moved queries vs production: ${variant} = ${moved}`)
    }
  }, EVAL_A_B_IT_BUDGET_MS)

  it('harvest (b) dual re-index: BASELINE vs TREATMENT wake stats, the body-token 2x2, and the 17 labeled queries on both collections (TASK-007 Part 2, Questionnaire A2)', async () => {
    // Questionnaire A2 in one invocation, ONE notes snapshot, two
    // collections: BASELINE is this venue's own service collection
    // (shipped extraction, harvest OFF, already settled); TREATMENT is a
    // byte twin of the SAME planted replay vault re-indexed through the
    // TASK-007 seam (harvestTokenKeywords ON) into its own scratch dbPath.
    // The twin dirs are torn down in afterAll; the baseline venue stays.
    expect(entryCount, 'the baseline collection settled before the twin runs').toBeGreaterThan(REPLAY_MIN_NOTES_FLOOR)
    expect(collectionRows, 'the baseline row count is the parity target').toBeGreaterThan(0)

    const twinRels = copyNotesTree(REPLAY_VAULT_DIR, REPLAY_TREAT_VAULT_DIR)
    expect(twinRels.length, 'the twin carries every baseline note (copied + 3 planted)')
      .toBe(copiedRels.length + 3)

    const treatStartedAt = Date.now()
    const launcher = new MilvusLauncher({
      config: { dataDir: REPLAY_TREAT_DB_DIR },
      hostFacts: { ...defaultHostFacts(), home: REPLAY_TREAT_HOME_DIR },
      readinessTimeoutMs: READY_WAIT_MS,
      log: (message) => { console.warn(`[coined-token-harvest] ${message}`) },
    })
    replayTreatLauncher = launcher
    const started = await launcher.start()
    expect(started.spawned, 'the harvest twin runs its own milvus-lite child').toBe(true)
    const treatClient = await readyMilvusClient(started.address)
    try {
      await ensureCollection(treatClient, { dim: VECTOR_DIM_DEFAULT })
      // THE SEAM's second and last live use; same discipline as the scratch
      // twin (no start(), reindexAll awaited as the whole drive).
      const harvestManager = new IndexerManager({
        vaults: [{ path: REPLAY_TREAT_VAULT_DIR, mode: 'shared', globalFile: GLOBAL_MEMORY_FILE_DEFAULT }],
        embedder: benchEmbedder,
        // Live SDK `MilvusClient` cast to the IndexWriter slice (the
        // service buildIndexer idiom).
        writer: treatClient as unknown as IndexWriter,
        harvestTokenKeywords: true,
        log: (message) => { console.warn(`[coined-token-harvest] ${message}`) },
      })
      await harvestManager.reindexAll()

      const address = service!.status().milvus.address
      if (address === null) {
        throw new Error(`the replay service reported no milvus address (state ${service!.status().state})`)
      }
      const baseClient = await readyMilvusClient(address)
      try {
        const treatEntries = Object.keys(readIndexState(REPLAY_TREAT_VAULT_DIR)!.files).length
        const treatRows = Number(assertOk(await treatClient.count({ collection_name: MILVUS_COLLECTION }), 'count').data ?? 0)
        console.log(
          `[coined-token-replay] TASK-007 harvest twin: lite at ${started.address}, db ${REPLAY_TREAT_DB_DIR}`
          + ` | harvest reindex +${((Date.now() - treatStartedAt) / 1000).toFixed(1)}s`
          + ` | BASELINE ${entryCount} entries ${collectionRows} rows`
          + ` vs TREATMENT ${treatEntries} entries ${treatRows} rows`
          + ` | same ${twinRels.length} notes | token ${RUN_TOKEN}`,
        )
        // PIN (corpus parity): one notes snapshot, two collections that
        // differ in the extraction flag only; counts must agree exactly.
        expect(treatEntries, 'the harvest twin indexed every note').toBe(entryCount)
        expect(treatRows, 'the harvest twin holds one row per BASELINE row').toBe(collectionRows)

        // --- wake membership of the body-only note, collection to collection
        const tokenNeedle = RUN_TOKEN.toLowerCase()
        const baseStored = await storedWakeKeywords(baseClient, bodyRel)
        const treatStored = await storedWakeKeywords(treatClient, bodyRel)
        console.log(
          `[coined-token-replay] TASK-007 wake membership for ${bodyRel}:`
          + ` BASELINE ${JSON.stringify(baseStored)}`
          + ` | TREATMENT ${JSON.stringify(treatStored)}`,
        )
        expect(
          baseStored.some((keyword) => keyword.toLowerCase() === tokenNeedle),
          'harvest OFF: the shipped extraction leaves the body-only token un-keyed',
        ).toBe(false)
        expect(
          treatStored.some((keyword) => keyword.toLowerCase() === tokenNeedle),
          'harvest ON: the token landed in the stored wake_keywords array',
        ).toBe(true)

        // --- stored wake-array stats + the TASK-006 cross-check ---------
        const baseStats = await wakeStatsOf(baseClient, 'BASELINE')
        const treatStats = await wakeStatsOf(treatClient, 'TREATMENT')
        printWakeStats(baseStats, treatStats)
        const harvestGain = setDelta(treatStats.vocabularySet, baseStats.vocabularySet)
        const harvestLoss = setDelta(baseStats.vocabularySet, treatStats.vocabularySet)
        const task006Names = ['test18590756event', 'vNc486yldckda21h']
        const riding = task006Names.filter((name) => harvestGain.includes(name))
        console.log(
          `[coined-token-replay] TASK-007 vocabulary cross-check (TASK-006's offline replay predicted +~2 distinct on natural traffic):`
          + ` harvest ON adds ${harvestGain.length} distinct keyword(s) [${harvestGain.join(', ') || 'none'}]`
          + ` | removes ${harvestLoss.length} [${harvestLoss.slice(0, 10).join(', ') || 'none'}]`
          + ` | TASK-006's named incidental tokens riding this corpus: ${riding.length} of ${task006Names.length}`
          + ` [${riding.join(', ') || 'none'}]`
          + ` | mean ${baseStats.mean.toFixed(4)} -> ${treatStats.mean.toFixed(4)}`
          + ` | max ${baseStats.max} -> ${treatStats.max}`
          + ` | at-cap ${baseStats.atCap} -> ${treatStats.atCap}`,
        )
        // PIN: the harvest only ever APPENDS (core's death-first order at
        // the 96 cap, and this corpus sits far under it), so nothing may
        // leave the vocabulary. The gain-set content is corpus drift and
        // stays a printed line, not a pin.
        expect(harvestLoss, 'the harvest removes no stored keyword').toEqual([])

        // --- four eval spawns: harvest on/off x production/token-bypass --
        const portFileBase = join(REPLAY_DB_DIR, PORT_FILE_NAME)
        const portFileTreat = join(REPLAY_TREAT_DB_DIR, PORT_FILE_NAME)
        expect(existsSync(portFileBase), `the baseline launcher wrote ${portFileBase}`).toBe(true)
        expect(existsSync(portFileTreat), `the twin launcher wrote ${portFileTreat}`).toBe(true)
        const artifacts = new Map<string, EvalArtifact>()
        for (const [cell, variant, portFile, vaultDir] of [
          ['harvest-off-production', 'production', portFileBase, REPLAY_VAULT_DIR],
          ['harvest-off-token-bypass', 'token-bypass', portFileBase, REPLAY_VAULT_DIR],
          ['harvest-on-production', 'production', portFileTreat, REPLAY_TREAT_VAULT_DIR],
          ['harvest-on-token-bypass', 'token-bypass', portFileTreat, REPLAY_TREAT_VAULT_DIR],
        ] as const) {
          artifacts.set(cell, spawnRecallEvalCell({
            spawnLabel: `recall-eval ${cell}`,
            portFile,
            vaultPath: vaultDir,
            outPath: join(REPLAY_PLAN_ROOT, `replay-eval-${REPLAY_STAMP}-${cell}.json`),
            gateVariant: variant,
            probeSpecs: [
              `token-probe::${RUN_TOKEN}::${tokenRel}`,
              `word-probe::${REPLAY_WORD}::${wordRel}`,
              `body-token-probe::${RUN_TOKEN}::${bodyRel}`,
            ],
          }))
        }
        for (const [cell, artifact] of artifacts) {
          expect(artifact.aggregates.queries, `${cell}: the 17 labeled queries ran whole`).toBe(17)
          expect(artifact.aggregates.relevantLabels, `${cell}: the label set is static between the four runs`).toBe(22)
          expect(artifact.probes?.length ?? 0, `${cell}: all three synthetic probes rode the run`).toBe(3)
          expect(artifact.server.rowCount, `${cell}: the collection answered`).toBe(collectionRows)
        }

        // --- the aggregates table: one row per cell ----------------------
        console.log('\n[coined-token-replay] TASK-007 Part 2 harvest A/B (one notes snapshot, shipped knobs,'
          + ` sparse floor -score >= ${SPARSE_SEARCH_RADIUS}, fused floor ${FUSED_SCORE_FLOOR.toFixed(6)};`
          + ' probes ride outside the labeled aggregates)')
        console.log(
          '    cell                        recall-of-labeled  forbidden  forbRate  P@k   returned  token-probe word-probe body-token-probe',
        )
        const probeCell = (artifact: EvalArtifact, id: string): string => {
          const probe = artifact.probes?.find((candidate) => candidate.id === id)
          if (probe === undefined) {
            return 'MISSING'
          }
          return probe.surfaced ? `Y@${probe.fusedPageRank ?? '?'}` : 'N'
        }
        for (const [cell, artifact] of artifacts) {
          const agg = artifact.aggregates
          console.log(
            `    ${cell.padEnd(26)}`
            + `  ${`${agg.relevantLabelHits}/${agg.relevantLabels}`.padStart(15)}`
            + `  ${String(agg.forbidden).padStart(10)}`
            + `  ${(agg.forbiddenRate ?? 0).toFixed(3).padStart(8)}`
            + `  ${(agg.precisionAtK ?? 0).toFixed(3).padStart(6)}`
            + `  ${String(agg.returned).padStart(9)}`
            + `  ${probeCell(artifact, 'token-probe').padStart(12)}`
            + `  ${probeCell(artifact, 'word-probe').padStart(10)}`
            + `  ${probeCell(artifact, 'body-token-probe').padStart(17)}`,
          )
        }

        // --- the DECISION 2x2 for the body-only token --------------------
        console.log('\n[coined-token-replay] TASK-007 2x2: the body-only token probe at production dispatch')
        console.log('    (surfaced? harvest OFF/ON rows x production/token-bypass columns, eval dispatch, shipped floors)')
        console.log('    harvest \\ dispatch        production        token-bypass')
        for (const harvest of ['harvest-off', 'harvest-on'] as const) {
          const prod = probeCell(artifacts.get(`${harvest}-production`) as EvalArtifact, 'body-token-probe')
          const bypass = probeCell(artifacts.get(`${harvest}-token-bypass`) as EvalArtifact, 'body-token-probe')
          console.log(`    ${harvest.padEnd(24)}  ${prod.padEnd(18)}  ${bypass}`)
        }

        // --- labeled A/B deltas + row-level movement ---------------------
        const movedProduction = printGateVariantRowDiffs(
          artifacts.get('harvest-off-production') as EvalArtifact,
          artifacts.get('harvest-on-production') as EvalArtifact,
          'harvest ON vs OFF at production dispatch',
        )
        const movedBypass = printGateVariantRowDiffs(
          artifacts.get('harvest-off-token-bypass') as EvalArtifact,
          artifacts.get('harvest-on-token-bypass') as EvalArtifact,
          'harvest ON vs OFF at token-bypass dispatch',
        )
        console.log(
          `[coined-token-replay] TASK-007 moved labeled queries: production pair ${movedProduction},`
          + ` token-bypass pair ${movedBypass} (of 17)`,
        )
      } finally {
        await baseClient.closeConnection().catch(() => undefined)
      }
    } finally {
      await treatClient.closeConnection().catch(() => undefined)
    }
  }, EVAL_A_B_IT_BUDGET_MS)
})

# LLM pass live verify (PLAN-honest-signals TASK-003, 2026-11-30)

Verdict: the fixed LLM pass reads `llm-errors` 0 across a full re-index pass
of the live vault for the config the host actually has (Leg 1, proven: 0
fetch attempts, 0 failures over all 363 chunks). The firing path (Leg 2)
measured 5 timeouts in 23 fired calls against the loaded local endpoint,
all cut at exactly the new 45,000 ms knob; a clean 0-failure firing pass is
deferred to the next host restart with the procedure at the end.

Ground: the vault diary recorded `indexer.llm-errors` at 52 (2026-11-15
run), 35 (2026-11-21 run), and "45 indexed, 0 pending, 0 errors, 37 llm
fallbacks" (2026-11-30 run 3, pre-fix host) while the profile row carries
`llm.enabled: true` with no `apiKeyEnv`. Cause chain, established in
TASK-001/TASK-002 (commits 7e9ba2f, 2d24b40): the old `buildIndexer` dropped
`apiKeyEnv`, so the omission fired without auth, and the old unnamed
15,000 ms timeout killed every call against an endpoint measured at 23,799 ms
p50 (TASK-002 file, quoting 2026-11-30 figures).

## Method

Scratch Node harness (`/tmp/task003-harness.mjs`, deleted after the runs;
the recipe below reproduces it). It drives the BUILT lib through the
profile symlink `~/.dsh/profiles/web/node_modules/dsh-plugin-obsidian-mem`
(readlink: `/home/derek/src/dsh-plugin-obsidian-mem`, the same bytes the
host loads after a restart), against the live vault strictly READ-ONLY:
no Milvus client, no state file, no host process, no writes.

1. Config resolution through the lib, not by hand: the raw
   `obsidian-mem-service` row copied verbatim from
   `/home/derek/.dsh/profiles/web/cordis.patch.yml` (`llm.enabled: true`,
   `baseUrl: http://127.0.0.1:18020/v1`,
   `model: Qwen3.8-Flash-Next NVIDIA-NVFP4`, no `apiKeyEnv`, no
   `timeoutMs`), merged with the card override file
   `~/.dsh/obsidian-mem-db/state/settings.json` (`"overrides": {}`, empty),
   resolved by `validateObsidianMemConfig` (service lib config.js).
   Resolved live llm row, printed by the harness:
   `{"enabled":true,"baseUrl":"http://127.0.0.1:18020/v1","model":"Qwen3.8-Flash-Next NVIDIA-NVFP4","apiKeyEnv":"","timeoutMs":45000}`.
2. Note + chunk enumeration mirroring `indexer.js` `listMarkdownFiles`
   (recursive `**/*.md`, skip dot dirs/dotfiles, skip `isReservedNonIndexed`)
   and `indexFile` (`parseNote`, skip `isArchived`, `chunkMarkdown`).
   Population: 194 markdown files seen, 33 archived (matches the diary's
   33), 161 live notes, 363 chunks.
3. Per chunk the harness repeats the indexer `buildRows` seam:
   `extractTriggers({sectionText, filePath, noteMeta})` then
   `refiner.refine(chunk_text, triggers)`, sequential, one `resetRun()` at
   the pass start (the run-boundary circuit reset).
4. `LlmRefiner` is constructed with `{config, fetch: observer, log}`; the
   observer wraps `globalThis.fetch` and counts attempts, statuses, and
   per-call ms. `llm-errors` is the refiner `failures` getter, the exact
   field the indexer progress maps to `llmErrors` (indexer.js:201).
5. `pnpm build` ran first (verify-emit: 280 tsc artifacts intact across
   6 packages); `git status --porcelain` stayed empty.

## Leg 1: inert sentinel, full pass (the live host config as resolved)

Config: the resolved row verbatim (`apiKeyEnv: ''`, `timeoutMs: 45000`).
All 363 chunks of all 161 live notes, sequential, no network expected.

| measure | value |
| --- | --- |
| chunks offered | 363 (full pass, not sampled) |
| fetch attempts | 0 |
| llm-errors (refiner failures) | 0 |
| circuit open | false |
| pass wall time | 127 ms |

The `''` sentinel short-circuits inside `refine` before any fetch
(llm-refine.js:83). Under the old lib the same row produced a fired,
unauthenticated, 15-s-killed call per chunk, which is the 37-52 fallbacks
the diary logged. Fixed: the pass is inert at 0 errors for the config as
the host has it. Done-when "llm-errors reads 0 across a full re-index" is
met for the live configuration by inertness, which is what `apiKeyEnv: ''`
means.

## Leg 2: firing path with the new 45 s timeout (sampled)

Config: same resolved row with `apiKeyEnv: 'TASK003_DUMMY_KEY'`, env var
set to a non-empty dummy. Precheck: one probe call returned HTTP 200 in
27,585 ms, so the endpoint accepts a dummy bearer (no 4xx auth rejection)
and is reachable from this machine. A single-pass serial run over all 363
chunks would exceed ~2.5 h at these latencies, so the sample is the first
chunks in walk order under a 13-minute wall cap: 30 offered, 23 executed
before the cap break (34 s mean per call).

| measure | value |
| --- | --- |
| chunks offered / fetch attempts | 30 / 23 (wall-capped) |
| HTTP 200 | 18 |
| failures (llm-errors) | 5, all `TimeoutError` |
| abort wall times | 45,003 ms (5/5, the 45,000 ms knob plus 3 ms) |
| p50 / p95 / max call ms | 34,745 / 45,003 / 45,003 |
| circuit open | false (failures interleaved, never 3 consecutive) |
| chunks refined (keywords added) | 18 of 18 successes |
| pass wall time | 784 s |

Honesty limits: 23 samples is 6.3% of the full pass and a crude p95; wall
times are fetch-response-header times, fair here because the endpoint is
non-streamed (aborted calls threw before headers). The endpoint
(`127.0.0.1:18020`) is the inference endpoint this harness's own session
runs on, so the measured p50 of 34,745 ms is loaded-endpoint latency
against the 23,799 ms unloaded historical p50; every observed call sat
27.6-45.0 s, far past the old 15 s kill (the pre-fix diary fallback counts
corroborate the 100% old-timeout mortality).

What Leg 2 proves without a host restart: the named `timeoutMs` reaches
the wire (all 5 aborts land at 45,003 ms, never at 15 s), the failure
counter increments exactly on the aborted calls (5), non-fatal interleaved
failures keep the circuit closed, and every 200 reply parses and merges
(18/18 chunks gained keywords over the heuristic base).

## Findings

- No lib defect surfaced on the measured path. The two fixed seams behave
  as shipped: the sentinel short-circuits at 0 fetches, the timeout knob
  aborts at its configured value.
- Config truth for the operator: refinement is OFF in the live profile as
  written (no `apiKeyEnv` row, resolved `''`), so post-restart the pass
  stays inert-clean; it never refines keywords until the row names an env
  var holding a key. "llm-errors 0" post-restart is then guaranteed by
  inertness, not by endpoint health.
- Endpoint capacity observation (environment, not code): at harness-load
  the endpoint exceeded the new 45 s cap on 22% of fired calls. If
  refinement is ever enabled for real, a full re-index concurrent with
  live sessions can still log llm-errors at p50 ~35 s latency; that is an
  endpoint/timeout tuning decision, out of scope here.
- Pre-existing repo state untouched: the working tree was clean at start
  and the build left it clean. No scratch left under `scripts/`.

## Deferred to the next host restart (exact remaining check)

The live host still runs the pre-7e9ba2f lib; only a restart changes what
it executes. On the next operator-performed restart:

1. With the profile row unchanged, after restart read the indexer status
   (card or `memory_audit`): `indexer.llm-errors` must read 0 and stay 0
   across a full re-index, with zero `[obsidian-mem llm]` warn lines in
   the host log.
2. Optional firing leg, only with operator sign-off: add
   `apiKeyEnv: <NAME>` to the profile row with `<NAME>` holding a real key
   (the endpoint currently accepts any bearer), restart, run a full
   re-index, and record final `indexer.llm-errors`; nonzero counts are the
   endpoint-capacity finding above, not a lib regression.
3. Compare the next diary run's "N llm fallbacks" line: expected 0 under
   the inert config.

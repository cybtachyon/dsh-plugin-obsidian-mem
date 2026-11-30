# TASK-001 llm-apikey-sentinel

Make the `apiKeyEnv: ''` sentinel mean "inert" end to end.

Defect: `buildIndexer` (packages/service/src/service.ts:2146) drops
`apiKeyEnv` when the resolved value is `''`, which turns the refiner's own
"unconfigured, skip silently" signal (packages/service/src/llm-refine.ts:120-123,
`''` env-name lookup answers undefined, so `refine` returns `base` with 0 calls
and 0 failures) into an omitted key, which the refiner reads as "no key
needed, fire anyway". Live measurement 2026-11-30: `apiKeyEnv: ''` reaches 0
calls and 0 failures; the omission is the only path that reaches `fetch`.

Change:
- service.ts:2140-2149: pass `apiKeyEnv` through unconditionally (delete the
  `=== '' ? {} :` spread).
- llm-refine.ts: keep the `''`-means-inert behavior; state it in the
  `LlmRefineConfig.apiKeyEnv` doc comment (`''` names no env var, so the pass
  stays inert; omission is the no-auth shape reserved for programmatic use).
  Prefer narrowing `apiKeyEnv?: string` to a required `string` in
  `LlmRefineConfig` if call sites tolerate it, so omission stops being a
  reachable production shape.

Definition of Done:
- Test in packages/service/tests: an `LlmRefiner` with
  `{ enabled: true, baseUrl: 'http://x/v1', model: 'm', apiKeyEnv: '' }` and an
  injected fetch counts 0 calls and 0 failures over a `refine` call.
- Test: a `buildIndexer`-shaped options build (via `indexerFactory` spy on the
  service seam, or the narrowest reachable seam) sees `apiKeyEnv: ''` present,
  not omitted.
- pnpm build + touched package tests green; emit staged with src.

Dependencies: none.

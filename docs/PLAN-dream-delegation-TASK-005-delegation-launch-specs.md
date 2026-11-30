# TASK-005: Delegation launch specs

Extend `packages/service/tests/dream.spec.ts` (reuse the existing `deps()`
and `fakeGateway()` harnesses; capture-once idiom for stateful throws per
the file's established pattern) with a `describe` block pinning the
delegation preset launch, driven through `startRun().done`:

- Gateway absent from `deps` (the default): the run succeeds, `create` is
  called once, and invoking the captured `setup` with a fake agent context
  registers the isolation section and performs no mount.
- Gateway answering undefined (service unmounted): same preset-free launch;
  `register` never called. Adjudicated (TASK-003 finding 1): both
  absent-seam paths are SILENT, no log line (a per-run log on hosts without
  the registry would be noise); pin the silence with a zero-log assertion.
- Gateway present: `register` receives the exact `dreamAgentPresetDefinition()`
  value, pinned key-by-key (id, the plugin rows with their package-name
  strings and `config: { provider: 'spawn', toolName: 'subagent' }`; no
  `modelSelectionSettings` anywhere), called exactly once across two runs.
- Preset ready: the captured `setup` (async) calls `mount` with exactly
  `(agentCtx, DREAM_AGENT_PRESET_ID)`, after the isolation section is
  registered (assert order), and awaits it.
- `register` rejects: the run still launches (ok true), logs one line naming
  the reason, `mount` is never attempted, and a second run does not retry
  `register` (memoized `unavailable`).
- `mount` rejects inside setup: the run still launches (ok true), the reason
  is logged, and the failure never reaches `DreamRunSummary.error`.
- Isolation regression: the three existing isolation specs stay green
  untouched.

## Definition of Done

- New specs pass; `pnpm test packages/service` green; the tests-tier
  typecheck recipe (`tsconfig.testscheck.json` throwaway per AGENTS.md) clean.
- `pnpm build` exits 0, tree clean; `pnpm lint` exits 0; NodeNext grep
  prints nothing.
- Commit (`test(service): ... (PLAN-dream-delegation TASK-005)`), check the
  box.

Depends on: TASK-004.

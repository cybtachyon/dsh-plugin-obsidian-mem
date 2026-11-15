# TASK-001: scratch-repro scaffold

Create `packages/service/tests/integration/coined-token-recall.live.test.ts`
following the `async-write-bench.live.test.ts` harness pattern verbatim
where it fits:

- `describeLive` guard (`RUN_LIVE=1` collection via vitest.config.ts; the
  file stays invisible to `pnpm test`).
- Scratch tmp VAULT (`mkdtempSync`, registered as the one `shared` vault
  in the service config) — NOT the machinae-game testbed; nothing touches
  `/home/derek/src/machinae-game` or the developer's live `~/.dsh`.
  Scratch tmp homeDir and dbPath (model cache deliberately the real warm
  `modelCacheDir(osHomedir())`, per the bench's G13 discipline).
- One note written through the real `memory_write` executor
  (`executeWrite` from `packages/tools/lib/write.js`) carrying a
  machine-coined token in title, body, and (by title slug) filename.
  Token shape: lowercase letter-led alphanumeric, ≥26 chars, built from a
  run stamp (e.g. `cbtok` + `Date.now().toString(36)` + padding), so no
  rerun can pre-seed the index. NO coined word in this note: the token
  alone is the probe.
- Settle pass: wait on the sidecar state file
  `<vault>/.obsidian-mem/metadata/obsidian-mem-state.json` showing an
  entry for the note path (settled fact: a state entry means indexing
  finished; that is the settle condition, not searchability), generous
  minutes-wide budget like the bench's SETTLE_BUDGET_MS.

Definition of Done: `RUN_LIVE=1 pnpm test` runs this file green through
the settle assertion; plain `pnpm test` collects nothing from it; build
and lint green; committed (`test(service):` scope).

Depends on: none.

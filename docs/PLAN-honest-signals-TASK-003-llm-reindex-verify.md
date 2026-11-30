# TASK-003 llm-reindex-verify

Measure the fixed LLM pass for real: `indexer.llm-errors` reads 0 across a
full re-index.

Ground: the vault diary (DREAMS.md run 3, item 2) reports 37-44
heuristic-keyword fallbacks per ~43-45 notes indexed, "essentially every
write this run was vectorized by the fallback path". After TASK-001+TASK-002
the pass must run clean.

Procedure (no host restart from inside this session):
- Run `pnpm build` first, then exercise the built
  `packages/service/lib` through a scripted Node harness (resolve the exports
  through the profile symlink `~/.dsh/profiles/web/node_modules/dsh-plugin-obsidian-mem`
  with `createRequire`, per the vault's lib-is-tracked note) or an in-process
  `IndexerManager` over a copy fixture of the vault plus the live llm config
  row (`llm: { enabled: true, baseUrl, model }` from the profile
  `cordis.patch.yml`; read the endpoint base URL from the running host's card
  route or the patch file, never from memory).
- Count the refiner `failures` (llm-refine.ts:93) and the indexer's
  llm-errors/fallback counter across a full re-index of the fixture or the
  real vault state; record the numbers in the commit body.
- If the real endpoint cannot be reached from this environment, record exactly
  what was measured and what stays deferred to the next host restart, as a
  `docs/research/` note named `llm-pass-live-verify-2026-11-30.md`.

Definition of Done: a written measurement showing llm-errors 0 across a full
re-index, or the named deferred-verification note with the exact remaining
check. No code change expected; if a defect surfaces, file it in the findings
note and report it for a follow-up task, do not fix mid-task.

Dependencies: TASK-001, TASK-002.

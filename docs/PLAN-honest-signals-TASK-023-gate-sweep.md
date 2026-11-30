# TASK-023 gate-sweep

Run the whole-plan gate sweep and record the acceptance map against the nine
Done-when clauses in the report.

Gates (from the repo root, at HEAD of the plan's commit range):
- `pnpm build` twice; `git status --porcelain` empty after each (zero lib
  drift); confirm `dsh/client.js` present and, if TASK-015 chose payload
  defaults, that the budgets digits are absent from it.
- `pnpm test` (all green, note the skipped count).
- `pnpm test:coverage` clearing the vitest.config.ts floors.
- `pnpm lint` run isolated (after coverage finishes).
- The AGENTS.md NodeNext grep prints nothing.
- `prek run --files` over every path in the plan's commit range.
- Tests-tier typecheck recipe per package; report any pre-existing errors as
  findings, not gate failures.

Acceptance map (tie each report Done-when to the commits + tests that prove
it):
1. LLM `apiKeyEnv: ''` inert end to end; timeout a named knob or >= measured
   p50; `indexer.llm-errors` 0 across a full re-index (TASK-003 measurement);
   llm-errors remedy line no longer points at `apiKeyEnv` for the ignored
   value.
2. Churn subject-credit: fixture yields pre-fix numbers for named writes only
   and 0 for bumped-only notes; window raised from 8.
3. Both churn knobs honest: threshold enforces or copy stops claiming; sub-1
   window rejected.
4. Write-time scope + link-form warnings ride the existing advisory channel;
   no new rejects; service.write() carries warnings.
5. Budget defaults single-sourced; config.spec digit pins demoted to
   derivation; the config-default note section split (TASK-016).
6. Vault retag (GLOBAL.md + ts note), zh note answered, 7 diary marks worked,
   2 archived alias targets.
7. Dream reach decision recorded (no git-fact feature by default).
8. Read-bump dirt settled: quiet vault audit reports `clean: true`; `commitAll`
   clean-tree early return reachable.
9. AGENTS.md drift corrected (both sentences).

Definition of Done: a single docs commit recording every gate result and the
acceptance map, matching the house style of prior PLAN closeouts. Every box in
`PLAN-honest-signals.md` checked.

Dependencies: all prior tasks.

# TASK-012 — Whole-repo verification

Run the full AGENTS.md gate set and record verbatim outputs: `pnpm build`
(verify-emit clean, tree clean after), `pnpm test`, `pnpm test:coverage`
(clears the vitest.config.ts floors), `pnpm lint`, the AGENTS.md
import-specifier verification grep (prints nothing), and
`prek run --files` over every path this plan touched. Sweep for stragglers:
`grep -rn " implements " packages/*/src` rows match the findings-doc verdicts
(exactly the six plan-landed clauses: ObsidianMemService x
MemoryService/MemoryEventsService/RouteService, SessionRegistry x
SessionRegistryView, IndexerManager x IndexerLike, MilvusLauncher x
MilvusLauncherLike);
every remaining `as unknown as` in packages/*/src is an A2 boundary cast with
its comment and findings-doc row; no compat-alias re-exports of moved
interface names; every moved interface name greps to exactly one declaration.

Baselines (post-TASK-003, commit bddd2ba): suite is 1132 passed | 2 skipped of
1134 (one obsolete version-skew test deleted in TASK-003); compare against
this, not the TASK-001 1133/1135. If the throwaway tsconfig.testscheck recipe
is rerun, scope it to the non-client tests tiers: the client tier cannot
type-check under it (pre-existing, reproduces on the clean baseline: jsx
factory mismatch TS6133 and dual src/lib identity TS2717 for the augmented
Context).

DoD: every gate green with recorded exit codes, or failures fixed; a Results
block appended to PLAN-explicit-interfaces.md.

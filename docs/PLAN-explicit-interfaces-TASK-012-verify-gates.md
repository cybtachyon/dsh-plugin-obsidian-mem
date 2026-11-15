# TASK-012 — Whole-repo verification

Run the full AGENTS.md gate set and record verbatim outputs: `pnpm build`
(verify-emit clean, tree clean after), `pnpm test`, `pnpm test:coverage`
(clears the vitest.config.ts floors), `pnpm lint`, the AGENTS.md
import-specifier verification grep (prints nothing), and
`prek run --files` over every path this plan touched. Sweep for stragglers:
`grep -rn " implements " packages/*/src` rows match the findings-doc verdicts;
every remaining `as unknown as` in packages/*/src is an A2 boundary cast with
its comment and findings-doc row; no compat-alias re-exports of moved
interface names; every moved interface name greps to exactly one declaration.

DoD: every gate green with recorded exit codes, or failures fixed; a Results
block appended to PLAN-explicit-interfaces.md.

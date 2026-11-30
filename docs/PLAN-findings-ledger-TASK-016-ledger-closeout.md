# TASK-016 ledger-closeout

Closeout: update `docs/research/honest-signals-acceptance-2026-11-30.md`
in place with a one-line disposition per F entry (resolved / deferred /
refused) and its commit, after the full gate sweep.

## Plan

1. Run the full gates at HEAD: `pnpm build` twice with `git
   status --porcelain` empty after each; `pnpm test`;
   `pnpm test:coverage` (floors 85/78/85/85 in vitest.config.ts);
   `pnpm lint` run after coverage completes (never concurrent with it,
   the known eslint-glob crash); the AGENTS.md NodeNext grep over
   `packages/*/src` (must print nothing); `prek run --files` over every
   path touched since the blueprint commit.
2. Append a "## Findings ledger dispositions (2026-11-30 sweep)" section
   to the ledger file: one line per F1-F15 with its disposition and
   commit(s). F12 and F13 carry the questionnaire-recorded dispositions
   (deferred/refused) with their reasons; F8 cites its vault-side
   evidence; refusals state the rule they document.
3. Commit the ledger edit alone (`docs(research): ...`), prek over the
   file.

## Definition of Done

- Every F1-F15 entry has exactly one disposition line with a commit hash
  (or "refused, no commit" with its reason).
- All gates green and their measurements recorded in the same section.
- This is the last commit of the plan.

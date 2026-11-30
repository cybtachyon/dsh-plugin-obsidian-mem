# TASK-021 agents-md-drift

Correct the two AGENTS.md sentences that drifted from what the code does.
Docs only.

In the repo `AGENTS.md`, VaultGitManager section:
1. "schedules one whole-tree commit per successful `applyWrite` (the
   `memory_write` tool and card-write path)". There is no card-write commit:
   card settings persist to `settings.json` under the fixed core `stateDir`,
   never inside a vault, so they never reach the vault git lane. Drop the
   "and card-write path" claim and state the truth (card writes are not a
   vault git event).
2. "A batch whose writes outrun that serial lane shares its commit, so
   per-write history is observable only for writes landing while the lane is
   idle." This understates reality: under `add -A` EVERY commit shares any
   unrelated working-tree dirt that happens to be present, not just batched
   writes. Rewrite to say every whole-tree commit sweeps unrelated dirt, and
   cross-reference the read-bump-dirt fix (TASK-020) that now settles read
   bumps on their own so the dirt source is closed.
3. If TASK-020 added the read-bump commit, add one sentence naming it (the
   read-stat bump commits on the same lane, excluded from churn by subject).

Keep the surrounding prose style (no em dashes, declarative). Do not touch
other sections.

Definition of Done:
- Both sentences reflect the code; a reader cannot form the two wrong mental
  models from AGENTS.md.
- No other AGENTS.md content changed; the AGENTS.md NodeNext grep still prints
  nothing.
- Docs-only commit (no lib).

Dependencies: TASK-020 (the wording references the settled read-bump lane).

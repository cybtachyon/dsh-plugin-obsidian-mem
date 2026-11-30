# TASK-006 churn-window-raise

Raise `DEFAULT_CHURN_WINDOW_COMMITS` from 8 to **40** (DECIDED, Q1; the diary
run-3 item 1 figure).

Only start this after TASK-005 is merged: widening the window while attribution
still counts `commit.paths` would multiply the false churn the diary reports
(today max 38%, which was the dream's own double write).

Change:
- packages/core/src/churn.ts:22 `DEFAULT_CHURN_WINDOW_COMMITS = 8` -> Q1 value.
- The constant seeds the config default (config.ts:301), so the resolved
  default moves with it; no per-caller hardcode changes.
- Update the churn.ts doc comment example ("3 of the last 8 commits") and the
  dream prompt copy / card tooltip that spell the figure if they echo the
  number.
- Add a config.spec pin that the resolved `git.churnWindowCommits` default
  equals the raised constant.

Definition of Done:
- Default constant raised; doc/example text consistent with it.
- config.spec and churn.spec green; no other file hardcodes 8 as the window.
- pnpm build + tests green; emit staged.

Dependencies: TASK-005.

# TASK-008 churn-window-validation

Guarantee `git.churnWindowCommits` can never resolve to 0 (the "silent disable"
half of the two-lying-knobs report). This is the focused validation task;
TASK-007 already folds the same rule in, so this task exists to keep the
validation change independently reviewable if the reviewer splits it out.

Change:
- packages/service/src/config.ts `validateGit` (635-643): accept only an
  integer `>= 1` (reject non-integer and sub-1 with an issue at
  `['git', 'churnWindowCommits']`, keeping the resolved default). Match the
  existing "integer" style used by `churnThresholdPercent` just above (623-631).

Definition of Done:
- config.spec pins: `0.5` -> issue + default kept; `1` -> accepted; `0` ->
  issue; `-3` -> issue.
- No behavior change for valid integers (the 8.7-is-8 truncation note becomes
  "8.7 is invalid" if the integer rule drops truncation, or keeps truncation
  for `>= 1` non-integers per the reviewer's choice; record the choice in the
  commit body).
- pnpm build + config tests green; emit staged.

Dependencies: TASK-007.

# TASK-007 churn-threshold-truth

Make `git.churnThresholdPercent` either enforce or stop claiming enforcement.

Defect: the only consumer of `git.churnThresholdPercent` is prompt string
interpolation (dream.ts:1332 `{{CHURN_THRESHOLD_PERCENT}}`). `churnStressors`
(packages/core/src/churn.ts:97-107), the function that actually thresholds, is
production dead code. The card tooltip
(packages/client/src/sections/configuration.tsx:212-217) claims "a note edited
in over this share of the last churn window commits is a dream Step 4
stressor", which the code does not enforce.

DECIDED (Q4): the copy-fix branch. Keep the percent as dream-prompt advisory
guidance only, delete the dead `churnStressors`, and rewrite the tooltip and
core doc so nothing claims an enforced gate. The enforce alternative is
recorded below as the rejected option.
- Enforce: wire the threshold so the audit/dream surface actually flags stressor
  notes by it (make `churnStressors` live, or replace it), and keep the tooltip.
- Fix copy: delete the dead `churnStressors` (or clearly mark it used by the
  dream prompt path only), keep the value as prompt guidance only, and rewrite
  the tooltip + the core doc so it says the figure is advisory dream-prompt
  guidance, not an enforced gate.

Also fix the second lying knob here (same config group, same reviewer):
`git.churnWindowCommits: 0.5` passes validation (config.ts:635-643,
`positiveNumber` accepts 0.5) then `Math.trunc` -> 0, silently disabling all
churn with no reported issue. Add a whole-number/`>= 1` rule to `validateGit`
so a sub-1 value reports an issue at `['git', 'churnWindowCommits']` and keeps
the default. (If the report wants this split, it is the `churn-window-validation`
concern; it lives in the same function so it lands here.)

Definition of Done:
- Q4 choice implemented; tooltip/copy and code agree.
- A `git.churnWindowCommits: 0.5` config reports an issue and does not resolve
  to 0 (config.spec pin).
- `churnThresholdFraction` and any consumer stay consistent.
- pnpm build + tests green; emit staged; client rebuild if copy changed.

Dependencies: none (independent of the churn-credit chain, but sequence after
TASK-006 to keep the config/churn group in one review).

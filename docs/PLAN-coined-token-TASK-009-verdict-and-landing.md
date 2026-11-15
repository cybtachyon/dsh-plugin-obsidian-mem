# TASK-009: verdict and landing decision execution

Write the Decision section of
`docs/research/coined-token-recall-findings.md`: per candidate
(a1 prefer-gated, a2 token-bypass, b token-extraction) — measured effect
on token recall at CURRENT floors, collateral cost (forbidden rows, wake
vocabulary bloat), and ship/hold verdict; plus the recommended landing
order if more than one survives (they compose: (b) feeds the wake list
the gate intersects; (a) changes what the gate does with it).

Then execute the Q1 scope answer:
- If "land the winner": implement it in production (search.ts gate
  handling and/or triggers.ts harvest), move the token-shape predicate to
  its single home, unit tests at every seam, constants with dated
  evidence notes citing this findings doc, spec-doc cross-references,
  scripts/eval import parity per the TASK-008 export rule. Record in the
  Decision section that shipping a gate-SHAPE change still requires the
  production dispatch-parity re-sweep before merge of any knob
  follow-up, and that this plan changed no knob.
- If "findings-only": mark each prototype clearly (keep or revert in the
  commit message), record the follow-up plan outline.

Definition of Done: Decision section committed; landing (or hold)
reflected in commits; PLAN Results updated.

Depends on: TASK-008.

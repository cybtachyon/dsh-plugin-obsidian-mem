# TASK-004: prototype the gate-softening variants

In the live bench (per Q3's answer; default expectation: a duplicated
dispatch inside the test harness importing the exported constants,
`buildFilterExpr`, `sparseWakeGateExpr`, `sparseQueryTokens`,
`fuseRrf`-equivalent fusion — production `search.ts` STAYS UNTOUCHED
until the verdict):

- A local dispatch parameter `mode ∈ { production, prefer-gated,
  token-bypass }`:
  - production: today's shape (single gated sparse search).
  - prefer-gated: two sparse searches (gated and ungated, same expr
    otherwise); rows from the gated set take ranks 1..m in their gated
    order, ungated-only rows follow at ranks m+1..; feed that merged list
    into the same client-side floor + RRF fusion.
  - token-bypass: when EVERY stripped query token is token-shaped
    (letter-led, length ≥ 16, contains at least one digit — a local
    predicate in the bench until the verdict decides its home), drop the
    gate clause (single ungated sparse search).
- Run token query, word query, and plain-word queries through all three
  modes; print per-mode lists.

Definition of Done: modes run in one bench invocation; output captured;
committed (`test(service):`).

Depends on: TASK-003.

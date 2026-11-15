# TASK-011 — Refactor: review the Phase 3 implements wave (tasks 007-009)

Scope re-pin (parent, 2026-11-15): the Phase 3 commits 0cc4b04, 250a8fd,
328c6db are docs-only (the sweep reduced to verification per the TASK-001
inventory), so a per-commit diff review has no code subjects. Review the
CUMULATIVE code state the Phase 2-3 work left: the whole packages/*/src
movement across 796ecef..HEAD (all six Phase 2 code commits), with fresh eyes
against the same eight classes. Do not rubber-stamp TASK-010's section 7;
its subject was the five placement diffs in isolation, this one is the
composed end state: every interface declared exactly once at its adjudicated
home, boundary files coherent, no residual import churn, service.ts still
coherent after gaining three view blocks, and the six implements clauses
reading as intended. TASK-010's section 7 waiver record is prior art to
extend, not to repeat.

Review the files touched by the previous 3 commits (re-pinned as above) and identify the following code risks:
 - **Multiple Sources of Truth**: Same calculations done in multiple places.
 - **Duplicate Code**: Nearly-identical code in multiple methods.
 - **Bloaters**: Too many things done in a single method or class.
 - **Data Clumps**: Single variables that travel in a group for multiple methods.
 - **Shotgun Edits**: Commits with singular changes that touch multiple files.
 - **Feature Envy**: Method where over 50% of the code manipulates a different class.
 - **Magic Numbers**: Literals without context in method bodies.
 - **Overengineering**: Methods with single lines of code or slim classes.
Then address and resolve each risk.

Record each adjudication in the findings doc.

DoD: adjudications recorded; any resolved risk committed (src + lib); gates
green.

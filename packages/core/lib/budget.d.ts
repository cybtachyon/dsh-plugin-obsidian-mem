/**
 * Budget gate and remedy fragments shared by every surface that reports a
 * spent memory budget (TASK-008 refactor review, PLAN-budget-reminder
 * Q-WORDING-SCOPE). The predicate is the ONE "strictly over" comparison,
 * read by both halves of the PLAN-budget-split. Budget A
 * (`budgets.recallSpendTokens`) is the spend cap over all four injection
 * paths (turn-start, Read-tool intercept, Think-stream intercept, pinned
 * GLOBAL.md) on the summed live counters; it is enforced: over the cap a
 * path stops pasting, trimming to what still fits. Budget B
 * (`budgets.globalMemoryTokens`) is the turn-start channel over one
 * development cycle; it is report-only: firing it never removes memory
 * from a session, it only raises the compaction recommendation. The
 * fragments carry the lighter half of the two-part remedy (manual
 * compaction of the global notes, gated on the user's approval) and attach
 * to Budget B surfaces only: the audit's `budget.over` line, the dream
 * plan text, and the two tool renderers. Each surface keeps its own opener
 * and its own naming of the heavier alternative (`memory_dream` versus
 * executing the presented plan), which is deliberate per-surface phrasing.
 * @module dsh-plugin-obsidian-mem/core/budget
 */
/**
 * IsOverGlobalBudget answers whether summed usage has run strictly past a
 * configured budget: usage exactly at the cap is not over (the flip
 * happens at cap + 1). Both budgets read this one comparison, enforced
 * Budget A on the injection paths and report-only Budget B on the report
 * surfaces; the name predates the split and the body covers both.
 */
export declare function isOverGlobalBudget(usedTokens: number, budgetTokens: number): boolean;
/**
 * MANUAL_COMPACTION_RECIPE is the four-step manual pass every over-budget
 * surface prescribes: survey, review, merge or correct, retire. Composed
 * verbatim into the audit remediation, the dream plan text, and both tool
 * renderers. Do not reword: the specs snapshot the rendered lines.
 */
export declare const MANUAL_COMPACTION_RECIPE = "survey with memory_search, review with memory_read, merge or correct with memory_write, retire the weakest with archive: true";
/**
 * MANUAL_COMPACTION_APPROVAL gates the manual pass on the user's go-ahead:
 * the agent proposes the compaction and waits. Do not reword: the specs
 * snapshot the rendered lines.
 */
export declare const MANUAL_COMPACTION_APPROVAL = "ask the user to approve this manual compaction and do not start until the user approves";
/**
 * DREAM_RUN_SUGGESTION is the heavier alternative both dream surfaces (the
 * dream plan text and the memory_dream render) append after the manual
 * recipe: executing the presented plan is the whole-store optimization. Do
 * not reword: the specs snapshot the rendered lines.
 */
export declare const DREAM_RUN_SUGGESTION = "Also suggest to the user that executing this plan via operation run is the much heavier, more complete optimization of the whole memory store.";
//# sourceMappingURL=budget.d.ts.map

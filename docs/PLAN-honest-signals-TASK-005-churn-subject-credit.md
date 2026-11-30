# TASK-005 churn-subject-credit

Fix churn attribution: credit only the path named in the commit subject.

Defect: `churnByPath` (packages/core/src/churn.ts:79-83) counts every path in
`commit.paths`, so a `memory_write` whole-tree commit that also sweeps
unrelated read-bump dirt credits churn to notes that were only read, not
edited. Today's sweep dirt is exactly this: read bumps ride into the next
write commit and read as re-authoring.

Chosen design (fixed by the report, not open): subject-based path credit.
`MemoryGitCommit.message` is already parsed (memory-git.ts parseLog) and
already carries `memory_write <relPath>` (service.ts:1048
`datedCommitMessage(\`memory_write ${relPath}\`)`), so no new git call, no argv
change, no over-fetch is needed.

Change:
- In churn.ts, add one helper that returns the credit path for a commit by
  parsing its `message` for the `memory_write <relPath>` prefix, returning
  `[relPath]` on a match and `[]` otherwise (dream commits, the initial
  commit, any non-write subject).
- `churnByPath` counts one increment for the credited path only, never over
  `commit.paths`. The denominator stays the window length (see TASK-006).
- Preserve first-appearance ordering over the credited scan.
- Update the churn.ts doc comments: the formula credits the subject-named
  path, not the full touched set.

Carve-out (DECIDED, Q2): the denominator counts ALL commits in the window;
path credit goes only to commits whose subject names a `memory_write` path.
`dream` and the initial-commit subjects therefore keep window slots but never
inflate a note's churn. No log-time exclusion, no argv change, no over-fetch.

Definition of Done:
- A vault fixture reproducing today's sweep dirt (a `memory_write noteA.md`
  commit that also touched noteB/noteC as read bumps, plus later commits
  bumping only noteB) yields: noteA keeps the pre-fix churn number for named
  writes; noteB and noteC (bumped-only) answer 0.
- churn.ts unit tests updated; existing churn consumers (audit rows, dream
  Step 4) still compile.
- pnpm build + core/service tests green; emit staged.

Dependencies: none. Blocks TASK-006.

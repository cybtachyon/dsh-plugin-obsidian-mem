# TASK-020 read-bump-dirt

Fix the semantic lie: `memory_read` leaves permanent working-tree dirt that is
never committed, so the audit's per-vault git rollup reports `clean: false`
forever in a quiet vault and `commitAll`'s clean-tree early return
(memory-git.ts:313) almost never fires.

Ground (report Semantic Fixes 1): `read()` bumps frontmatter read stats
(service.ts:891-919, `read_count + 1`, `last_read_at = today`) and writes them
into the note, but there is no commit follow-up. The dirt sits in the working
tree until some later `memory_write` sweeps it into an unrelated commit.

DECIDED (Q6): option A, the labeled `read_stats` commit on the serial lane.
Option B is recorded below only as the rejected alternative.
- Option A (read-bump commit): after a read-stat bump on a shared vault,
  schedule a commit through `VaultGitManager` with a subject that does NOT
  name a `memory_write` path (so TASK-005's subject-based churn ignores it),
  e.g. `read_stats <relPath>`. The working tree settles clean; churn stays
  honest because the subject names no write path. No `--max-count` over-fetch
  is needed under subject-based attribution (the read commit contributes to
  the window denominator only, which is acceptable).
- Option B (exempt read dirt): keep no bump-in-write coupling and change the
  audit's clean reading to exclude read-bump-only changes. More invasive to
  the git rollup; not recommended.

Prefer A. Whichever is chosen, update:
- The `memory_read` tool description/behavior (tools/read.ts) is unchanged in
  contract (reads still bump stats on shared vaults); only the commit
  follow-up is new.
- vault-git.ts / service.ts: the read-bump path enqueues the bump commit on
  the same serial lane as applyWrite; warn-don't-dies on failure like every
  other git follow-up.

Definition of Done:
- A vault fixture: one read with no write, then the git lane settles -> the
  audit's git rollup reports `clean: true` (or `clean` true after the bump
  commit lands).
- The bump commit subject does not collide with the `memory_write` credit
  pattern (TASK-005 fixture still answers 0 for bump-only notes).
- A truly clean vault (no reads, no writes) still hits the `commitAll`
  clean-tree early return (return null).
- pnpm build + service/core tests green; emit staged.

Dependencies: TASK-005 (subject-based credit must be in place so the bump
commit is not attributed as churn).

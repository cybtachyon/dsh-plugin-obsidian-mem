# TASK-014 f14-dream-forgetting-ops

Finding F14 (new): the forgetting arm (dream Step 4) has never fired.
Archiving a stale note needs POSITIVE voiding evidence (a branch the
note awaits is merged; a version the note pins has been bumped), and the
only current way to get that evidence is raw shell, which the dream
agent's ground rules forbid. So the agent always abstains.

## Decision

User directive: add the necessary operations to `memory_dream` so the
forgetting process (and any other needed read facts) works without bash
access during dreaming. Operation set pending questionnaire Q6; the
recommended set is two read-only operations riding the existing core
`MemoryGit` argv-only boundary, extended for the facts:

- `git_history` {repo, path?, count?}: recent commit subjects of a repo,
  optionally narrowed to one path (the note's subject repo). Answers
  "did a version/pin change?" (bump commits, tag commits).
- `git_branches` {repo, branch?}: branch names with a per-branch
  merged-into-`main` boolean (argv `branch --format`, `branch --merged`,
  and `merge-base --is-ancestor` per named candidate). Answers "did the
  awaited branch land?".

## Plan

1. `packages/core/src/memory-git.ts`: extend the argv-only boundary:
   `branchFacts()` (names + merged-into-main via `git branch --merged`
   on the main ref), `logTouching(relPath, count)` (subjects for a
   path), reusing `log()`'s control-char delimiter parsing and
   `core.quotepath=false` conventions.
2. `packages/service/src/vault-git.ts` or the orchestrator: a facts
   reader that accepts a repo path parameter; validation is
   absolute-path + `isRepo()` (never adopt/init here); read operations
   only, never through the write lane; failures answer a settled value.
3. `packages/service/src/dream.ts`: new `DreamRequest` operations and
   `DreamEngineResult` arms; `service.dream()` switch arms; tool
   `packages/tools/src/dream.ts`: enum entries, parameter copy, output
   union arms, render copy (load the `agent-experience` skill first).
4. `DEFAULT_DREAM_PROMPT` Step 4 rewrite: forgetting now has a procedure.
   For each stale/near-duplicate candidate, name what evidence would
   void it (an awaited branch, a pin, a version); query
   `memory_dream git_branches / git_history` at the repo the note names;
   archive ONLY on positive voiding evidence; never archive on absence
   of evidence (record the abstention in the diary instead). Keep Step
   4's churn-copy advisory shape intact.
5. Update the live `~/.dsh/obsidian-mem-db/dream-prompt.md` to carry the
   same Step 4 (out-of-repo state edit; record in the commit body).
6. Pins: core `memory-git.spec.ts` (branchFacts/logTouching argv and
   parse), service dream spec (operation dispatch, settled failure
   values, no write-lane ride), tools dream spec (kinds, copy).

## Definition of Done

- A dream agent can answer "is branch X merged?" and "did a bump touch
  path Y?" through `memory_dream` alone (pinned end-to-end at the tool
  face).
- Step 4 copy states the archive-on-positive-evidence rule and the
  abstain-on-silence rule.
- Gates: build, `pnpm test`, `pnpm lint`, prek. One commit
  (`feat(core,service,tools): ...`).

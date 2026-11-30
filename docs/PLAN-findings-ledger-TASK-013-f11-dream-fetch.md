# TASK-013 f11-dream-fetch

Finding F11: dream Step 0 tells the dream agent to "Run `git fetch`"
while the prompt's ground rules say never raw shell. The plugin owns the
git boundary; the agent must not be sent to a tool it forbids.

## Decision

User directive (already fixed): do NOT delete the fetch instruction's
purpose. Make the plugin run the `git fetch` itself at dream launch, on
both entry paths, through the existing core `MemoryGit` boundary and the
per-vault serial lane, argv-only, behind the live `git.enabled` gate,
warn-don't-die, never blocking the launch. Then rewrite the dream Step 0
prompt so the dream agent is told the fetch is already done and never
needs raw shell. Pin both entry paths.

## Plan

1. `packages/service/src/vault-git.ts`: add `fetchAllShared()` (name to
   taste against the file's vocabulary): for every shared vault, on the
   vault's lane, behind the live `gitEnabled()` gate, `ensureAdopted`,
   `hasRemote()` then `MemoryGit.fetch()` (already argv-only in core).
   Never rejects: each vault's failure logs and rides on; returns the
   per-vault outcomes (vault + fetched boolean) so the launch text can be
   honest.
2. `packages/service/src/dream.ts`: add a `syncMemory` dep to
   `DreamOrchestratorDeps`; `drive()` awaits it before composing the
   launch text and launching (awaited so Step 0 can truthfully say the
   fetch ran; the seam itself never rejects, so it can never block the
   launch). The existing `rootsLine` folds into the new honest Step 0
   copy.
3. `packages/service/src/service.ts` `dreamEngine()`: wire `syncMemory`
   to the `VaultGitManager` seam (same wiring style as `commitMemory`).
   Both entry paths (ui `runDream` route, `memory_dream` run operation)
   reach `service.dream({operation:'run'})` and share the chokepoint.
4. `DEFAULT_DREAM_PROMPT` Step 0 rewrite: the plugin fetched each adopted
   memory git root (list named) before this launch; the agent never runs
   git, shell, or file tools for Pre-Sync; if a merge is needed that is
   the plugin's and the user's job, so the agent proceeds to Step 1 and
   notes any doubt in the diary.
5. Update the live editable prompt at
   `~/.dsh/obsidian-mem-db/dream-prompt.md`: replace its stale Step 0
   (and its stale DREAMS.md `read`/`edit` diary bullet, which predates
   PLAN-dream-log-ops) so the live run carries the same copy as shipped
   (out-of-repo state edit; record it in the commit body).
6. Pins:
   - `packages/service/tests/vault-git.spec.ts`: fetchAllShared policy
     (gate off no-op, shared-only, one argv `fetch` per adopted vault
     with a remote, remote-less vault skipped, a throwing fetch answers a
     settled outcome, one lane per vault).
   - `packages/service/tests/dream.spec.ts`: `drive()` calls `syncMemory`
     exactly once before `agents.create`; a seam that logs a failure still
     launches.
   - `packages/service/tests/service.spec.ts`: the wired seam reaches the
     manager (both `run` shapes reach it: tool-style and ui-style
     requests arrive as `{operation:'run', model?}`).
   - `packages/ui/tests/routes.spec.ts` + `packages/tools/tests/dream.spec.ts`:
     existing run-path pins updated to show both entry paths traverse the
     `service.dream` run arm (they do; the fetch pin rides the seam).

## Definition of Done

- No shipped prompt text instructs the dream agent to run `git fetch` or
  any raw shell; the plugin fetches at launch on both entry paths
  (pinned); a fetch failure never blocks or fails the run (pinned).
- The live `dream-prompt.md` matches the shipped Step 0 shape.
- Gates: build, `pnpm test`, `pnpm lint`, prek. One commit
  (`feat(service): ...`).

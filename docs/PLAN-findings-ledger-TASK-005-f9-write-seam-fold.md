# TASK-005 f9-write-seam-fold

Finding F9: `service.write()` (service.ts ~1078) has no shipped non-test
caller; it is public seam surface. Its body is a `validateMeta` throw plus
`applyWrite`. AGENTS.md's VaultGitManager paragraph still calls "the
service's own write() wrapper" an applyWrite caller, while the
`memory_write` tool calls `applyWrite` directly.

## Decision

Pending questionnaire Q5. Recommended: fold. `validateMeta` errors become
a throw inside `applyWrite` (the one note-write primitive keeps the
never-write-an-invalid-note guarantee), `write()` is deleted, tests and
AGENTS.md are repointed.

## Plan (fold variant; adapt if the answer differs)

1. Move the `validateMeta` errors throw from `write()` into the head of
   `applyWrite` (before any fs touch). Delete `write()`.
2. Repoint `packages/service/tests/service.spec.ts` `h.service.write({...})`
   call sites to `applyWrite(request.path, request.meta, request.body)`;
   keep the rejection-shape pins (a throw naming the joined errors).
3. `ObsidianMemWriteRequest` interface: delete if no consumer remains
   (check `packages/service/src/index.ts` and tools imports).
4. AGENTS.md: the applyWrite caller sentence names the real callers
   (the `memory_write` tool plus internal seams); no write() wrapper.
5. tools `write.ts` Guard 6 stays (it is the invalid_meta value channel);
   note in its comment that applyWrite additionally hard-throws.

## Definition of Done

- `grep -rn "\.write(" packages` shows no `ObsidianMemService.write`
  caller outside tests-that-become-applyWrite; the method is gone.
- Every former `write()` pin survives as an `applyWrite` pin; the
  rejected-meta throw is pinned at the seam.
- Gates: build, `pnpm test`, `pnpm lint`, prek. One commit
  (`refactor(service): ...`).

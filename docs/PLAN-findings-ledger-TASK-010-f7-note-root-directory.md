# TASK-010 f7-note-root-directory

Finding F7: AGENTS.md and the `memory_write` description call the vault
root the note root, while `core` `isNotesPath`
(`packages/core/src/vaults.ts` ~288) answers false when
`target === vaultPath`, so Guard 4 refuses a bare vault-root new-note
directory. Write-path and doc disagree.

## Decision

Pending questionnaire Q4. Recommended: the root IS the note root; a bare
shared-vault-root target for a NEW note is accepted (the slug-derived
filename lands inside it). Existing-file behavior is unchanged.

## Plan (accept variant)

1. The refusal is a write-tool concern, not a membership truth: keep core
   `isNotesPath`/`classifyPath.insideNotes` as-is (the root itself is not
   a file inside the tree) but have `executeWrite` recognize the bare-root
   directory as the note root. The cleanest shape: add a core
   `isVaultRoot(vaultPath, target)` (or reuse an existing helper) and in
   `write.ts` Guard 4, when the target is exactly a shared vault root AND
   it is an existing directory (statSync isDirectory), route to the
   new-note path instead of `outside_notes`.
2. `newNoteDirectory` already returns the root for a trailing-separator or
   bare-directory path; confirm it returns `trimmed` for the root spelling
   with and without a trailing slash.
3. `packages/tools/tests/write.spec.ts`: new pins, a bare-root path
   (with and without trailing slash) creates a slug-named note at the
   root; a read-only-vault root still returns `read_only_vault`; a
   nonexistent nested dir still creates (unchanged).
4. Update the `write.ts` module doc and the `path` parameter copy to say
   the vault root is the note root.

## Definition of Done

- A bare shared-vault-root path is a valid new-note directory; the
  disagreement between AGENTS.md and the write path is gone (pinned).
- Gates: build, `pnpm test`, `pnpm lint`, prek. One commit
  (`fix(tools): ...` or `fix(core,tools): ...`).

# TASK-011 f15-intents-write

Finding F15: updating `.INTENTS.md` is prompted at the completion
checkpoint (`AUDIT_CHECKPOINT_PROMPT_SECTION_TEXT` step 9 names
`{{FIRST_SHARED_VAULT}}/.INTENTS.md`), but `.INTENTS.md` is a reserved
protocol file Guard 2 refuses and it cannot be edited through the memory
tools. The prompt asks for an action the tools forbid.

## Decision

Pending questionnaire Q7. Recommended: relax the required-param list for a
`.INTENTS.md` target and let `memory_write` edit `.INTENTS.md` ONLY in
adopted/shared vaults, denying read-only vaults. `.INTENTS.md` carries
plain intent markers, not the eight modelled keys, so its write must not
go through the note-serializer.

## Plan

1. Load the `agent-experience` skill first (tool description change).
2. In `write.ts` Guard 2, special-case a target whose basename is
   `.INTENTS.md`: it is a reserved protocol file for the NOTE serializer,
   so it must not flow through `applyWrite`'s frontmatter merge. Decide
   the write mechanic: `contents` is the full plain body; `index_title` /
   `index_description` / `type` become optional for this target only
   (Q7). No frontmatter is added; the file lands verbatim.
3. Shared-only guard: a `.INTENTS.md` in a read-only vault is refused
   (`read_only_vault` kind). Only the FIRST shared vault's `.INTENTS.md`
   is the checkpoint target, but any shared vault root `.INTENTS.md` is a
   legitimate write target; a `.INTENTS.md` in a nested dir is still the
   reserved-file refusal (it belongs at the root).
4. Service seam: the note-`applyWrite` cannot carry a non-note file. Add a
   narrow seam (e.g. `ObsidianMemService.writeIntentsFile(path, body)`)
   that reuses the containment + shared + reserved-name checks and the
   atomic write + git follow-up, but skips parse/serialize/read-registry.
   Alternatively route through `applyWrite` with a flag if that keeps one
   write path. Do not fork a second atomic writer.
5. Update `AUDIT_CHECKPOINT_PROMPT_SECTION_TEXT` step 9 and the
   `memory_write` description + `contents` copy to state `.INTENTS.md` is
   writable via `memory_write` (shared vaults only, verbatim body, no
   frontmatter).
6. Tests: `write.spec.ts` new pins (shared `.INTENTS.md` write lands
   verbatim, no `---` block; read-only refused; nested `.INTENTS.md`
   refused; optional meta params for the intents target). Service seam
   spec. Output schema: `contents` still required; meta params move out
   of `required` only if Q7 approves (coordinate the schema edit).

## Definition of Done

- The completion checkpoint's step-9 instruction is executable with the
  shipped tools (pinned by a spec or an end-to-end write.spec case).
- Read-only vaults deny the intents write.
- Gates: build, `pnpm test`, `pnpm lint`, prek. One commit
  (`feat(tools,service): ...`).

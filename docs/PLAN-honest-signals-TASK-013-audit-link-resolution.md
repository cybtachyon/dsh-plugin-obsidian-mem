# TASK-013 audit-link-resolution

Put link resolution where it belongs: `memory_audit` gets the resolution
verdict as ISSUE/INFO lines.

Ground (report Event 1): "Resolution belongs to memory_audit as an
ISSUE/INFO line." The write path warns on form only (TASK-011).

Change:
- In the audit note-row/git-rollup machinery (packages/service/src/audit.ts,
  the section that builds the note rows and the issue/info lines), add one
  resolution check per shared vault: collect `[[target]]` link targets from
  indexed note bodies and match them against the vault's note titles,
  filenames, and frontmatter `aliases` (Obsidian alias convention; notes
  carrying `aliases:` resolve through them).
- Severity: unresolved targets are INFO lines (forward stubs are
  legitimate), grouped per vault, listing target -> source note. A target
  that is ambiguous (matches multiple notes) is an ISSUE line.
- Report stays deterministic (sorted), and keeps raw bodies out: targets
  only.

Definition of Done:
- audit fixture test: a note linking to a missing target yields the INFO
  line naming target and source; a note linking via `aliases:`-matched title
  yields none; an ambiguous target yields the ISSUE.
- `memory_audit` view renders the new lines in the existing ISSUE/INFO
  discipline (tools audit.ts rendering untouched if lines flow through the
  existing shape).
- pnpm build + tests green; emit staged.

Dependencies: none. Sequence after TASK-011 (same report item, the write-side
half informs the wording).

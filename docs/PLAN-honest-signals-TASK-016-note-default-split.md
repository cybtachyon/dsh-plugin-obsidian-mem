# TASK-016 note-default-split

Vault-side note maintenance, no repo code: the memory note
`card-settings-live-apply-escalation-contract-and-promise-semantics.md` has a
"Changing a shipped config default value" section that grew twice in 48 hours
and is on track to cross 12,288 B and become a timeline.

The task is a memory_vault edit via the `memory_*` tools (this is the vault at
`/home/derek/.dsh/obsidian-mem`), NOT a repo file. Steps:
- `memory_read` the card-settings note; confirm current byte size
  (`wc -c`).
- `memory_write` a new sibling note holding the extracted "Changing a shipped
  config default value" procedure, now that TASK-015 removes the manual
  three-way copy (rewrite the section to describe the single-source
  derivation, not the old mirror-and-pin dance).
- `memory_write` to update the original: replace the extracted section with a
  `[[new-note]]` link and one-line pointer.
- Confirm the original drops back under 12,288 B.

Definition of Done:
- Original note no longer contains the full default-re-size procedure; size
  under 12,288 B.
- New note is indexed and reachable; both notes carry Why/How-to-apply lines.
- Report the before/after byte counts in the final summary (no commit needed;
  note writes are committed by the plugin's git lane).

Dependencies: TASK-015 (the split text describes the post-TASK-015 world).

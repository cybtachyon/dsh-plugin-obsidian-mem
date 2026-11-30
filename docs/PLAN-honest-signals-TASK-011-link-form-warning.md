# TASK-011 link-form-warning

Advisory warning at write time on `[[wikilink]]` form only. Never on
resolution.

Ground: forward stubs are legitimate, and the write path has no store view, so
resolution cannot be judged here (resolution lands in TASK-013). The warning
exists because link targets are not indexed as separate notes and the format
contract wants aliases/paths spelled deliberately.

Change:
- Core predicate (note.ts, same ensureWhyAndHow shape): returns one advisory
  warning listing the count and first few targets when the body contains
  `[[...]]` links. Wording states the rule: links are form-checked at write
  time; resolution is audited by memory_audit, not by this tool.
- Fold it into the same warnings array in `packages/tools/src/write.ts:304`.
- One warning per write, not per link, to keep the advisory channel quiet.

Definition of Done:
- tools test: a body with `[[some-target]]` writes successfully with exactly
  one warning naming the target(s); a body without links gets none; the same
  note re-written with the identical links does not escalate (same single
  warning, no growth).
- pnpm build + touched tests green; emit staged.

Dependencies: none. Sequence with TASK-010 so the two predicates land on the
same fold line once.

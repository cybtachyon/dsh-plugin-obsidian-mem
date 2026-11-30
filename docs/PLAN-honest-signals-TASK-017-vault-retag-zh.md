# TASK-017 vault-retag-zh

Vault-side maintenance pass, one session, no repo code. Operate on the shared
vault `/home/derek/.dsh/obsidian-mem` through the `memory_*` tools.

Items (from the report's "Event Fixes 3"):
1. Retag the two live `type: feedback` notes off the non-scope value
   (DECIDED, Q8):
   - `/home/derek/.dsh/obsidian-mem/GLOBAL.md` (the most-injected note in
     every session) -> `type: global`.
   - `/home/derek/.dsh/obsidian-mem/typescript/typescript-declarative-best-practices.md`
     -> `type: reference`.
   (A third feedback note, `design-patterns-complexity.md`, is already
   archived; leave it.)
2. Answer the zh (translation) note's open question about `locale/zh.json` as
   "no repo home": locate the zh/translation note and record the decision that
   there is no repo-side home for the zh.json key set. Defer the glossary-note
   decision to the next real zh copy pass (leave a clearly marked pending line,
   do not invent one).
3. Add `aliases: [<index_title>]` to the two archived link targets (optional
   polish). Find the two archived notes that other notes link to by title and
   add the alias frontmatter so `[[title]]` resolves (ties to TASK-013's
   alias-resolution behavior).

Do NOT run a repo `git commit` for these; note writes settle through the
plugin's own git lane. Use `memory_audit` (checkpoint view) at the end to
confirm the vault is consistent.

Definition of Done:
- Both live feedback notes carry a valid scope `type` (the Q8 answer); neither
  reads `type: feedback` anymore.
- The zh note's zh.json open question is answered/closed with the "no repo
  home" decision; glossary decision explicitly deferred.
- Two archived link targets carry an `aliases:` entry (or a recorded reason
  they were skipped).

Dependencies: none (independent vault work).

# TASK-006 — Literal seam implementations: placement + docblocks (per A3)

For every object-literal or closure seam implementation in the TASK-001 list:
- its interface sits next to the literal (move it when it does not and the
  dependency direction allows), standalone file when the interface has
  implementations across multiple files, direction adjudications recorded when
  it cannot move (core-owned signatures such as ManifestFs, VaultFs/FsProbe);
- the literal/factory gains a docblock naming the interface it implements
  (shape: `// [name]s as [Interface] over [substrate]. ...`);
- repoint importers when anything moved; delete old declarations; no aliases.
Also repoint client's ObsidianMemStatus import to its implementing package per
the inventory row (status is produced by service).

DoD: `tsc -b` green; `pnpm test` green; `pnpm lint` green; findings-doc
placement rows all closed; lib committed (client artifact rebuild if
dsh/client.js changed).

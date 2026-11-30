# TASK-012 service-warnings-channel

Give `service.write()` / `applyWrite` a warnings channel so the discipline
guards are not tool-only by accident.

Ground: `ensureWhyAndHow` and the new TASK-010/011 predicates run only inside
the `memory_write` tool handler (write.ts:304). `ObsidianMemService.write`
(service.ts:959-968) and `applyWrite` (service.ts:990) are the shared seam any
other caller (card path, dream-side writers, future importers) enters through,
and today they would silently skip every advisory.

Change:
- Move the advisory predicate fold (validateMeta warnings + ensureWhyAndHow +
  scope + link-form) into the service seam: `applyWrite` (or the documented
  `write` entry) computes `warnings: string[]` and carries them on
  `ObsidianMemWriteResult` (service.ts:191). The tool handler then forwards
  the seam's warnings instead of computing its own.
- The seam still never rejects on warnings: errors stay errors, advisories
  ride out on the success value.
- Tool output shape stays byte-compatible (`warnings` on the `written`
  value), so renderWrite and its specs are unchanged or minimally changed.

Definition of Done:
- service test: a direct `service.write()` with a Why-less body and an
  off-known-set type returns a result whose `warnings` carries both lines.
- tools tests still pass with the tool now forwarding seam warnings.
- pnpm build + service/tools tests green; emit staged.

Dependencies: TASK-010, TASK-011.

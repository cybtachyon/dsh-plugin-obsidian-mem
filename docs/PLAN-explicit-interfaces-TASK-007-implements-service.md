# TASK-007 — service package: remaining implements additions

Apply the TASK-001 inventory rows still open in `packages/service`: every class
(`VaultGitManager`, `LlmRefiner`, `DreamOrchestrator`, `VaultIndexer`,
error subclasses) gains `implements <list>` for each plugin interface it
structurally satisfies (ObsidianMemService's clause is already landed by
TASK-002; MilvusLauncher/IndexerManager by TASK-005). Classes with no plugin
interface to satisfy get no clause; record that in the findings doc instead.
Where a clause would require adding members the class genuinely lacks (a
runtime-synthesized remainder), stop and report it for the parent instead of
inventing members; that is a rule 2 finding.

Per TASK-001 (findings doc): no new clauses remain in service beyond what
TASK-002/003/005 own. This task reduces to verifying the landed clauses
against the findings-doc rows and closing those rows.

DoD: `tsc -b` green; `pnpm test` green; `pnpm lint` green; findings doc rows
closed; lib committed if anything moved.

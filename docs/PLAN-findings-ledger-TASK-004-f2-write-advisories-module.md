# TASK-004 f2-write-advisories-module

Finding F2: `service.ts` is 2,446 lines; the next natural seam is a
`write-advisories.ts` module holding `writeAdvisoryWarnings` +
`liveNoteTypes` (about 90 module-level lines, zero class state).

## Decision

None needed; F2 names the extraction.

## Plan

1. Create `packages/service/src/write-advisories.ts`: move the module-level
   `liveNoteTypes` and `writeAdvisoryWarnings` (service.ts lines ~213-285)
   verbatim, carrying their imports (`AuditFs`, `MAX_FILES_PER_VAULT`,
   `isReservedNonIndexed`, `AUDIT_NOTE_READ_CAP_BYTES`, `parseNote`,
   `isArchived`, `validateMeta`, `ensureWhyAndHow`, `ensureKnownScope`,
   `isNamedScope`, `ensureLinkForm`, `join`) and their doc comments.
2. `service.ts` imports `writeAdvisoryWarnings` from `./write-advisories.js`
   and drops the moved code and now-unused imports.
3. `packages/service/src/index.ts`: re-export `writeAdvisoryWarnings` from
   `./write-advisories.js` (the tools testkit imports it through
   `service/lib/index.js`; keep that import path alive, and update
   `packages/tools/tests/testkit.ts`'s comment only if it names service.ts).
4. Tests: move the advisory-family spec blocks that exercise the module
   directly (the `ensureKnownScope` / `ensureLinkForm` / why-how warning
   tables living in `packages/service/tests/service.spec.ts` that call
   `writeAdvisoryWarnings` rather than the service seam) into a new
   `packages/service/tests/write-advisories.spec.ts`. Behavior pins at the
   `applyWrite` seam stay in `service.spec.ts` (they pin the fold riding
   the success value, which is service behavior).

## Definition of Done

- `write-advisories.ts` exists with zero class state; `service.ts` shrinks
  by the moved lines; exports unchanged.
- New `write-advisories.spec.ts` green; `service.spec.ts` green minus the
  moved blocks; total test count conserved (no dropped pin).
- Gates: build (lib re-emit and any verify-emit naming of the new artifact
  committed), `pnpm test`, `pnpm lint`, prek. One commit
  (`refactor(service): ...`).

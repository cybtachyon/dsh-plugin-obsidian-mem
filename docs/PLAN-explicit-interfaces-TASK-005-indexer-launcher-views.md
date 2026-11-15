# TASK-005 — IndexerLike / MilvusLauncherLike: move next to implementations

Move `IndexerLike` from service.ts to `packages/service/src/indexer.ts` and
declare `export class IndexerManager implements IndexerLike`. Move
`MilvusLauncherLike` from service.ts to
`packages/service/src/milvus/launcher.ts` and declare
`export class MilvusLauncher implements MilvusLauncherLike`.

Same 1:1 convergence rule as the views: drifted or missing members between the
interface and what the service actually drives converge to one shape; record
convergences. Update the service barrel if it re-exported either name.

DoD: `tsc -b` green; `pnpm test` green; `pnpm lint` green; each *Like declared
exactly once next to its implementation; lib committed.

# TASK-004 — External-boundary interfaces: dedicated files (per A2)

Per A2 and the TASK-001 boundary list, move every local interface whose
production implementation is an external-owner object into a dedicated
standalone file in its package (precedent: packages/tools/src/host.ts).
Expected moves (inventory is authoritative):
- ui: new `packages/ui/src/host.ts` for IncomingLike, OutgoingLike,
  ConnectionGateway, WebServerService, WebServerRoute (RouteService is NOT
  external-wrapped: TASK-002 owns it).
- client: a dedicated host-shapes file for ReactLike, PrimitivesModule,
  SlotsService, SlotSpec.
- tools: consolidate host-wrapped seams into host.ts (prompt.ts seams move if
  TASK-001 lists them).
- service: SearchMilvus and IndexWriter move to the milvus boundary file
  (milvus/client.ts) where the casted SDK client is produced;
  FeatureExtractor moves next to its dedicated boundary or stays with an
  inventory justification; DreamAgentsGateway, DreamDefaultModelGateway and
  friends (cast targets of ctx.get) move to a dedicated dream-boundary file
  (e.g. dream-gateways.ts) if TASK-001 lists them.
- events: host.ts already is the dedicated boundary file; verify only.
Each `as unknown as` cast site gains a one-line comment naming the wrapped
external type (the exemption stays; A2 accepted it). Verify no boundary
interface is used by 2+ packages (would go to core; record if one does).
Repoint importers; delete old declarations; no aliases.

DoD: `tsc -b` green; `pnpm test` green; `pnpm lint` green; every
inventory-listed boundary interface declared exactly once in a dedicated file;
lib committed (client artifact rebuild if dsh/client.js changed).

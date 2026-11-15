# TASK-001 — Class-to-interface inventory and baselines

Write `docs/research/interface-explicitness-findings.md` as the ground truth for
the plan. No src changes in this task.

Content:
1. Every production class (`grep -rn "class " packages/*/src`, sources only):
   name, file, and every plugin-declared interface it structurally satisfies
   (compare signatures against the interface text, or probe by adding the
   candidate `implements` clause and compiling, then reverting). Record the
   verdict row per pair.
2. Every plugin-declared interface: declaring file; production implementation
   (class, object literal, closure factory, or external-owner object reached
   through a cast); the full list of packages that import its name. Adjudicate
   placement with the answered rules (PLAN questionnaire section):
   - implemented (production code, test fakes excluded) in 2+ packages -> core;
   - otherwise -> the package that has the implementation, in the file where
     the implementation lives, or a standalone file when implemented across
     multiple files;
   - external-owner implementations -> a dedicated standalone file in the
     consuming package; core only when used by 2+ packages;
   - direction-forced exceptions (a consumer could not import the compliant
     home) get an explicit adjudication row (e.g. SessionRegistryView -> core);
   - module augmentations exempt.
3. Rule 2 sites: every interface member satisfied at runtime rather than by the
   production class (SessionRegistryView.setThinkShotsPerTurn optional
   chaining), and every `as unknown as` cast forcing an object into a local
   interface (service.ts SearchDependencies.client / IndexWriter, embedder.ts
   FeatureExtractor, ctx.get('agents') gateways, probeFor()).
4. Every explicitly-typed object-literal or closure seam implementation
   (nodeServiceFs, nodeAuditFs, nodeManifestFs, nodeIntentsFs, service
   vaultFs()/probe views, createEmbedder) with the interface it satisfies.
5. Baselines: record `pnpm build`, `pnpm test`, `pnpm lint` exit codes and test
   counts verbatim.

DoD: findings doc committed; every class and every interface has an explicit
verdict row under the answered rules; baseline block recorded.

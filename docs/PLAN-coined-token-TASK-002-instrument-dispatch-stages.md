# TASK-002: instrument one hybridSearch call per stage

Extend the live test with the instrumented pass, for the exact token
query (and a rare coined WORD positive control, e.g. a fresh
`glintwick`-shape word written into a second scratch note in TASK-001 or
this task):

- Build a second `@zilliz/milvus2-sdk-node` client against the SAME
  milvus-lite server (address from `service.status().milvus.address`,
  channelOptions mirroring the keepalive pinning in
  `packages/service/src/milvus/client.ts`, like `scripts/eval/recall-eval.mjs` does) and drive
  `hybridSearch` from `packages/service/lib/search.js` directly with a
  hand-assembled `SearchDependencies { client, embedder: benchEmbedder }`
  plus a recording-proxy `SearchMilvus` that logs every dispatched
  request (anns_field, expr, data shape) and raw response list.
- Log for the token query: (1) raw DENSE list (chunk_id, score,
  source_path); (2) raw SPARSE list as production dispatches it (gate
  expr logged verbatim); (3) PRE-GATE SPARSE list: the identical sparse
  search re-dispatched with `sparseWakeGateExpr(baseExpr, query, false)`;
  (4) POST-FUSION list with fused scores vs FUSED_SCORE_FLOOR, and which
  of the client floors (`-score >= SPARSE_SEARCH_RADIUS`) each sparse row
  clears.
- Pull the planted chunk's STORED `wake_keywords` (client `query` with
  `source_path ==` the vault-relative path, `wake_keywords` in
  output_fields) and log whether the token is inside it. This decides
  whether the wake gate can even see the token (the file-slug extraction
  path may already carry it).
- Import every knob from `packages/service/lib/search.js`; restate no
  value.

Definition of Done: one RUN_LIVE run prints the four lists + stored wake
array for token and word probes; console output quoted into the task
result; committed.

Depends on: TASK-001.

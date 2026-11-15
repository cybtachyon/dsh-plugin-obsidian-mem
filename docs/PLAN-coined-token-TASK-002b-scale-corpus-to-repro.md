# TASK-002b: scale the scratch corpus into a faithful reproduction

Inserted from TASK-002 findings (see PLAN Inserted-task log). The 2-note
scratch corpus does not reproduce the bug: the token surfaces via dense
rank 1, and the sparse route is dead for BOTH probes (0.41 gated /
0.97-1.01 ungated vs the 4.75 floor) because a 2-row corpus gives a
unique term no BM25 IDF mass. Two shape corrections make the scratch
corpus faithful to the failing TASK-009 setting:

1. PROBE-NOTE SHAPE: rewrite both probe notes (token and coined-word) to
   the bench-note house shape (title + description + multi-line body with
   the mandated Why / How-to-apply house-format lines, probe term in
   title, body, and filename). Hypothesis to test: body length dilutes
   the token's query↔chunk cosine under the 0.78 radius (the 2-note run
   measured 0.827 on a short chunk).
2. DISTRACTOR SCALE: seed ~150 deterministic synthetic distractor notes
   into the scratch vault BEFORE the service starts (plain fs writes;
   the indexer's startup full scan picks them up — do NOT run 150
   executeWrite calls), varied topics and house-format bodies, none
   containing the token or the word; then settle on the sidecar state
   file reaching the full file count. If the service config exposes a
   git-enabled knob (check packages/service/src/config.ts), disable git
   for the scratch service so the tmp vault stays clean; if not, accept
   commits in the throwaway vault.

Acceptance for the reproduction, judged from the existing TASK-002
instrumented battery rerun (it already prints the six views + SUMMARY):
- token query: the production page (VIEW 6) does NOT return the token
  note, while the ungated sparse view DOES carry it above the 4.75 floor
  (that exact pair is the bug signature: full-corpus IDF clears the
  floor, the gate's filtered-subset rescore does not) — or, if the
  measured outcome differs from the hypothesis, record exactly what
  stage the token dies at instead. Do not tune distractor count to
  force a preferred story; if 150 does not surface a token-vs-word
  divergence, try one size up (~300) and report both.
- word query: still surfaces (positive control).

Definition of Done: the battery runs green in one RUN_LIVE invocation
with the corpus seeded; the SUMMARY table printed and quoted in the
report; test file committed with a header note stating the corpus
shape (counts, note shape) and the acceptance result; plan checkbox +
Inserted-task log line updated; committed (`test(service):`).

Depends on: TASK-002. Gates: build/test/lint/testscheck/prek per repo
rules; single-file live invocation
`RUN_LIVE=1 pnpm exec vitest run <path>` (never `pnpm test -- <file>`).

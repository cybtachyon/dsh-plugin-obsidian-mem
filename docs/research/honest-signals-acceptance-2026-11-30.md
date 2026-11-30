# PLAN-honest-signals acceptance and gate sweep (2026-11-30)

Acceptance map and full-plan gate results for the nine-item honest-signals
report. The plan ran `f7fefa5` (blueprint) through `6a383fe` (44 commits,
phases A through G, 23 tasks). House closeout style: one docs commit
recording every gate result and the Done-when map.

## Gate sweep (measured at HEAD 6a383fe, repo root)

- `pnpm build` twice; `git status --porcelain` empty after each: zero lib
  drift. `dsh/client.js` present, 60,685 bytes; grep for `2860`, `40000`,
  `45000` in it: 0 hits (the TASK-015 defaults slice removed the shipped
  digits from the tracked artifact).
- `pnpm test`: 1263 passed | 2 skipped (57 files; the skips are the
  RUN_LIVE-gated milvus specs).
- `pnpm test:coverage` exit 0; All-files 94.93 stmts / 88.54 branch /
  93.41 funcs / 95.12 lines against the 85 / 78 / 85 / 85 floors.
- `pnpm lint` run isolated after coverage: exit 0 (the known
  lint-during-coverage concurrency artifact did not occur).
- AGENTS.md NodeNext grep over `packages/*/src`: prints nothing.
- `prek run --files` over all 118 paths in `f7fefa5^..HEAD`: every hook
  Passed or Skipped.
- Tests-tier typecheck (throwaway `tsconfig.testscheck.json` per package,
  tools variant with `allowJs` for the `scripts/*.mjs` carriers): core,
  ui (after the fix in `6a383fe`), tools, events, client clean; service
  carries one pre-existing error, `packages/service/tests/config.spec.ts:223`
  TS2464 (computed property name, findings ledger F1). The previously
  recorded client `tests/indexStatus.spec.ts` TS2571 no longer reproduces
  (that line was rewritten). Throwaway strays were `git clean`ed and
  `node scripts/verify-emit.mjs` reported 280 artifacts intact.

## Acceptance map (report Done-when to commits and tests)

1. **LLM `apiKeyEnv: ''` inert; named timeout; llm-errors 0; honest remedy.**
   `7e9ba2f` honors `''` end to end (`buildIndexer` passes the group
   unconditionally; `LlmRefiner` treats `''` as the inert contract,
   `llm-refine.spec` pins 0 calls 0 failures), `2d24b40` ships
   `llm.timeoutMs` (default `DEFAULT_LLM_TIMEOUT_MS = 45_000`, above the
   measured endpoint p50 of 23.8 s cold / 34.7 s under load, validator +
   card row + spec pins) and rewrote the `audit.ts` llm-errors remedy to
   lead with `llm.timeoutMs` and demote `apiKeyEnv` to endpoints that
   require a key. `28aa471` (docs/research/llm-pass-live-verify-2026-11-30.md)
   records the Leg 1 measurement: 363/363 chunks, 0 fetches, 0 failures
   with `apiKeyEnv: ''`, so `indexer.llm-errors` reads 0 across a full
   re-index by the honored sentinel, not by endpoint luck. Leg 2 (dummy key
   firing, p50 34,745 ms at the 45,000 ms cap) plus the deferred zero-failure
   full-firing pass await a host restart; procedure in that note.
2. **Churn subject-credit + window.** `3e3f7db` credits only the
   `memory_write <relPath>` subject-named path (core
   `commitCreditPaths`, prefix + date token parsed from the composer's
   own convention), denominator counts all window commits. The
   `churn.spec` sweep-dirt fixture answers the pre-fix fraction for named
   writes and 0 for bumped-only notes (the report's exact scenario), with
   pins for spaces in paths, named-but-untouched credit, and dream/initial
   zero-credit window slots. `f5e4838` raises `DEFAULT_CHURN_WINDOW_COMMITS`
   8 to 40 (no stale 8 remains as the window; grep evidence in that commit).
   `1362aff` homes both subject classes (`WRITE_SUBJECT_CLASS`,
   `READ_STATS_SUBJECT_CLASS`) beside the composer so render and parse
   cannot fork.
3. **Churn knobs honest.** `6424fab` deletes the dead `churnStressors` /
   `churnThresholdFraction` (deadness grep in the body) and rewrites the
   tooltip, core docs, dream module doc, and README to advisory truth:
   nothing flags notes at the bar; the audit reports raw shares.
   `5744899` makes `git.churnWindowCommits` a positive integer (`0.5`
   reports at `['git','churnWindowCommits']` and can never resolve to 0);
   `dc76e37` pins the floor (1 accepted), the sub-1 table (`0.5` / 0 / -3),
   and the kept default. `f58ad97` pairs the same shape for the sibling
   integer knobs.
4. **Write-time advisories on the existing channel; service carries them.**
   `63e7b0c` adds `ensureKnownScope` (type outside named scopes union the
   vault's live slugs; archived excluded; warns once per split), `21128d2`
   adds `ensureLinkForm` (form only, one warning per write, resolution
   explicitly delegated), `a5f7701` folds all advisories in
   `service.applyWrite` via `writeAdvisoryWarnings` so `service.write()`
   and every caller share them (`ObsidianMemWriteResult.warnings`, tool
   output byte-identical, no new rejection kinds; `write.spec` pins kinds
   unchanged). `333b5ae` puts RESOLUTION where the report asked,
   `memory_audit`: `links.unresolved` INFO under the named threshold,
   `links.unresolved-debt` ISSUE at 10, `links.ambiguous` ISSUE, with the
   audit-spec fixture set (resolved, miss, alias, archived, threshold).
5. **Budget defaults single-sourced; digit pins demoted; note split.**
   `e3ab85e` rides the `defaults` slice on `GET /obsidian-mem/settings`
   (derived as `cardEditableSlice(resolveServiceConfig(defaults(), homedir))`),
   `21cdb8c` renders every default-backed placeholder from it (13 literals
   out of the client and out of `dsh/client.js`, grep evidence above),
   `14dc484` demotes the client digit pins to payload-derivation pins
   (non-shipped fixture values), digit truth keeps one home in core
   `constants.spec` / `churn.spec` plus the service `cardSettingsDefaults`
   equality pin; the rejected option B (a node-free core defaults module the
   card bundles) is recorded here and in the vault note, not in the repo.
   Vault side: `config-defaults-changing-a-shipped-default-value-and-chasing-its-mirrors.md`
   (vault commits `8f535a7` + `6a642eb`) is the split-out section, host
   note slimmed 11,588 to 9,296 bytes.
6. **Vault retag + zh + diary marks + aliases.** Retags: `GLOBAL.md`
   `type: global` (vault `41b66ab`), typescript declarative-best-practices
   `type: reference` (vault `69dc44f`); zh note answered "no repo home",
   DECIDED + DEFERRED recorded (vault `f1abc43`); aliases added on the 2
   archived link targets plus the third found in the sweep (vault sweep
   `419c091`); the 5+2 "reasoned, not measured" diary marks worked across
   six notes (vault `500513c..8a032ea`).
7. **Dream reach decision recorded, no feature.** `4c99888` + vault
   `a6becc8`/`90cc8ba`/`5266662`: the three reach classes (link remediation
   sweeps, external-repo merge checks, archive relocation) are session
   tasks; the narrow read-only git-fact provider is named as the rejected
   alternative; the canonical `merge-base --is-ancestor` command carries the
   2026-11-30 not-merged finding; the lywa forgetting-candidate note gained
   the pointer. One shell command beats a feature.
8. **Read-bump dirt settled.** `6d585ed` schedules a
   `read_stats <relPath>` commit on the existing per-vault serial lane
   after every shared-vault read bump: the subject earns no churn credit
   (core `churn.spec` + real-git `memory-git.spec` pins), the working tree
   settles clean, and the `commitAll` clean early-return is provably
   reachable (service.spec: two rapid reads answer exactly one `commit`
   argv with two or more `status` probes). `8bdbe53` caps the `liveNoteTypes`
   scan at the same `AUDIT_NOTE_READ_CAP_BYTES` the audit enforces. Live
   `memory_audit clean: true` on a quiet vault rides the same host restart
   as item 1 (the running host predates the lane).
9. **AGENTS.md drift.** `242c070` fixes both report sentences: the
   phantom "card-write path" applyWrite caller becomes the two real callers
   with card writes named as non-vault-git events, and the batch sentence
   states the `add -A` whole-tree sweep honestly (dirt from outside the
   lane rides along; the read_stats commits are the closed dirt source).
   Same pass: churn "both figures steer" (`7842a85` interpolation), the ui
   defaults-slice clause, the two omitted route families, and the omitted
   write-ledger observer.

## Findings ledger (discovered during the run, none blocking)

- F1 `packages/service/tests/config.spec.ts:223` TS2464 computed property
  name: tests-tier debt, predates the plan (landed at `f58ad97`).
- F2 `service.ts` is 2,446 lines; the next natural seam is a
  `write-advisories.ts` module (`writeAdvisoryWarnings` + `liveNoteTypes`,
  about 90 module-level lines, zero class state).
- F3 `pickFieldPath` (client) and `pickCardSettingsPath` (service) are the
  same walker across the bundle boundary; a shared module needs a
  dependency-free core carrier (the rejected TASK-015 option B).
- F4 `audit.ts readNote` `state.fileKeys.includes` is O(notes x keys)
  (`a67cacd`); a Set fixes it.
- F5 The budgets loop still truncs fractional budgets silently
  (`searchTopK: 5.9` to 5); the three integer knobs now set the stricter
  precedent if honesty demands a follow-up pass.
- F6 `memory_write` cannot add un-modelled frontmatter keys (`aliases`)
  and `memory_read` hides them from read output; the vault round-trip note
  records the workaround boundary.
- F7 `memory_write` refuses the vault root as a new-note directory while
  AGENTS.md calls the root the note root; write-path and doc disagree.
- F8 Roughly 90 vault notes carry legacy un-modelled `scope:` extras; one
  drupal note's `index_description` is truncated on disk.
- F9 `service.write()` has no shipped non-test caller; public seam surface.
- F10 The config.spec defaults family keeps the vacuous `toEqual` shape for
  model/milvus/git (`llm` moved to `toStrictEqual` at `bff58d6`).
- F11 Dream Step 0 tells the dream agent to "Run git fetch" while its ground
  rules say never raw shell; pre-existing prompt tension.
- F12 The live endpoint (the harness's own inference endpoint at :18020)
  measured p50 34.7 s under harness load with 22% of Leg 2 calls past the
  45 s cap; enabling real refinement is a user capacity decision, and the
  zero-failure full-firing verification plus every live host re-verification
  in this map ride one host restart (procedure in
  `docs/research/llm-pass-live-verify-2026-11-30.md`).
- F13 The memory store reports Budget B over budget each cycle
  (report-only knob); compaction needs explicit user approval.

## Findings ledger dispositions (2026-11-30 sweep, PLAN-findings-ledger)

One line per entry; every repo commit below carries its own green gates
(build, full suite, lint, prek) per the house contract.

- F1 RESOLVED `60ef0e0`: the config.spec rejection table now names
  group/leaf-key/full-path columns, dropping the computed-key TS2464; the
  tests tier typechecks with zero errors across all six tsconfig variants.
- F2 RESOLVED `e43d5ac` + direct spec `c2c0978`: `write-advisories.ts`
  extracted (`writeAdvisoryWarnings` + `liveNoteTypes`), service.ts
  2446 to 2366 lines, nine module-direct pins added.
- F3 RESOLVED `083c143` + `a567020`: one core `object-path.ts` holds both
  dot-path walkers (`pickPath`, `setPath`); the client value-imports the
  sanctioned zero-import leaf only, and AGENTS.md records the boundary
  rule. `dsh/client.js` stays free of `node:` specifiers (grep count 1,
  the renderToast prop).
- F4 RESOLVED `f172698`: `readNote` answers Set membership with the
  `fileKeys` Set built once per audit pass.
- F5 RESOLVED `de3b084` (+rule collapse `581614d`): all seven `budgets.*`
  knobs are on the `positiveInteger` reports-plus-keeps rule (one
  `positiveIntegerOr` leaf); card tooltips and README state whole-token
  semantics.
- F6 RESOLVED `0b26d34`: `aliases` is the ninth modelled frontmatter key
  (parse normalization, orderedMeta render, validateMeta errors,
  `memory_write` authors it, omit-preserves); audit's duplicate
  `noteAliases` normalizer deleted.
- F7 RESOLVED `5ce8c44` (+rule home `581614d`): the bare shared-vault root
  is accepted as the new-note directory, so the write path matches the
  "the vault root IS the note root" rule; core inside-notes membership
  truth unchanged.
- F8 RESOLVED vault-side (vault commit `c0a5cb6`): the `scope:` census is
  recorded (90 of 202 notes, 85 live / 5 archived, all harmless and left
  in place); the truncated `index_description` did NOT reproduce (all 36
  drupal notes parsed and read against body openers). The real truncation
  cohort is seven drupal notes with truncated legacy `description:`
  extras, unreachable by any tool parameter (raw frontmatter edit only);
  recorded in the vault round-trip note for the user's decision.
- F9 RESOLVED `80ff445`: `service.write()` and `ObsidianMemWriteRequest`
  deleted; `applyWrite` is the sole note-write seam and its only caller is
  the `memory_write` tool.
- F10 RESOLVED `a81d765`: the config.spec defaults family is
  `toStrictEqual` throughout.
- F11 RESOLVED `259bf50`: the plugin fetches every adopted shared-vault
  git root at dream launch on both entry paths (`fetchAllShared` through
  the per-vault lane behind the live gate, argv-only, warn-don't-die,
  never blocking), pinned at the `drive()` chokepoint the ui route and
  the tool share; Step 0 now tells the agent the fetch is done and raw
  shell stays forbidden; the live `dream-prompt.md` was updated to match
  (its stale Step 0 and diary bullet repaired).
- F12 DEFERRED, decision recorded: the user chose "plan to enable" for
  real LLM refinement; enabling rides the next host restart with the
  procedure in `docs/research/llm-pass-live-verify-2026-11-30.md`. No
  repo change in this sweep.
- F13 REFUSED by directive: report-only knob, no action. The over-budget
  meter keeps reporting each cycle (3420/2860 turn-start tokens at sweep
  time); compaction stays gated on explicit user approval.
- F14 RESOLVED `8711212`: `memory_dream` gained `git_history` and
  `git_branches` operations riding new core `logTouching`/`branchFacts`
  (argv-only, absolute-path + `isRepo` validated, never init, never the
  write lane); Step 4 carries the archive-on-positive-voiding-evidence
  procedure with the abstain-on-silence rule; the live prompt matches.
- F15 RESOLVED `9e6a1a9` (+rule home `581614d`): `memory_write` edits a
  shared vault's root `.INTENTS.md` verbatim (no frontmatter, no note
  ledgers, one `memory_write .INTENTS.md` commit); read-only vaults
  refuse and nested copies keep the reserved-file refusal; `required`
  shrank to `path`+`contents` with note-target meta enforcement
  execute-side; the completion-checkpoint step 9 is now executable as
  written; the root-intents rule has one home, core `isRootIntentsFile`.

Gate record for the whole sweep (measured at HEAD `8711212`): `pnpm build`
twice with zero `packages/*/lib`/`dsh` drift and "3 prompt carriers
byte-exact"; full suite 1332 passed / 2 skipped (baseline 1263 before the
sweep, every prior pin green); coverage 95.09 stmts / 88.88 branch /
93.61 funcs / 95.27 lines over the 85/78/85/85 floors; `pnpm lint` exit 0;
`prek run --files` green over all 105 paths touched since the blueprint
`3b57085`. Carried forward, deliberately unowned by this sweep: merging
`liveNoteTypes` with `audit.walkNoteTree` and the card-knob field-table
(both behavior changes needing their own findings), the `vectorDim`
tooltip's shipped `384` literal, and Budget B compaction awaiting user
approval.
</content>

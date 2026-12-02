# TASK-014: Make the pre-warm honor milvus.uvxPath and unify the override rule

Found by TASK-013 after it wired the key. The provisioning pre-warm in
`packages/service/src/service.ts` (spawn-mode step 4) resolves through
`resolveUvx(this.hostFacts)` alone, so a host whose `uvx` is reachable only via
`milvus.uvxPath` gets no uv cache warm and still pays the full cold-start cost on
first spawn. Correctness is unaffected: the launcher takes the override and
spawns fine, only the warm is missed.

Fix the preference rule in one place rather than copying an `if`:

- `packages/service/src/milvus/uv.ts`: `ResolveUvxInput` gains
  `override?: string` (the already-expanded `milvus.uvxPath` value). When it is
  a non-empty string, `resolveUvx` returns it verbatim and probes nothing;
  otherwise it runs the existing candidate sweep. Doc-comment the rule: an
  explicit path is what the user named, so it is never second-guessed by a
  probe, and a bad one surfaces through the launcher's spawn-error copy
  (TASK-005) rather than through a silent fallback to a discovered binary.
- `packages/service/src/milvus/launcher.ts`: `ensureUvx()` drops its private
  `if (this.config.uvxPath) return this.config.uvxPath` branch and passes
  `{ ...this.hostFacts, override: this.config.uvxPath }` to the resolver, so
  "explicit path wins, else sweep" has exactly one home.
- `packages/service/src/service.ts`: the pre-warm passes
  `override: this.config.milvus.uvxPath` and keeps its existing skip-with-debug
  log when the answer is `null`.

Definition of Done:

- `packages/service/tests/milvus-uv.spec.ts`: a non-empty `override` is returned
  verbatim with the injected `isExecutable` never called; `override: ''` and an
  omitted `override` both fall through to the sweep and still find a PATH hit.
- `packages/service/tests/milvus-launcher.spec.ts`: the existing
  "`config.uvxPath` used verbatim, no probe" behavior keeps passing unchanged,
  now through the resolver.
- `packages/service/tests/service.spec.ts`: with `milvus.uvxPath` configured and
  a PATH that resolves nothing, the pre-warm still runs against the configured
  path; with `''` the existing resolved-path and skip cases keep their meaning.
- Grep gate, must print nothing: `grep -rn "config.uvxPath" packages/service/src`
- `pnpm build`, `pnpm lint`, `pnpm test`, `pnpm test:coverage` pass with the
  floors unmoved.

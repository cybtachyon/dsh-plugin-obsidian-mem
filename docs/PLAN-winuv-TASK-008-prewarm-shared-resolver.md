# TASK-008: Resolve the pre-warm's uvx through the shared resolver

`packages/service/src/service.ts` pre-warms by spawning the bare name `'uvx'`
with the pinned milvus-lite arguments. That hardcodes a second, weaker copy of
the resolution rule (it relies on the OS PATH lookup and cannot see
`~/.local/bin`, where the plugin's own auto-install just put uv).

Changes:

- In the spawn-mode branch of the provisioning pass, call `resolveUvx` with the
  service's platform, `process.env`, and home. When it resolves, run the
  existing pre-warm with that absolute path; when it does not, log at debug and
  skip (the launcher's own `ensureUvx` still auto-installs on first start, so
  skipping only costs first-run latency).
- Keep `defaultUvxPrewarm` best-effort and its `error` listener; its comment
  points at the listener's purpose (TASK-005).
- Thread the platform through the existing hooks seam the service uses for
  `prewarm`, so tests inject it the same way they inject `prewarm` today.
- The grep gate in the plan must hold after this task: no `findUvx` and no
  inline `.local/bin` join anywhere under `packages/service/src`.

Definition of Done:

- `packages/service/tests/service.spec.ts` updates the existing
  `expect(h.prewarm).toHaveBeenCalledWith('uvx', [...])` assertion to the
  resolved absolute path, and gains a case where no uv exists so `prewarm` is
  never called and the pass still completes.
- `pnpm build`, `pnpm lint`, `pnpm test` pass; coverage floors hold.

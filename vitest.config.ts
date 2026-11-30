import { defineConfig } from 'vitest/config'

// Tests import package sources through relative paths (../src/index.ts), never
// bare self-references: this repo has no `paths` map and cross-package imports
// go through relative lib paths, so Vite needs no aliasing layer here (unlike
// dsh-plugin-local-infer, whose tests resolve bare subpath specifiers).

// TASK-061 live tier: `*.live.test.ts` under tests/integration/ spawn real
// uvx milvus-lite children and load the real transformers.js model, so
// plain `pnpm test` does not even COLLECT them (the documented skip; see
// README Development). `RUN_LIVE=1 pnpm test` adds the tier. Inside each
// live file a describeLive env gate mirrors this for direct
// `vitest run <file>` invocations.
const runLive = process.env.RUN_LIVE === '1'

export default defineConfig({
  test: {
    include: runLive
      ? ['packages/*/tests/**/*.spec.ts', 'packages/*/tests/integration/**/*.live.test.ts']
      : ['packages/*/tests/**/*.spec.ts'],
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**/*.ts'],
      // Project bar (TASK-060): these uniform floors guard against
      // regress without forcing theater. Run `pnpm test:coverage` for
      // the measured totals and their headroom over these floors; the
      // figures are not restated here because they drift with every
      // added spec. Per-package exceptions kept below the bar by
      // design, listed here because the thresholds are global:
      // - client/src: `card.ts` (3-line mount glue), `react.ts` (the
      //   frozen-platform-table require shim: it only runs inside the
      //   shell's ModuleLoader), and the styles.ts lambda are browser-
      //   runtime glue; unit-asserting them tests the fake, not code
      //   that ships (the real gate is scripts/build-client.mjs +
      //   bundle.spec).
      // - `packages/{core,service}/src/index.ts`: pure re-export
      //   barrels; no behavior to assert.
      // - `packages/service/src/dream-gateways.ts`: a type-only
      //   host-boundary mirror; its whole emitted JS is `export {}`,
      //   so the v8 provider has no statements to cover and the 0% it
      //   reports is structural.
      // - service/src/service.ts: the degraded-teardown and dream-
      //   gateway branches that need a live cordis ctx; the
      //   integration tier (tests/integration, RUN_LIVE=1) exercises
      //   the happy provisioning path for real.
      thresholds: { lines: 85, functions: 85, branches: 78, statements: 85 },
    },
  },
})

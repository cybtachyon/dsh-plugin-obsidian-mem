# TASK-004: make the inactive badge self-explanatory on the card

Files: `packages/client/src/sections/indexStatus.tsx` (plus its spec
`packages/client/tests/indexStatus.spec.ts`), and `dsh/client.js` via
`pnpm build`.

Context: with the lazy-start decision, the header badge reads `inactive`
after a fresh restart until first memory use. The vault rows now show, so
the remaining confusion is what `inactive` means for the index.

Change:
- In `IndexStatusSection`, when `status.state === 'inactive'` and Milvus is
  not degraded, render a `RowHint` (the shared quiet hint) right after the
  Indexer row's "not started": wording conveys that the index is idle
  until the first memory use starts it, and that a restart leaves it idle
  (no vaults are lost). No new styles; reuse `RowHint`.
- The Indexer row already answers "not started"; keep that.
- Do NOT trigger any fetch or provisioning from the card.
- Pin the copy in `indexStatus.spec.ts` (the specs render through the
  recording fake react: call the component for markup and assert the hint
  text appears only for `inactive`).

Client-bundle rules (AGENTS.md): keep core imports `import type` only
(the sanctioned `core/lib/object-path.js` leaf exception is in
configuration.tsx and must not spread); after `pnpm build`, verify
`grep -c "node:" dsh/client.js` is exactly 1; commit `dsh/client.js`.

As landed (`packages/client/src/sections/indexStatus.tsx`):

- The hint is a module `INACTIVE_HINT` constant rendered as
  `<RowHint text={INACTIVE_HINT} />` directly after the Indexer row, gated on
  `status.state === 'inactive' && !milvus.degraded`.
- Copy: "Index idle: it starts on the first memory use. A restart leaves
  vaults registered and the index idle; nothing is lost." It names no vault
  paths (TASK-003 carry-over: `status.defaultVaultPath` answers null while a
  settings/card vault shadows the default).
- Spec: `indexStatus.spec.ts` > "inactive lazy-start hint" pins the copy off
  the recorded RowHint element (`hintTexts` helper) and asserts absence for
  ready, provisioning, degraded, and inactive-with-degraded-Milvus.
- Gates: `pnpm build` clean, `grep -c "node:" dsh/client.js` = 1, full
  `pnpm vitest run` green, `pnpm lint` clean.

Definition of Done: `pnpm test` green; `pnpm build` regenerates and the
artifact + lib emit are committed; node: count is 1.

Dependencies: none (independent of the service tasks).

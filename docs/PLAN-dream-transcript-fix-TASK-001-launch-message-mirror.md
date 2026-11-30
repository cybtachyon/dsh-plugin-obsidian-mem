# TASK-001: Name the identified launch message at the host boundary

## Context

`DreamAgentHandle.agent.followup` is declared `followup(message: unknown)` in
`packages/service/src/dream-gateways.ts:123`. The host contract is
`Agent.followup(message: UserMessage)` (`@deepseek-ai/dsh-agent`
`lib/types/runtime-types.d.ts:192`), and `UserMessage` is
`MessageBase` (`id` + `role` + `content` + `source`). Typing the parameter
`unknown` is what let the dream launcher persist an unidentified
`user/message` and poison 13 sessions (root cause in
`PLAN-dream-transcript-fix.md`). This task closes the hole at the mirror, so
the compiler rejects a future launch message that drops identity.

## Files

- `packages/service/src/dream-gateways.ts`

## Steps

1. Add an exported mirror interface for the launch message payload, named in
   the file's existing `Dream*` mirror vocabulary, carrying exactly the four
   members the host validates: `id: string`, `role: 'user'`,
   `content: readonly { readonly type: 'text'; readonly text: string }[]`, and
   a `source` whose shape is the plugin notice form decided in the blueprint:
   `{ readonly kind: 'plugin:obsidian-mem'; readonly form: 'notice'; readonly summary: string }`.
2. Doc-comment it in the file's house shape: name, what it mirrors, and the
   host-side citation (`@deepseek-ai/dsh-agent` runtime-types `followup`,
   `@deepseek-ai/dsh-llm` `UserMessage`/`MessageBase`, and the notice
   `source` shape the recall injections in `packages/events/src/host.ts`
   already send), plus one sentence stating why identity is mandatory (the
   cold-load validator throws `lacks an identified message`).
3. Change `followup(message: unknown)` to take the new type.
4. Do not add any `@deepseek-ai/dsh*` import: this file is a structural
   mirror by repo canon.

## Definition of Done

- `pnpm build` exits 0 (the type change compiles across packages).
- `grep -rn "import .*@deepseek-ai/dsh" packages/*/src` prints nothing.
- `packages/service/src/dream.ts` still compiles only after TASK-002 supplies
  the missing `id` and `role` (a build failure here, before TASK-002 lands, is
  the proof the mirror bites; leave the tree compiling by landing TASK-002 in
  the same pass if needed, and say which order was used).

## Dependencies

- None. Blocks TASK-002, TASK-003, TASK-004.

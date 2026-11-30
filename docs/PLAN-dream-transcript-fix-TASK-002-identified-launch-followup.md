# TASK-002: Launch the dream agent with an identified user message

## Context

`packages/service/src/dream.ts:1159` calls
`handle.agent.followup({ content: [{ type: 'text', text: launchText }], source: { kind: 'user' } })`.
The host writes that object verbatim into the durable `user/message` event, and
the cold-load validator requires `id` and `role`, so every dream transcript
dies at load with `session event at seq <N> lacks an identified message`. The
harness builds these through `createUserMessage` (`@deepseek-ai/dsh-llm`),
which assigns `id: brandString(randomUUID())` and `role: 'user'`.

## Files

- `packages/service/src/dream.ts`

## Steps

1. Build the launch message so it satisfies the TASK-001 mirror: add
   `id: randomUUID()` (`randomUUID` is already imported at
   `packages/service/src/dream.ts:34`) and `role: 'user'`, keep
   `content: [{ type: 'text', text: launchText }]`, and, per blueprint
   decision 2, replace `source: { kind: 'user' }` with the plugin notice form
   `{ kind: 'plugin:obsidian-mem', form: 'notice', summary }`.
2. Compose the notice `summary` from the run identity and the plan, bounded by
   a named constant holding the harness's 120-character notice bound (the
   events package states that same bound as its own constant; the packages
   share no source dependency, so this package declares its own). Name the
   constant in this file's constant vocabulary instead of inlining the number.
3. Keep the identity assignment at the call site or in a one-line local
   helper, whichever keeps the single expression readable. Do not add a
   message-builder module for one call site.
4. Update the inline comment only where the code changed: one clause naming
   why identity is part of the payload (the host persists the payload
   verbatim and validates it on cold load).

## Definition of Done

- `pnpm build` exits 0.
- The followup argument now carries a UUID-shaped `id`, `role: 'user'`, and the
  notice-form `source`; the launch text itself is unchanged (visible in the
  diff).
- The notice bound is a named constant, not a magic number.
- No new import and no new dependency.

## Dependencies

- TASK-001 (mirror type names the payload shape). Blocks TASK-003, TASK-004.

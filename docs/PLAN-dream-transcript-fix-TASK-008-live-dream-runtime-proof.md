# TASK-008: Prove the fix on a live dream run

## Context

Gates are green. The last claim left is the one the user cares about: a dream
run launched by the fixed host writes a transcript that loads after a restart.
The plugin is installed as a profile symlink
(`~/.dsh/profiles/web/node_modules/dsh-plugin-obsidian-mem` → this repo), so
`pnpm build` plus a host restart is the whole deploy.

## Steps

1. Write the operator procedure into the task result, in order: confirm the
  `packages/service/lib/dream.js` shipped through the profile symlink carries
  the identity fields (`grep -n "role: 'user'" packages/service/lib/dream.js`),
  restart the host, then invoke `memory_dream` with `operation: "run"`.
2. A subagent cannot restart the host or call `memory_dream` in the live
  profile. If, at the time you run, a `dream-*` transcript newer than the
  TASK-007 head commit already exists under
  `~/.dsh/sessions/--home-derek-.dsh-obsidian-mem-db--/`, validate it:
  decompress it, confirm the first `user/message` carries a UUID `id` and
  `role: 'user'` with the plugin notice `source` (kind
  `'plugin:obsidian-mem'`, form `'notice'`, summary within 120 characters), run
  the TASK-005 validator replica over it, and report `verified`. Otherwise
  report status `needs-user` with the exact two operator actions still
  outstanding (host restart, then one dream run). Never invent a result.
3. State the GUI check the operator performs afterwards: open the session in
  the trajectory view at http://127.0.0.1:3080 and confirm no
  "Failed to load history" banner; the dream launch turn now renders as a
  plugin notice rather than a plain user turn, so read that first turn's
  header to confirm the new source form landed. Then confirm one previously
  corrupt dream (name it) opens too, with its first turn still labelled a user
  message.

## Definition of Done

- The operator procedure is written out and the shipped-`lib` grep is quoted.
- The result is either `verified` with the validator output for the new
  transcript, or `needs-user` with the two outstanding actions.

## Dependencies

- TASK-007.

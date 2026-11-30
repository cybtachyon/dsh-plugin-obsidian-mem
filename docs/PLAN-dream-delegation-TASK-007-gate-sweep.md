# TASK-007: Gate sweep

Run the whole-repo gates over the plan range from the repo root at the final
HEAD, recording every exit code and headline number in the commit message:

- `pnpm build` (tsc -b --force, client bundle, build-format, verify-emit;
  `git status` empty after build; report lib drift if any).
- `pnpm test` (full suite, all packages; report file and test counts).
- `pnpm lint` (eslint ., run isolated).
- NodeNext grep:
  `grep -rn "from '\.\{1,2\}/[^']*\.tsx\?'" packages/*/src` prints nothing.
- Host-boundary grep (import-anchored, adjudicated wording per TASK-004
  finding 1): `grep -rn "import .*@deepseek-ai/dsh" packages/*/src` prints
  nothing. Additionally read the bare-name matches of
  `grep -rn "@deepseek-ai/dsh-agent-preset\|@deepseek-ai/dsh-tool-subagent" packages/*/src`:
  exactly the three preset-definition string literals (dream.ts) and the
  one doc-comment citation (dream-gateways.ts), nothing else, no imports.
  Note `@deepseek-ai/cordis` type imports legitimately pre-exist repo-wide.
- `prek run --files` green over all paths touched by the plan range
  (`git diff --name-only <blueprint-commit>^..HEAD`).
- Docs check-off: every prior box `[x]`, this file's box `[x]`, and the plan
  commit hash range recorded.

No code change expected; a gate failure returns to the owning task.

## Definition of Done

- One docs commit recording the full gate sweep; the working tree clean
  before and after.
- Check the box.

Depends on: all previous tasks.

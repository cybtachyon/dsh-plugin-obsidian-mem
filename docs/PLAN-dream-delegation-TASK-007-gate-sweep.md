# TASK-007: Gate sweep

Run the whole-repo gates over the plan range from the repo root at the final
HEAD, recording every exit code and headline number in the commit message:

- `pnpm build` (tsc -b --force, client bundle, build-format, verify-emit;
  `git status` empty after build; report lib drift if any).
- `pnpm test` (full suite, all packages; report file and test counts).
- `pnpm lint` (eslint ., run isolated).
- NodeNext grep:
  `grep -rn "from '\.\{1,2\}/[^']*\.tsx\?'" packages/*/src` prints nothing.
- Host-boundary grep prints nothing:
  `grep -rn "@deepseek-ai/dsh-agent-preset\|@deepseek-ai/dsh-tool-subagent" packages/*/src`
  matches only the string literals inside the preset definition (no import
  statements; verify by reading the matches).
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

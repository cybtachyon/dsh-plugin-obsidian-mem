# TASK-019 dream-reach-decision

Dream-run reach: decide whether the audit/dream engine needs a narrow
read-only git fact for arbitrary repo paths, or whether these are session
tasks.

Ground (report Dream Fixes 1): link sweeps, external-repo merge checks, and
archive relocation are outside what a dream run can currently reach. The
`lywa/lywa-d11-upgrade-composer-pins` note is the standing example: the
pending "is `feature/LYWA-476--drupal-11-upgrade` merged?" check needs a git
lookup in an external repo. The report's own hint: "one shell command beats a
feature."

DECIDED (Q7): accept as session tasks and record the boundary; no git-fact
provider. The build-the-feature branch is recorded below only as the rejected
option.
- If "accept as session tasks" (recommended): record the decision as a memory
  note (vault-side) that these three reach classes are deliberately out of
  dream scope and belong to an interactive session that can run `git -C
  <external-repo> branch --contains` / `git log`. Do NOT add a git-fact
  provider. No code change. Optionally note the one shell command an operator
  runs for the lywa check.
- If "build the feature" (only if Q7 says so): add a narrow read-only git
  fact reader to the audit for arbitrary repo paths. This is a larger change;
  confirm before starting.

Definition of Done:
- The chosen outcome is recorded. For the recommended path: a memory note
  states the boundary and the operator command, and the standing lywa
  forgetting-candidate entry gains a pointer to it. No new service code.
- `memory_audit` checkpoint at the end.

Dependencies: none.

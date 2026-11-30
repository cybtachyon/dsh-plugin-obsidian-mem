/**
 * Git-history churn: the repo's single churn formula and the defaults behind
 * it. Churn answers "which notes do recent commits keep recording", computed
 * pure over {@link MemoryGitCommit} lists, the newest-first output of
 * `MemoryGit.log`. A commit credits exactly the path its subject names in
 * the `memory_write <relPath>` convention, never the paths it touched, so
 * whole-tree commits that sweep unrelated read-bump dirt credit only the
 * written note. The audit note rows read these fractions directly and
 * report them raw: this module thresholds nothing and no consumer gates on
 * a churn bar. The `DEFAULT_CHURN_*` figures are advisory seeds: they seed
 * the `git.*` config defaults, and the service dream Step 4 prompt passes
 * the two resolved figures to the agent as guidance. Callers gather commits
 * through `MemoryGit.log`, resolve the `git.churnWindowCommits` tunable,
 * and hand this module the plain data; core stays framework-free and never
 * reads config itself.
 * @module dsh-plugin-obsidian-mem/core/churn
 */

import { COMMIT_MESSAGE_PREFIX, WRITE_SUBJECT_CLASS } from './memory-git.js'
import type { MemoryGitCommit } from './memory-git.js'

/**
 * DEFAULT_CHURN_WINDOW_COMMITS is how many of the most recent commits
 * churnByPath inspects when the caller names no window.
 * The figure also seeds the config default `git.churnWindowCommits`
 * (TASK-003); consumers read the resolved config and pass it in. TASK-006
 * raised it 8 -> 40: with subject-based credit the denominator counts every
 * commit, so a wider window dilutes bump-heavy history further.
 */
export const DEFAULT_CHURN_WINDOW_COMMITS = 40

/**
 * DEFAULT_CHURN_THRESHOLD_PERCENT seeds the config default
 * `git.churnThresholdPercent` (TASK-003) and nothing else. The figure is
 * advisory guidance: the service dream Step 4 prompt interpolates it as
 * `{{CHURN_THRESHOLD_PERCENT}}%` to steer the agent's stressor pass, and
 * the audit reports raw churn fractions with no threshold gate. No code
 * thresholds churn against it (TASK-007 deleted the never-called
 * `churnStressors` filter that used to).
 */
export const DEFAULT_CHURN_THRESHOLD_PERCENT = 50

// The write-commit subject convention datedCommitMessage renders: the
// service write-commit call site supplies the subject `<class> <relPath>`
// with WRITE_SUBJECT_CLASS as the class, and the composer wraps it in the
// prefix and the ISO 8601 instant, so a write subject reads
// `obsidian-mem: memory_write <relPath> <ISO 8601>`. Pinning the marker to
// the subject start and the date token to its end leaves exactly the named
// path between them, spaces included. Any other subject class (dream, the
// initial commit, read_stats) never matches this start-anchor.
const WRITE_SUBJECT_PREFIX = `${COMMIT_MESSAGE_PREFIX} ${WRITE_SUBJECT_CLASS} `
const WRITE_SUBJECT_DATE_TOKEN = / \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

/**
 * CommitCreditPaths returns the vault-root-relative paths one commit credits
 * churn for: `[relPath]` when its subject follows the write-commit
 * convention (see churn.ts's module doc), `[]` for every other subject
 * (dream commits, the initial commit, anything outside the plugin
 * convention). The named path earns the credit whether or not the commit's
 * `paths` list contains it: churn asks which note the commit recorded, not
 * which files it touched.
 * @param commit - one commit whose subject line carries the credit.
 */
export function commitCreditPaths(commit: MemoryGitCommit): string[] {
  if (!commit.message.startsWith(WRITE_SUBJECT_PREFIX)) return []
  const dateToken = WRITE_SUBJECT_DATE_TOKEN.exec(commit.message)
  if (dateToken === null) return []
  const relPath = commit.message.slice(WRITE_SUBJECT_PREFIX.length, dateToken.index)
  return relPath === '' ? [] : [relPath]
}

/**
 * ChurnByPath maps each path to the share of the most recent windowCommits
 * commits whose subject credited it: a path named by 15 of the last 40
 * commits churns at 0.375. Credit goes to the subject-named path through
 * {@link commitCreditPaths}, never to `commit.paths`, so a whole-tree commit
 * that swept read-bump dirt credits only the note it wrote, and a note that
 * only rode the dirt answers no entry. The denominator counts every commit
 * in the window: the smaller of windowCommits and the log's own length, so a
 * young store measures against its history and an empty log yields an empty
 * map; dream and initial-commit subjects hold window slots while crediting
 * no path. Entries keep first-appearance order while scanning the window,
 * newest commit first. This is the repo's single churn formula: the audit
 * rows read the fractions directly and report them raw, so no consumer
 * re-derives a tally or thresholds one.
 * @param commits - newest-first commits; each subject line carries the credit.
 * @param windowCommits - how many of the most recent commits to inspect.
 */
export function churnByPath(
  commits: readonly MemoryGitCommit[],
  windowCommits: number = DEFAULT_CHURN_WINDOW_COMMITS,
): Map<string, number> {
  const window = commits.slice(0, windowCommits)
  const churn = new Map<string, number>()
  if (window.length === 0) return churn
  const counts = new Map<string, number>()
  for (const commit of window) {
    for (const credited of commitCreditPaths(commit)) {
      counts.set(credited, (counts.get(credited) ?? 0) + 1)
    }
  }
  for (const [churnedPath, count] of counts) churn.set(churnedPath, count / window.length)
  return churn
}

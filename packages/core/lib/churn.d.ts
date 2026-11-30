/**
 * Git-history churn: the repo's single churn formula and the defaults behind
 * it. Churn answers "which notes do recent commits keep recording", computed
 * pure over {@link MemoryGitCommit} lists, the newest-first output of
 * `MemoryGit.log`. A commit credits exactly the path its subject names in
 * the `memory_write <relPath>` convention, never the paths it touched, so
 * whole-tree commits that sweep unrelated read-bump dirt credit only the
 * written note. The audit note rows, the dream Step 4 stressor pass, and
 * every later consumer read these same numbers instead of re-deriving a
 * tally. Callers gather commits through `MemoryGit.log`, resolve the config
 * tunables (`git.churnWindowCommits`, `git.churnThresholdPercent`), and hand
 * this module the plain data; core stays framework-free and never reads
 * config itself.
 * @module dsh-plugin-obsidian-mem/core/churn
 */
import type { MemoryGitCommit } from './memory-git.js';
/**
 * DEFAULT_CHURN_WINDOW_COMMITS is how many of the most recent commits
 * churnByPath and churnStressors inspect when the caller names no window.
 * The figure also seeds the config default `git.churnWindowCommits`
 * (TASK-003); consumers read the resolved config and pass it in. TASK-006
 * raised it 8 -> 40: with subject-based credit the denominator counts every
 * commit, so a wider window dilutes bump-heavy history further.
 */
export declare const DEFAULT_CHURN_WINDOW_COMMITS = 40;
/**
 * DEFAULT_CHURN_THRESHOLD_PERCENT is the stressor bar in whole percent: a
 * path churns in more than this share of the window to qualify. It stays in
 * percent form because the dream prompt spells the figure
 * `{{CHURN_THRESHOLD_PERCENT}}%` and the config knob is
 * `git.churnThresholdPercent` (TASK-003); churnStressors thresholds against
 * a fraction, produced by {@link churnThresholdFraction}. The percent is
 * also the config default only, never a live consumer value.
 */
export declare const DEFAULT_CHURN_THRESHOLD_PERCENT = 50;
/**
 * ChurnThresholdFraction converts a whole percent (the config
 * `git.churnThresholdPercent` shape) into the fraction churnStressors
 * thresholds against: the percent-to-fraction conversion's single home, so
 * no consumer divides by 100 on its own.
 * @param percent - the threshold in whole percent.
 */
export declare function churnThresholdFraction(percent: number): number;
/** The steering churnStressors accepts; defaults are the named constants. */
export interface ChurnStressorOptions {
    /** How many of the most recent commits to inspect. */
    windowCommits?: number;
    /**
     * A path must churn in strictly more than this share of the window. A
     * fraction: pass `churnThresholdFraction(git.churnThresholdPercent)`.
     */
    threshold?: number;
}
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
export declare function commitCreditPaths(commit: MemoryGitCommit): string[];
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
 * newest commit first. This is the repo's single churn formula:
 * churnStressors filters this map through a threshold and the audit rows
 * read the fractions directly, so neither re-derives a tally.
 * @param commits - newest-first commits; each subject line carries the credit.
 * @param windowCommits - how many of the most recent commits to inspect.
 */
export declare function churnByPath(commits: readonly MemoryGitCommit[], windowCommits?: number): Map<string, number>;
/**
 * ChurnStressors lists the paths that churn (see churnByPath) in strictly
 * more than threshold of the most recent windowCommits commits; a path
 * sitting exactly at the bar is not a stressor. Filtering churnByPath keeps
 * one churn formula for the whole repo. Results keep churnByPath's
 * first-appearance order, newest commit first.
 * @param commits - newest-first commits with the paths each touched.
 * @param options - window size and fraction threshold overrides.
 */
export declare function churnStressors(commits: readonly MemoryGitCommit[], { windowCommits, threshold, }?: ChurnStressorOptions): string[];
//# sourceMappingURL=churn.d.ts.map

import { describe, expect, it } from 'vitest'
import * as core from '../src/index.ts'
import type { MemoryGitCommit } from '../src/memory-git.ts'
import { COMMIT_MESSAGE_PREFIX, datedCommitMessage, INITIAL_COMMIT_MESSAGE } from '../src/memory-git.ts'
import {
  churnByPath,
  churnStressors,
  churnThresholdFraction,
  commitCreditPaths,
  DEFAULT_CHURN_THRESHOLD_PERCENT,
  DEFAULT_CHURN_WINDOW_COMMITS,
} from '../src/churn.ts'

// A fixed instant keeps fixture subjects byte-stable across runs.
const FIXTURE_DATE = new Date('2026-11-13T00:00:00Z')

/** WriteCommit builds a MemoryGitCommit whose subject credits churnedPath. */
function writeCommit(creditedPath: string, over: Partial<MemoryGitCommit> = {}): MemoryGitCommit {
  return {
    hash: creditedPath,
    date: '2026-11-13T00:00:00Z',
    message: datedCommitMessage(`memory_write ${creditedPath}`, FIXTURE_DATE),
    paths: [creditedPath],
    ...over,
  }
}

/** PlainCommit builds a MemoryGitCommit with any other subject: no path credit. */
function plainCommit(message: string, paths: string[] = [], hash = 'plain'): MemoryGitCommit {
  return { hash, date: '2026-11-13T00:00:00Z', message, paths }
}

/** CommitsNaming repeats one-path write commits, for window-math fixtures. */
function commitsNaming(churnedPath: string, times: number): MemoryGitCommit[] {
  return Array.from({ length: times }, (_, index) =>
    writeCommit(churnedPath, { hash: `${churnedPath}-${index}` }),
  )
}

describe('commitCreditPaths', () => {
  it('returns the subject-named path', () => {
    expect(commitCreditPaths(writeCommit('topic.md'))).toEqual(['topic.md'])
  })

  it('names the whole segment between the marker and the trailing date, spaces included', () => {
    expect(commitCreditPaths(writeCommit('TaskNotes/Start Here.md'))).toEqual([
      'TaskNotes/Start Here.md',
    ])
  })

  it('returns nothing for a dream or initial commit subject', () => {
    expect(commitCreditPaths(plainCommit(datedCommitMessage('dream', FIXTURE_DATE), ['a.md']))).toEqual([])
    expect(commitCreditPaths(plainCommit(INITIAL_COMMIT_MESSAGE, ['a.md']))).toEqual([])
  })

  it('returns nothing for a write subject without the trailing date token', () => {
    expect(commitCreditPaths(plainCommit(`${COMMIT_MESSAGE_PREFIX} memory_write a.md`, ['a.md']))).toEqual([])
  })

  it('returns nothing unless the marker is the subject start', () => {
    // The dream pass may name memory_write inside its own subject text; the
    // marker only counts where datedCommitMessage composes it.
    const message = datedCommitMessage('dream notes memory_write a.md', FIXTURE_DATE)
    expect(commitCreditPaths(plainCommit(message, ['a.md']))).toEqual([])
  })

  it('returns nothing when the subject names no path', () => {
    const message = datedCommitMessage('memory_write ', FIXTURE_DATE)
    expect(commitCreditPaths(plainCommit(message))).toEqual([])
  })

  it('names a path the commit never touched', () => {
    // The subject answers which note the commit recorded; churnByPath
    // credits it, and these unit pins show the touched list is never read.
    expect(commitCreditPaths(writeCommit('ghost.md', { paths: ['other.md'] }))).toEqual(['ghost.md'])
  })
})

describe('churnByPath', () => {
  it('maps each credited path to its share of the window, first-appearance first', () => {
    const commits = [
      writeCommit('a.md', { hash: 'c1', paths: ['a.md', 'b.md'] }),
      writeCommit('b.md', { hash: 'c2' }),
      writeCommit('a.md', { hash: 'c3' }),
      writeCommit('c.md', { hash: 'c4' }),
    ]
    // Window 4: a.md named in 2 commits, b.md and c.md in 1 each; the order
    // follows first appearance scanning the window from the newest commit.
    // b.md riding c1's dirt adds nothing to its share.
    expect(churnByPath(commits, 4)).toEqual(
      new Map([
        ['a.md', 0.5],
        ['b.md', 0.25],
        ['c.md', 0.25],
      ]),
    )
    expect([...churnByPath(commits, 4).keys()]).toEqual(['a.md', 'b.md', 'c.md'])
  })

  it('measures the share against the window: 15 of 40 is 0.375', () => {
    const commits = [...commitsNaming('hot.md', 15), ...commitsNaming('other.md', 25)]
    // The default-sized window of 40 covers the whole log.
    expect(churnByPath(commits, 40)).toEqual(
      new Map([
        ['hot.md', 0.375],
        ['other.md', 0.625],
      ]),
    )
  })

  it('clamps the window and measures a young store against its own history', () => {
    const commits = [writeCommit('a.md', { hash: 'new' }), writeCommit('a.md', { hash: 'old' })]
    // The default window is 40; the two-commit log is the denominator.
    expect(DEFAULT_CHURN_WINDOW_COMMITS).toBe(40)
    expect(churnByPath(commits)).toEqual(new Map([['a.md', 1]]))
  })

  it('ignores commits outside the window and credits the named path only', () => {
    const commits = [
      writeCommit('fresh.md', { hash: 'new', paths: ['fresh.md', 'stale.md'] }),
      writeCommit('old.md', { hash: 'old' }),
    ]
    // Window 1: only the newest commit counts, and stale.md, which only
    // rode its dirt, earns no entry at all.
    expect(churnByPath(commits, 1)).toEqual(new Map([['fresh.md', 1]]))
  })

  it('credits the sweep dirt of a real store: named writes only, all commits in the denominator', () => {
    // Reproduces one day's sweep dirt: c1 writes noteA.md while carrying
    // noteB.md and noteC.md read-bump dirt; c2 and c3 write other notes
    // while touching noteB.md again; c5 is a dream pass and c6 the initial
    // commit, each touching whole shelves of notes.
    const commits = [
      writeCommit('noteA.md', { hash: 'c1', paths: ['noteA.md', 'noteB.md', 'noteC.md'] }),
      writeCommit('noteD.md', { hash: 'c2', paths: ['noteD.md', 'noteB.md'] }),
      writeCommit('noteE.md', { hash: 'c3', paths: ['noteE.md', 'noteB.md'] }),
      writeCommit('noteF.md', { hash: 'c4' }),
      plainCommit(datedCommitMessage('dream', FIXTURE_DATE), ['noteG.md', 'noteH.md'], 'c5'),
      plainCommit(INITIAL_COMMIT_MESSAGE, ['noteA.md'], 'c6'),
    ]
    // A 6-commit log is the denominator. noteA.md keeps the 1/6 its named
    // write earned before the fix; noteB.md and noteC.md rode dirt only and
    // answer no entry; the dream and initial subjects keep window slots
    // while crediting no path, so no fraction reaches 2/6 or higher.
    const churn = churnByPath(commits, 40)
    expect(churn.get('noteA.md')).toBe(1 / 6)
    expect(churn.has('noteB.md')).toBe(false)
    expect(churn.has('noteC.md')).toBe(false)
    expect(churn.has('noteG.md')).toBe(false)
    expect(churn.has('noteH.md')).toBe(false)
    expect(churn.get('noteD.md')).toBe(1 / 6)
    expect([...churn.values()].every((fraction) => fraction <= 1 / 6)).toBe(true)
  })

  it('credits a subject-named path the commit did not touch', () => {
    const commits = [writeCommit('ghost.md', { paths: ['other.md'] })]
    // churn asks "which note did this commit record", so the touched list
    // cannot veto the named path.
    expect(churnByPath(commits)).toEqual(new Map([['ghost.md', 1]]))
  })

  it('counts every window commit in the denominator: one write among two commits is 0.5', () => {
    const commits = [
      writeCommit('a.md', { hash: 'c1' }),
      plainCommit(datedCommitMessage('dream', FIXTURE_DATE), ['x.md'], 'c2'),
    ]
    expect(churnByPath(commits, 40)).toEqual(new Map([['a.md', 0.5]]))
  })

  it('returns an empty map for an empty log', () => {
    expect(churnByPath([])).toEqual(new Map())
  })
})

describe('churnStressors', () => {
  it('returns nothing for an empty log', () => {
    expect(churnStressors([])).toEqual([])
  })

  it('applies the named defaults', () => {
    const commits = [
      ...commitsNaming('hot.md', 30),
      writeCommit('half.md', { hash: 'half' }),
      plainCommit(datedCommitMessage('dream', FIXTURE_DATE), ['any.md'], 'dream'),
      plainCommit(INITIAL_COMMIT_MESSAGE, ['any.md'], 'initial'),
      ...commitsNaming('filler.md', 11),
      ...commitsNaming('old.md', 2),
    ]
    // Default window 40 clamps the 46-commit log to its newest 40: the
    // old.md pair sits outside it. One named path per commit means only
    // hot.md can clear the default 50% bar (30 of 40).
    expect(DEFAULT_CHURN_THRESHOLD_PERCENT).toBe(50)
    expect(churnStressors(commits)).toEqual(['hot.md'])
  })

  it('treats a path at the bar as not a stressor', () => {
    const commits = [...commitsNaming('half.md', 4), ...commitsNaming('other.md', 4)]
    // The 8-commit log is the denominator (the default window of 40
    // covers it) and the bar is 50%: half.md ties at exactly 4 of 8 and
    // "more than" excludes it.
    expect(churnStressors(commits)).toEqual([])
  })

  it('honors an explicit window and fraction threshold', () => {
    const commits = [
      writeCommit('a.md', { hash: 'c1' }),
      writeCommit('a.md', { hash: 'c2' }),
      writeCommit('a.md', { hash: 'c3' }),
      writeCommit('b.md', { hash: 'c4' }),
    ]
    expect(churnStressors(commits, { windowCommits: 3, threshold: 0.5 })).toEqual(['a.md'])
  })

  it('defaults the threshold when unnamed and never reads the touched paths', () => {
    const commits = [
      writeCommit('dup.md', { hash: 'c1', paths: ['dup.md', 'dup.md'] }),
      writeCommit('other.md', { hash: 'c2' }),
    ]
    // dup.md's subject names it once; its repeated touched path adds
    // nothing: with window 2 the bar is 1.0 and neither path clears it.
    expect(churnStressors(commits, { windowCommits: 2 })).toEqual([])
  })

  it('is exactly churnByPath filtered through the threshold, at its edge', () => {
    const commits = [
      writeCommit('hot.md', { hash: 'c1' }),
      writeCommit('edge.md', { hash: 'c2' }),
      writeCommit('cold.md', { hash: 'c3' }),
      writeCommit('cold.md', { hash: 'c4' }),
    ]
    // churnStressors must stay a pure filter over the one churn formula,
    // including a path sitting exactly at the bar (edge.md at 0.25 of 4,
    // pinned below).
    for (const windowCommits of [1, 2, 3, 4, 40]) {
      for (const threshold of [0, 0.25, 0.5, 0.75, 1]) {
        const expected = [...churnByPath(commits, windowCommits)]
          .filter(([, fraction]) => fraction > threshold)
          .map(([churnedPath]) => churnedPath)
        expect(churnStressors(commits, { windowCommits, threshold })).toEqual(expected)
      }
    }
    // A path at exactly the bar is excluded, and above it included: window 4
    // has cold.md alone above the bar (0.5); edge.md ties it at 0.25 there.
    expect(churnStressors(commits, { windowCommits: 4, threshold: 0.25 })).toEqual(['cold.md'])
    expect(churnStressors(commits, { windowCommits: 4, threshold: 0.5 })).toEqual([])
  })
})

describe('churnThresholdFraction', () => {
  it('divides the whole percent by 100 as the conversion single home', () => {
    expect(churnThresholdFraction(50)).toBe(0.5)
    expect(churnThresholdFraction(75)).toBe(0.75)
    expect(churnThresholdFraction(1)).toBe(0.01)
    // The constants agree: the unnamed stressor default is this same math.
    expect(churnThresholdFraction(DEFAULT_CHURN_THRESHOLD_PERCENT)).toBe(0.5)
  })

  it('carries a config percent to the same answers as the unnamed default', () => {
    const commits = [...commitsNaming('a.md', 5), ...commitsNaming('b.md', 3)]
    // Consumers pass the resolved git.churnThresholdPercent percent through
    // the helper; at the default 50 that must equal the unnamed bar.
    const viaConfig = churnStressors(commits, {
      windowCommits: DEFAULT_CHURN_WINDOW_COMMITS,
      threshold: churnThresholdFraction(DEFAULT_CHURN_THRESHOLD_PERCENT),
    })
    expect(viaConfig).toEqual(churnStressors(commits))
    expect(viaConfig).toEqual(['a.md'])
  })
})

describe('core barrel', () => {
  it('re-exports the churn math and its defaults from the package root', () => {
    expect(core.churnByPath).toBe(churnByPath)
    expect(core.churnStressors).toBe(churnStressors)
    expect(core.churnThresholdFraction).toBe(churnThresholdFraction)
    expect(core.commitCreditPaths).toBe(commitCreditPaths)
    expect(core.DEFAULT_CHURN_WINDOW_COMMITS).toBe(DEFAULT_CHURN_WINDOW_COMMITS)
    expect(core.DEFAULT_CHURN_THRESHOLD_PERCENT).toBe(DEFAULT_CHURN_THRESHOLD_PERCENT)
  })
})

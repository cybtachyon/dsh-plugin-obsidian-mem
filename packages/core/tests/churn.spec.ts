import { describe, expect, it } from 'vitest'
import * as core from '../src/index.ts'
import type { MemoryGitCommit } from '../src/memory-git.ts'
import { COMMIT_MESSAGE_PREFIX, datedCommitMessage, INITIAL_COMMIT_MESSAGE } from '../src/memory-git.ts'
import {
  churnByPath,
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

  it('returns nothing for a read_stats commit subject', () => {
    // TASK-020: the read-bump commit names the note it dirtied, but the
    // subject carries no memory_write marker, so it can never credit.
    const message = datedCommitMessage('read_stats topic.md', FIXTURE_DATE)
    expect(commitCreditPaths(plainCommit(message, ['topic.md']))).toEqual([])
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

  it('holds a window slot for a read_stats commit while crediting no path', () => {
    // TASK-020: repeat reads add read_stats commits to the history; each
    // one joins the denominator and earns no entry, diluting a churn-heavy
    // note exactly like a dream commit does.
    const commits = [
      writeCommit('a.md', { hash: 'c1' }),
      plainCommit(datedCommitMessage('read_stats a.md', FIXTURE_DATE), ['a.md'], 'r1'),
    ]
    expect(churnByPath(commits, 40)).toEqual(new Map([['a.md', 0.5]]))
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

describe('churn defaults', () => {
  it('pins the advisory percent default (dream prompt guidance, config seed)', () => {
    // TASK-007: no core code thresholds against this figure; the dream
    // Step 4 prompt and the git.* config default are its only consumers.
    expect(DEFAULT_CHURN_THRESHOLD_PERCENT).toBe(50)
  })
})

describe('core barrel', () => {
  it('re-exports the churn math and its defaults from the package root', () => {
    expect(core.churnByPath).toBe(churnByPath)
    expect(core.commitCreditPaths).toBe(commitCreditPaths)
    expect(core.DEFAULT_CHURN_WINDOW_COMMITS).toBe(DEFAULT_CHURN_WINDOW_COMMITS)
    expect(core.DEFAULT_CHURN_THRESHOLD_PERCENT).toBe(DEFAULT_CHURN_THRESHOLD_PERCENT)
  })
})

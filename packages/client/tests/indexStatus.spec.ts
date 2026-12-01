/**
 * The Index status section's budget meters, driven through the react shim
 * with a fresh recording fake and no primitives seed (plain 'span'/'div'
 * types). The recording fake records function-component JSX as unrendered
 * elements, so a spec reads the wiring off the BudgetMeter props (the meter
 * elements carry the status payload's live budgetUsage indexes, no audit
 * report anywhere since TASK-012 retired the audit-echo hand-off) and
 * renders each meter through the component for its markup. The Budget B
 * caption clauses are pinned against the service audit's shipped window
 * constants, and the tail names the TASK-006 multi-root fact (every depth-0
 * root registration zeroes the summed counter). The inactive lazy-start hint
 * (TASK-004) is pinned the same way, read off the recorded RowHint element.
 * @module dsh-plugin-obsidian-mem/client/tests/indexStatus
 */

import { beforeEach, describe, expect, it } from 'vitest'

import { DEFAULT_BUDGETS } from '../../service/lib/index.js'
import type { GlobalMemoryIndex } from '../../service/lib/index.js'
import { BUDGET_CYCLE_RESET, BUDGET_CYCLE_WINDOW } from '../../service/lib/audit.js'
import type { StatusPayload } from '../src/api.ts'
import { RowHint } from '../src/cardRoot.tsx'
import { formatCount } from '../src/format.ts'
import { setPrimitivesModule } from '../src/primitives.tsx'
import { setReactModule } from '../src/react.ts'
import { BudgetMeter, IndexStatusSection } from '../src/sections/indexStatus.tsx'
import { descendants, fakeReact, type Element } from './testkit.ts'

type MeterProps = Parameters<typeof BudgetMeter>[0]

function meter(budgetTokens: number, usedTokens: number): GlobalMemoryIndex {
  return {
    budgetTokens,
    usedTokens,
    remainingTokens: Math.max(0, budgetTokens - usedTokens),
    overBudget: usedTokens > budgetTokens,
  }
}

/** StatusFixture is a complete status answer at rest; overrides vary one surface. */
function statusFixture(overrides: Partial<StatusPayload> = {}): StatusPayload {
  return {
    state: 'ready',
    notice: null,
    noticeActive: false,
    defaultVaultPath: '/home/test/vault',
    vaults: [],
    vectorDim: 384,
    model: { id: 'Xenova/multilingual-e5-small', dtype: 'int8' },
    milvus: {
      mode: 'spawn',
      address: null,
      dbPath: '/home/test/.dsh/obsidian-mem-db',
      version: '3.2.2',
      degraded: false,
      error: null,
      readinessTimeoutMs: 600_000,
    },
    indexer: { indexed: 12, pending: 0, errors: 0, llmErrors: 0 },
    budgets: { ...DEFAULT_BUDGETS },
    budgetUsage: {
      recallSpend: meter(40_000, 12_000),
      turnStart: meter(2_860, 1_430),
    },
    dreaming: { schedules: [], model: '', nearDuplicateThreshold: 0.9 },
    dream: { state: 'idle', blocked: null, lastDreamAt: null, lastRun: null },
    ...overrides,
  }
}

/** Render renders the section with fresh initial state and returns its tree. */
function render(status: StatusPayload): Element {
  // A fresh fake per render: the section keeps no host state of its own.
  setReactModule(fakeReact().react)
  setPrimitivesModule(null)
  return IndexStatusSection({ status }) as unknown as Element
}

/** Meters returns the section's BudgetMeter elements in render order. */
function meters(root: unknown): Element[] {
  return descendants(root).filter((element) => element.type === BudgetMeter)
}

/** Markup renders one recorded meter element through the component itself. */
function markup(meterElement: Element): Element {
  return BudgetMeter(meterElement.props as MeterProps) as unknown as Element
}

function textsOf(root: unknown, type: string): unknown[] {
  return descendants(root)
    .filter((element) => element.type === type)
    .map((element) => element.children[0])
}

/** HintTexts returns the RowHint texts recorded in a render tree (RowHint stays an unrendered element under the recording fake). */
function hintTexts(root: unknown): string[] {
  return descendants(root)
    .filter((element) => element.type === RowHint)
    .map((element) => String(element.props['text']))
}

function track(root: unknown): Element {
  const found = descendants(root).find((element) => element.props['role'] === 'progressbar')
  expect(found, 'meter track').toBeDefined()
  return found!
}

function fillBackground(root: unknown): string {
  const style = (track(root).children[0] as Element).props['style'] as Record<string, unknown>
  return String(style['background'])
}

beforeEach(() => {
  // The shim throws until a fake react is wired; null primitives keep the
  // native fallback renderers (plain 'span' / 'div' types) assertable.
  setReactModule(fakeReact().react)
  setPrimitivesModule(null)
})

describe('budget meters wire to the live status alone', () => {
  it('carries one meter per budgetUsage index, recall spend first', () => {
    const status = statusFixture()
    const [recallSpend, turnStart] = meters(render(status))
    expect([recallSpend?.props['label'], turnStart?.props['label']])
      .toEqual(['Recall spend', 'Turn-start memory'])
    // The props ARE the payload's live indexes: no audit report is involved.
    expect(recallSpend?.props['index']).toBe(status.budgetUsage.recallSpend)
    expect(turnStart?.props['index']).toBe(status.budgetUsage.turnStart)
  })

  it('draws each meter as a percent track over its used / budget reading', () => {
    const [recallSpend, turnStart] = meters(render(statusFixture()))
    expect(track(markup(recallSpend!)).props['aria-valuenow']).toBe(30)
    expect(textsOf(markup(recallSpend!), 'span')).toContain('12,000 / 40,000 tokens')
    expect(track(markup(turnStart!)).props['aria-valuenow']).toBe(50)
    expect(textsOf(markup(turnStart!), 'span')).toContain('1,430 / 2,860 tokens')
    // The retired audit-echo pre-audit hint copy is gone with the lastBudget prop.
    expect(textsOf(render(statusFixture()), 'span'))
      .not.toContain('Global memory')
    expect(descendants(render(statusFixture())).some(
      (element) => String(element.props['text'] ?? '').includes('Run an audit below to measure'),
    )).toBe(false)
  })

  it('fills the over-budget meter with the error token and the rest with the accent', () => {
    const [recallSpend, turnStart] = meters(render(statusFixture({
      budgetUsage: {
        recallSpend: meter(40_000, 12_000),
        turnStart: meter(2_860, 3_000),
      },
    })))
    expect(fillBackground(markup(recallSpend!))).toContain('alias-accent')
    expect(fillBackground(markup(turnStart!))).toContain('alias-label-error')
  })
})

describe('meter window captions', () => {
  it('names Budget A window as dream-or-restart', () => {
    const [recallSpend] = meters(render(statusFixture()))
    expect(recallSpend?.props['caption'])
      .toBe('all recall paths, since the last successful dream or host restart')
    expect(textsOf(markup(recallSpend!), 'div')).toContain(recallSpend?.props['caption'])
  })

  it('names Budget B cycle clauses and the multi-root caveat', () => {
    const [, turnStart] = meters(render(statusFixture()))
    const caption = String(turnStart?.props['caption'])
    expect(caption).toContain(BUDGET_CYCLE_WINDOW)
    expect(caption).toContain(BUDGET_CYCLE_RESET)
    expect(caption).toContain('since the last root session registered')
  })
})

// The configured-caps summary line (2a978a3 finding c): every token cap the
// knob set carries is listed, the Budget A recall-spend cap included.
describe('Budgets summary line', () => {
  it('names every configured token cap including the recall spend knob', () => {
    expect(textsOf(render(statusFixture()), 'span')).toContain(
      `turn recall ${formatCount(DEFAULT_BUDGETS.turnStartRecallTokens)} t · `
      + `global ${formatCount(DEFAULT_BUDGETS.globalMemoryTokens)} t · `
      + `recall spend ${formatCount(DEFAULT_BUDGETS.recallSpendTokens)} t · `
      + `topK ${String(DEFAULT_BUDGETS.searchTopK)}`,
    )
  })
})

// The lazy-start explanation (PLAN-restart-vaults TASK-004, questionnaire
// answer 1): the badge stays `inactive` until the first memory use, and the
// hint line says so under the Indexer row, naming the restart fact. It shows
// for `inactive` with a healthy Milvus only; the degraded banner already
// carries its own explanation.
describe('inactive lazy-start hint', () => {
  const INACTIVE_HINT = 'Index idle: it starts on the first memory use. '
    + 'A restart leaves vaults registered and the index idle; nothing is lost.'

  it('explains the idle index for the inactive state', () => {
    expect(hintTexts(render(statusFixture({ state: 'inactive', indexer: null }))))
      .toContain(INACTIVE_HINT)
  })

  it('stays out of ready, provisioning, degraded, and a degraded Milvus', () => {
    expect(hintTexts(render(statusFixture()))).not.toContain(INACTIVE_HINT)
    expect(hintTexts(render(statusFixture({ state: 'provisioning', indexer: null }))))
      .not.toContain(INACTIVE_HINT)
    expect(hintTexts(render(statusFixture({ state: 'degraded', indexer: null }))))
      .not.toContain(INACTIVE_HINT)
    expect(hintTexts(render(statusFixture({
      state: 'inactive',
      indexer: null,
      milvus: { ...statusFixture().milvus, degraded: true, error: 'milvus died' },
    })))).not.toContain(INACTIVE_HINT)
  })
})

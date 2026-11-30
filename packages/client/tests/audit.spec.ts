/**
 * The Audit section's over-budget callout, driven through the react shim
 * with a recording fetch stub and no primitives seed (native button
 * fallback): the callout appears only when the report's budget is over, and
 * it names Budget B's window with the clauses the service audit ships
 * (fe6dddb finding b: the bare "over budget" line stated no window). The
 * callout never leaves the section any more: the AUDIT-echo meter hand-off
 * to the Index section was retired with the live meters (TASK-012).
 * @module dsh-plugin-obsidian-mem/client/tests/audit
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AuditReport, GlobalBudgetReport } from '../../service/lib/audit.js'
import { BUDGET_CYCLE_RESET, BUDGET_CYCLE_WINDOW } from '../../service/lib/audit.js'
import { setPrimitivesModule } from '../src/primitives.tsx'
import { setReactModule } from '../src/react.ts'
import { AuditSection } from '../src/sections/audit.tsx'
import { descendants, fakeReact, type Element, type FakeReact } from './testkit.ts'

// liveFake holds the mounted fake so afterEach can run its effect cleanups.
let liveFake: FakeReact | null = null

afterEach(() => {
  liveFake?.dispose()
  liveFake = null
  vi.unstubAllGlobals()
})

/** Render wires the fake react once per pass and renders the section. */
function renderPass(fake: FakeReact): Element {
  setReactModule(fake.react)
  setPrimitivesModule(null)
  fake.begin()
  return AuditSection() as unknown as Element
}

/** ReportFixture is a complete audit answer; only the budget block matters here. */
function reportFixture(budget: Partial<GlobalBudgetReport> = {}): AuditReport {
  return {
    ok: true,
    generatedAt: 1_700_000_000_000,
    view: 'full',
    limit: 50,
    issues: [],
    stats: {
      vaultCount: 1,
      sharedVaultCount: 1,
      noteCount: 4,
      archivedCount: 0,
      totalBytes: 4096,
      vaultUsage: [],
      oversizedNotes: [],
      hugeNotReadNotes: [],
      malformedNotes: [],
      indexer: null,
      collectionCount: 4,
      expectedChunks: null,
      lastDreamAt: null,
      dreamingSchedules: 0,
      git: [],
    },
    rows: [],
    totalRows: 0,
    budget: {
      budgetTokens: 2_860,
      usedTokens: 3_000,
      measured: true,
      overBudget: true,
      globalNoteCount: 2,
      globalNotePaths: ['/home/test/vault/GLOBAL.md'],
      compactableGlobalNotePaths: [],
      ...budget,
    },
  }
}

/** StubAudit answers GET /obsidian-mem/audit with one canned report. */
function stubAudit(report: AuditReport): void {
  vi.stubGlobal('fetch', () => Promise.resolve({
    status: 200,
    ok: true,
    json: () => Promise.resolve({ report }),
  } as Response))
}

/** flush drains the stubbed fetch promise and its .then chain. */
function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

function buttonByLabel(root: unknown, label: string): Element {
  const found = descendants(root).find(
    (element) => element.type === 'button' && element.children[0] === label,
  )
  expect(found, `button "${label}"`).toBeDefined()
  return found!
}

function bannerTexts(root: unknown): unknown[] {
  // The banner copy lands in a styled div; the section's other divs are the
  // row wrappers, whose first children are elements, not the sentence.
  return descendants(root)
    .filter((element) => element.type === 'div' && typeof element.children[0] === 'string')
    .map((element) => element.children[0])
}

/** runAudit mounts, clicks the run button, and returns a re-render thunk. */
async function runAudit(report: AuditReport): Promise<() => Element> {
  stubAudit(report)
  const fake = fakeReact()
  liveFake = fake
  renderPass(fake)
  const clickTarget = buttonByLabel(renderPass(fake), 'Run audit')
  ;(clickTarget.props['onClick'] as () => void)()
  await flush()
  return () => renderPass(fake)
}

beforeEach(() => {
  setReactModule(fakeReact().react)
  setPrimitivesModule(null)
})

describe('over-budget callout', () => {
  it('names the cycle window when the report is over budget', async () => {
    const render = await runAudit(reportFixture())
    const banner = bannerTexts(render()).find((text) => String(text).includes('over budget'))
    expect(banner, 'over-budget banner').toBeDefined()
    expect(String(banner)).toContain('3,000 of 2,860 tokens injected by turn start')
    expect(String(banner)).toContain(BUDGET_CYCLE_WINDOW)
    expect(String(banner)).toContain(BUDGET_CYCLE_RESET)
  })

  it('stays silent while the report is within budget', async () => {
    const render = await runAudit(reportFixture({
      overBudget: false,
      usedTokens: 1_430,
    }))
    expect(bannerTexts(render()).some((text) => String(text).includes('over budget'))).toBe(false)
  })
})

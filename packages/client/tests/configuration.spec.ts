/**
 * The Configuration section driven through the react shim with a recording
 * fetch stub and no primitives seed (native fallbacks everywhere): the GET
 * answer seeds the drafts, overridden knobs carry the "custom" badge, the
 * blank-field rules hold (a blank number sends nothing; a blanked custom
 * text field unsets its override), the keyword-LLM rows gate on the toggle,
 * the git toggle seeds from the resolved config, reset is two-step and
 * DELETEs, and restartPending renders the chip plus the banner. The fake
 * react runs effects with the real one's dependency comparison, so the
 * mount fetch stays a one-shot and the toast timer is reachable through
 * the effect cleanup on dispose.
 * @module dsh-plugin-obsidian-mem/client/tests/configuration
 */

import { afterEach, describe, expect, it, vi } from 'vitest'

import { DEFAULT_CHURN_THRESHOLD_PERCENT, DEFAULT_CHURN_WINDOW_COMMITS, DEFAULT_MODEL_ID, VECTOR_DIM_DEFAULT, dbDir, modelCacheDir } from '../../core/lib/index.js'
import type {
  CardEditableConfig,
  CardSettingsGetView,
} from '../../service/lib/index.js'
import { CARD_SETTINGS_KEYS, DEFAULT_BUDGETS, DEFAULT_LLM_TIMEOUT_MS } from '../../service/lib/index.js'
import { BUDGET_CYCLE_RESET } from '../../service/lib/audit.js'
import type { CardSettingsGetPayload } from '../src/api.ts'
import { setPrimitivesModule } from '../src/primitives.tsx'
import { setReactModule } from '../src/react.ts'
import {
  buildSettingsPatch,
  CONFIG_FIELDS,
  ConfigurationSection,
  type ConfigFieldDraft,
} from '../src/sections/configuration.tsx'
import { descendants, fakeReact, type Element, type FakeReact } from './testkit.ts'

// liveFake holds the mounted fake so afterEach can run its effect cleanups
// (a mounted component with a visible toast owns a 4 s timer).
let liveFake: FakeReact | null = null

afterEach(() => {
  liveFake?.dispose()
  liveFake = null
  vi.unstubAllGlobals()
})

/** renderPass wires the fake react, drops the primitives seed, and renders once. */
function renderPass(fake: FakeReact): Element {
  setReactModule(fake.react)
  setPrimitivesModule(null)
  fake.begin()
  return ConfigurationSection() as unknown as Element
}

interface Answer {
  status: number
  body: unknown
}

interface RecordedCall {
  method: string
  url: string
  body: unknown
}

/** StubSettings answers the three settings routes from canned replies and records every call. */
function stubSettings(answers: { get: Answer, post?: Answer, del?: Answer }): RecordedCall[] {
  const calls: RecordedCall[] = []
  vi.stubGlobal('fetch', (input: unknown, init?: RequestInit) => {
    const method = String(init?.method ?? 'GET')
    calls.push({
      method,
      url: String(input),
      body: typeof init?.body === 'string' ? JSON.parse(init.body) as unknown : undefined,
    })
    const answer = method === 'POST'
      ? answers.post ?? { status: 200, body: view() }
      : method === 'DELETE'
        ? answers.del ?? { status: 200, body: view() }
        : answers.get
    return Promise.resolve({
      status: answer.status,
      ok: answer.status >= 200 && answer.status < 300,
      json: () => Promise.resolve(answer.body),
    } as Response)
  })
  return calls
}

/** Mount renders once, drains the GET promise chain, and hands back a re-render thunk. */
async function mount(answers: { get: Answer, post?: Answer, del?: Answer }): Promise<{
  calls: RecordedCall[]
  render: () => Element
}> {
  const calls = stubSettings(answers)
  const fake = fakeReact()
  liveFake = fake
  renderPass(fake)
  await flush()
  return { calls, render: () => renderPass(fake) }
}

/** flush drains the stubbed fetch promises and their .then chains. */
function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

function inputByTitle(root: unknown, title: string): Element {
  const found = descendants(root).find(
    (element) => element.type === 'input' && element.props['title'] === title,
  )
  expect(found, `input titled "${title}"`).toBeDefined()
  return found!
}

function selectByLabel(root: unknown, label: string): Element {
  const found = descendants(root).find(
    (element) => element.type === 'select' && element.props['aria-label'] === label,
  )
  expect(found, `select labeled "${label}"`).toBeDefined()
  return found!
}

function buttonByLabel(root: unknown, label: string): Element {
  const found = descendants(root).find(
    (element) => element.type === 'button' && element.children[0] === label,
  )
  expect(found, `button "${label}"`).toBeDefined()
  return found!
}

function divTexts(root: unknown): unknown[] {
  return descendants(root)
    .filter((element) => element.type === 'div')
    .map((element) => element.children[0])
}

function spanTexts(root: unknown): unknown[] {
  return descendants(root)
    .filter((element) => element.type === 'span')
    .map((element) => element.children[0])
}

function click(element: Element): void {
  (element.props['onClick'] as () => void)()
}

function setInput(element: Element, value: string): void {
  (element.props['onChange'] as (event: unknown) => void)({ target: { value } })
}

// FAKE_HOME is the pretend home the fixture's resolved layout paths are
// joined against; no spec asserts the literal string.
const FAKE_HOME = '/home/test'

const SETTINGS: CardEditableConfig = {
  // The card renders whatever the host resolved, so the fixture carries the
  // shipped defaults, derived from the same constants the host resolves:
  // a default move follows this fixture instead of stranding it. Placeholder
  // copy is the separate slice below (never the settings echo), and the
  // digit truth stays host-side: core constants.spec.ts and churn.spec.ts
  // plus service settings.spec.ts.
  vectorDim: VECTOR_DIM_DEFAULT,
  model: { id: DEFAULT_MODEL_ID, cacheDir: modelCacheDir(FAKE_HOME) },
  milvus: { dbPath: dbDir(FAKE_HOME) },
  budgets: { ...DEFAULT_BUDGETS },
  llm: { enabled: false, baseUrl: '', model: '', apiKeyEnv: '', timeoutMs: DEFAULT_LLM_TIMEOUT_MS },
  git: { enabled: true, churnThresholdPercent: DEFAULT_CHURN_THRESHOLD_PERCENT, churnWindowCommits: DEFAULT_CHURN_WINDOW_COMMITS },
}

// DEFAULTS_ANSWER is deliberately NOT the shipped digits (TASK-015): the
// derivation specs assert these values reach the placeholders, which proves
// the card renders from the payload and never from a baked digit.
const DEFAULTS_ANSWER: CardEditableConfig = {
  vectorDim: 128,
  model: { id: 'answer/embedder', cacheDir: '/answer/models' },
  milvus: { dbPath: '/answer/db' },
  budgets: {
    turnStartRecallTokens: 1100,
    globalMemoryTokens: 2200,
    recallSpendTokens: 33000,
    readSections: 5,
    readSectionTokens: 250,
    searchTopK: 9,
    thinkShotsPerTurn: 1,
  },
  llm: { enabled: false, baseUrl: '', model: '', apiKeyEnv: '', timeoutMs: 4500 },
  git: { enabled: false, churnThresholdPercent: 7, churnWindowCommits: 13 },
}

function view(overrides: Partial<CardSettingsGetView> = {}): CardSettingsGetPayload {
  return { settings: SETTINGS, overrides: {}, restartPending: [], defaults: DEFAULTS_ANSWER, ...overrides }
}

function ok(overrides: Partial<CardSettingsGetView> = {}): Answer {
  return { status: 200, body: view(overrides) }
}

const TOP_K_TITLE = 'Whole result count memory_search returns when the caller omits limit'
const READ_SECTIONS_TITLE = 'Whole count of the sections a Read-tool recall may inject'
const CACHE_DIR_TITLE = 'Directory transformers.js reads and downloads the model in'
const MODEL_ID_TITLE = 'ONNX model id used to embed every note'
const BASE_URL_TITLE = 'OpenAI-compatible endpoint base URL'

describe('whitelist and field table', () => {
  it('covers exactly the service CARD_SETTINGS_KEYS paths', () => {
    expect(CONFIG_FIELDS.map((field) => field.path).sort())
      .toEqual([...CARD_SETTINGS_KEYS].sort())
  })

  // TASK-015 demoted the shipped-digit placeholder pins: a default-backed
  // row carries no placeholder literal anymore (its placeholder renders
  // from the GET payload's defaults slice, asserted in the derived
  // placeholders spec below), and the digit truth lives host-side in core
  // constants.spec.ts / churn.spec.ts and service settings.spec.ts. What
  // stays pinned here is the surviving example copy, and the promise that
  // no knob row quietly regains a hand-copied digit.
  it('keeps placeholder literals only on the example rows', () => {
    const EXAMPLE_ROWS = ['llm.baseUrl', 'llm.model', 'llm.apiKeyEnv']
    const placeholder = (path: string): string | undefined =>
      CONFIG_FIELDS.find((field) => field.path === path)?.placeholder
    expect(placeholder('llm.baseUrl')).toBe('https://api.example.com/v1')
    expect(placeholder('llm.model')).toBe('gpt-4o-mini')
    expect(placeholder('llm.apiKeyEnv')).toBe('OPENAI_API_KEY')
    for (const field of CONFIG_FIELDS) {
      if (!EXAMPLE_ROWS.includes(field.path)) {
        expect(field.placeholder, field.path).toBeUndefined()
      }
    }
  })

  // The budget knob rows name their own windows (TASK-012): the B knob
  // (budgets.globalMemoryTokens) describes the turn-start channel of one
  // development cycle and ends with the service's shipped reset clause; the
  // A knob (budgets.recallSpendTokens) describes the all-paths spend ceiling
  // with the dream/restart window.
  it('names the two budget knobs with their window copy', () => {
    const turnStart = CONFIG_FIELDS.find((field) => field.path === 'budgets.globalMemoryTokens')!
    expect(turnStart).toMatchObject({
      group: 'Recall budgets',
      kind: 'number',
      label: 'Turn-start memory tokens',
    })
    expect(turnStart.tooltip).toContain('Whole token budget')
    expect(turnStart.tooltip).toContain('in one development cycle')
    expect(turnStart.tooltip).toContain('never suppresses')
    expect(turnStart.tooltip!.endsWith(BUDGET_CYCLE_RESET)).toBe(true)
    const recallSpend = CONFIG_FIELDS.find((field) => field.path === 'budgets.recallSpendTokens')!
    expect(recallSpend).toMatchObject({
      group: 'Recall budgets',
      kind: 'number',
      label: 'Recall spend tokens',
    })
    expect(recallSpend.tooltip).toBe(
      'Whole token ceiling for all recall injected across every live session until a dream run or restart zeroes the counters',
    )
  })

  // TASK-008: the host validator enforces the positiveInteger rule on all
  // seven budgets knobs; the rows' tooltips state the whole-token/whole-
  // count semantics so a card author learns the rule before applying.
  it('states whole-number semantics on every budgets row (TASK-008)', () => {
    const budgetRows = CONFIG_FIELDS.filter((field) => field.path.startsWith('budgets.'))
    expect(budgetRows).toHaveLength(7)
    for (const field of budgetRows) {
      expect(field.tooltip, field.path).toMatch(/^Whole (token|result|count)/)
    }
  })

  // The Git pane copy is requirement-locked (TASK-011, reworded by
  // TASK-007): the checkbox wording and the advisory churn figures the
  // dream Step 4 prompt carries; no tooltip claims an enforced gate.
  it('names the Git rows with the requirement copy', () => {
    const row = (path: string): unknown => CONFIG_FIELDS.find((field) => field.path === path)
    expect(row('git.enabled')).toMatchObject({
      group: 'Git',
      kind: 'toggle',
      label: 'Use Git to version shared vaults',
      tooltip: 'When on, memory_write and memory_dream commit each shared vault to git; when off, the plugin never touches git',
    })
    expect(row('git.churnThresholdPercent')).toMatchObject({
      group: 'Git',
      kind: 'number',
      label: 'Churn threshold percent',
      tooltip: 'The figure the dream Step 4 prompt passes to the dream agent as stressor guidance; nothing flags notes at this bar, the audit reports raw churn shares',
    })
    expect(row('git.churnWindowCommits')).toMatchObject({
      group: 'Git',
      kind: 'number',
      label: 'Churn window commits',
      tooltip: 'How many of the most recent commits the churn share is measured over, in the audit churn rows and the dream Step 4 prompt alike',
    })
  })

  it('gives no placeholder to the segmented controls', () => {
    for (const path of ['vectorDim', 'llm.enabled', 'git.enabled']) {
      expect(CONFIG_FIELDS.find((field) => field.path === path)?.placeholder).toBeUndefined()
    }
  })
})

// TASK-015: every default-backed row's placeholder comes from the GET
// payload's `defaults` slice. The fixture values are not the shipped
// digits, so each expectation below only holds if rendering follows the
// payload; the example rows keep their literals beside them.
describe('derived placeholders (TASK-015)', () => {
  it('renders the payload defaults slice into the knob rows, not baked digits', async () => {
    const { render } = await mount({ get: ok() })
    const placeholders = descendants(render())
      .filter((element) => element.type === 'input')
      .map((element) => element.props['placeholder'])
    expect(placeholders).toEqual(expect.arrayContaining([
      '1100', '2200', '33000', '5', '250', '9', '1', '4500', '7', '13',
      'answer/embedder', '/answer/models', '/answer/db',
    ]))
    // The example rows render their own copy, and an empty shipped default
    // (the '' llm endpoint leaves) never lands as a blank placeholder.
    expect(placeholders).toContain('https://api.example.com/v1')
    expect(placeholders).toContain('gpt-4o-mini')
    expect(placeholders).toContain('OPENAI_API_KEY')
    expect(placeholders).not.toContain('')
    // Row-level witnesses through the titles the controls carry.
    const root = render()
    expect(inputByTitle(root, TOP_K_TITLE).props['placeholder']).toBe('9')
    expect(inputByTitle(root, READ_SECTIONS_TITLE).props['placeholder']).toBe('5')
    expect(inputByTitle(root, MODEL_ID_TITLE).props['placeholder']).toBe('answer/embedder')
    expect(inputByTitle(root, CACHE_DIR_TITLE).props['placeholder']).toBe('/answer/models')
    expect(inputByTitle(root, BASE_URL_TITLE).props['placeholder']).toBe('https://api.example.com/v1')
  })
})

describe('buildSettingsPatch', () => {
  function draft(spec: Omit<ConfigFieldDraft, 'custom'> & { custom?: boolean }): ConfigFieldDraft {
    return { custom: false, ...spec }
  }

  it('sends nothing for unchanged fields and unparsable numbers', () => {
    expect(buildSettingsPatch([
      draft({ path: 'budgets.searchTopK', kind: 'number', baseline: '6', draft: '6' }),
      draft({ path: 'budgets.readSections', kind: 'number', baseline: '2', draft: 'abc' }),
    ])).toEqual({ set: {}, unset: [] })
  })

  it('parses widths, budgets, toggles, and text into the nested set', () => {
    // A baseline only gates the unchanged short-circuit, so these baseline
    // strings are inert inputs and copy no shipped default.
    expect(buildSettingsPatch([
      draft({ path: 'vectorDim', kind: 'dim', baseline: '384', draft: '256' }),
      draft({ path: 'budgets.globalMemoryTokens', kind: 'number', baseline: '1500', draft: ' 2000 ' }),
      draft({ path: 'llm.enabled', kind: 'toggle', baseline: 'off', draft: 'on' }),
      draft({ path: 'llm.apiKeyEnv', kind: 'text', baseline: '', draft: ' MY_KEY ' }),
      draft({ path: 'git.enabled', kind: 'toggle', baseline: 'on', draft: 'off' }),
    ])).toEqual({
      set: {
        vectorDim: 256,
        budgets: { globalMemoryTokens: 2000 },
        llm: { enabled: true, apiKeyEnv: 'MY_KEY' },
        git: { enabled: false },
      },
      unset: [],
    })
  })

  it('blanks: number fields send nothing, custom text unsets, plain text sends nothing', () => {
    expect(buildSettingsPatch([
      draft({ path: 'budgets.searchTopK', kind: 'number', baseline: '6', draft: '', custom: true }),
      draft({ path: 'model.cacheDir', kind: 'text', baseline: '/x', draft: '', custom: true }),
      draft({ path: 'llm.baseUrl', kind: 'text', baseline: 'https://x', draft: '', custom: false }),
    ])).toEqual({ set: {}, unset: ['model.cacheDir'] })
  })
})

describe('seeded rendering', () => {
  it('shows the loading hint before the GET lands and the error banner after a failed one', async () => {
    stubSettings({ get: { status: 500, body: { error: { code: '', message: 'settings route exploded' } } } })
    const fake = fakeReact()
    liveFake = fake
    const loading = renderPass(fake)
    expect(divTexts(loading)).not.toContain('Retrieval')
    expect(descendants(loading).some(
      (element) => element.props['text'] === 'Loading configuration\u2026',
    )).toBe(true)
    await flush()
    const failed = renderPass(fake)
    expect(divTexts(failed)).toContain('settings route exploded')
  })

  it('seeds controls from the settings answer and badges overridden knobs', async () => {
    const { render } = await mount({
      get: ok({
        settings: { ...SETTINGS, model: { ...SETTINGS.model, id: 'custom/embedder' } },
        overrides: { model: { id: 'custom/embedder' } },
      }),
    })
    const root = render()
    expect(inputByTitle(root, MODEL_ID_TITLE).props['value']).toBe('custom/embedder')
    expect(selectByLabel(root, 'Vector width').props['value']).toBe(String(SETTINGS.vectorDim))
    expect(spanTexts(root)).toContain('custom')
    expect(divTexts(root)).toContain('Retrieval')
    expect(divTexts(root)).toContain(
      'Lossy widths trade recall for speed; changes force a full re-index.',
    )
    expect(spanTexts(root)).not.toContain('restart to apply')
    // Apply starts gated: nothing is dirty yet.
    expect(buttonByLabel(root, 'Apply changes').props['disabled']).toBe(true)
  })

  it('gates the keyword-LLM rows on the enabled toggle', async () => {
    const { render } = await mount({ get: ok() })
    expect(inputByTitle(render(), BASE_URL_TITLE).props['disabled']).toBe(true)
    setInput(selectByLabel(render(), 'Keyword LLM'), 'on')
    const root = render()
    expect(inputByTitle(root, BASE_URL_TITLE).props['disabled']).toBe(false)
    // The toggle flip alone is dirty: Apply unlocks.
    expect(buttonByLabel(root, 'Apply changes').props['disabled']).toBe(false)
  })

  it('seeds the git toggle from the resolved config (on in an unmodified install)', async () => {
    const { render } = await mount({ get: ok() })
    const root = render()
    expect(divTexts(root)).toContain('Git')
    expect(selectByLabel(root, 'Use Git to version shared vaults').props['value']).toBe('on')
    setInput(selectByLabel(root, 'Use Git to version shared vaults'), 'off')
    // The same toggle machinery applies: an off draft unlocks Apply alone.
    expect(buttonByLabel(render(), 'Apply changes').props['disabled']).toBe(false)
  })
})

describe('apply body', () => {
  it('POSTs the dirty set plus the unset of a blanked custom field', async () => {
    const { calls, render } = await mount({
      get: ok({
        settings: { ...SETTINGS, model: { ...SETTINGS.model, cacheDir: '/custom/models' } },
        overrides: { model: { cacheDir: '/custom/models' } },
      }),
    })
    let root = render()
    setInput(inputByTitle(root, TOP_K_TITLE), '10')
    root = render()
    setInput(inputByTitle(root, CACHE_DIR_TITLE), '')
    root = render()
    click(buttonByLabel(root, 'Apply changes'))
    await flush()
    const post = calls.find((call) => call.method === 'POST')
    expect(post?.url).toBe('/obsidian-mem/settings')
    expect(post?.body).toEqual({
      set: { budgets: { searchTopK: 10 } },
      unset: ['model.cacheDir'],
    })
  })

  it('a blank number field does not send that key', async () => {
    const { calls, render } = await mount({ get: ok() })
    let root = render()
    setInput(inputByTitle(root, TOP_K_TITLE), '')
    // A blank field is not a submittable patch: Apply stays gated.
    root = render()
    expect(buttonByLabel(root, 'Apply changes').props['disabled']).toBe(true)
    setInput(inputByTitle(root, READ_SECTIONS_TITLE), '3')
    root = render()
    click(buttonByLabel(root, 'Apply changes'))
    await flush()
    const post = calls.find((call) => call.method === 'POST')
    // The blank field is skipped entirely: the budgets object carries only
    // the one edited number.
    expect(post?.body).toEqual({ set: { budgets: { readSections: 3 } } })
  })

  it('re-seeds from the fresh view and toasts on success', async () => {
    const { render } = await mount({
      get: ok(),
      post: ok({
        settings: { ...SETTINGS, budgets: { ...SETTINGS.budgets, searchTopK: 10 } },
        overrides: { budgets: { searchTopK: 10 } },
      }),
    })
    let root = render()
    setInput(inputByTitle(root, TOP_K_TITLE), '10')
    root = render()
    click(buttonByLabel(root, 'Apply changes'))
    await flush()
    root = render()
    // The draft now equals the fresh effective value: Apply is gated again,
    // and the overridden knob shows its badge without another edit.
    expect(inputByTitle(root, TOP_K_TITLE).props['value']).toBe('10')
    expect(buttonByLabel(root, 'Apply changes').props['disabled']).toBe(true)
    expect(spanTexts(root)).toContain('custom')
    // The native Toast fallback is a role="status" div carrying the copy.
    expect(divTexts(root)).toContain('Settings applied')
  })
})

describe('reset all', () => {
  it('is a two-step confirm and DELETEs with an empty JSON body', async () => {
    const { calls, render } = await mount({
      get: ok({
        settings: { ...SETTINGS, budgets: { ...SETTINGS.budgets, searchTopK: 10 } },
        overrides: { budgets: { searchTopK: 10 } },
      }),
      del: ok(),
    })
    let root = render()
    expect(spanTexts(root)).toContain('custom')
    click(buttonByLabel(root, 'Reset all to profile settings'))
    root = render()
    // Armed, not fired: the confirm stands next to Cancel, nothing left yet.
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false)
    expect(buttonByLabel(root, 'Confirm reset')).toBeDefined()
    expect(buttonByLabel(root, 'Cancel')).toBeDefined()
    click(buttonByLabel(root, 'Confirm reset'))
    await flush()
    const del = calls.find((call) => call.method === 'DELETE')
    expect(del?.url).toBe('/obsidian-mem/settings')
    expect(del?.body).toEqual({})
    // The fresh override-free view re-seeded: the badge is gone and the
    // searchTopK draft shows the row value again.
    root = render()
    expect(spanTexts(root)).not.toContain('custom')
    expect(inputByTitle(root, TOP_K_TITLE).props['value']).toBe('6')
  })

  it('Cancel disarms the confirm without a request', async () => {
    const { calls, render } = await mount({ get: ok() })
    let root = render()
    click(buttonByLabel(root, 'Reset all to profile settings'))
    root = render()
    click(buttonByLabel(root, 'Cancel'))
    root = render()
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false)
    expect(buttonByLabel(root, 'Reset all to profile settings')).toBeDefined()
  })
})

describe('restartPending', () => {
  it('renders the chip on the dbPath row and the warning banner', async () => {
    const { render } = await mount({ get: ok({ restartPending: ['milvus.dbPath'] }) })
    const root = render()
    expect(spanTexts(root)).toContain('restart to apply')
    expect(divTexts(root)).toContain('Restart the host to apply: milvus.dbPath')
  })
})

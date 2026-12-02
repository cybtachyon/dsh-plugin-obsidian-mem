import { describe, expect, it } from 'vitest'

import {
  DREAM_NEAR_DUPLICATE_THRESHOLD,
  DEFAULT_CHURN_THRESHOLD_PERCENT,
  DEFAULT_CHURN_WINDOW_COMMITS,
  DEFAULT_MODEL_ID,
  GLOBAL_MEMORY_FILE_DEFAULT,
  MILVUS_SCALAR_MAX_LENGTHS,
  VECTOR_DIM_DEFAULT,
  dbDir,
  modelCacheDir,
} from '../../core/lib/index.js'
import { hostPath } from '../../core/tests/host-path.ts'
import {
  DEFAULT_BUDGETS,
  DEFAULT_READINESS_TIMEOUT_MS,
  DEFAULT_LLM_TIMEOUT_MS,
  expandHomePath,
  resolveServiceConfig,
  UNKNOWN_CONFIG_KEYS,
  validateObsidianMemConfig,
  vaultKey,
} from '../src/config.ts'
import type {
  ConfigIssue,
  ObsidianMemConfig,
  ObsidianMemConfigValidation,
  ResolvedObsidianMemConfig,
} from '../src/config.ts'

/**
 * Config validation spec (TASK-060): the hand-rolled Standard-Schema is the
 * loud gate between a garbage row config and a running plugin. Wrong types
 * and out-of-enum values must produce issues with precise paths; unknown
 * keys must NOT throw but land on UNKNOWN_CONFIG_KEYS; a mounted `{}` is a
 * complete config. resolveServiceConfig is the only place $HOME enters.
 */

function issuesOf(result: ObsidianMemConfigValidation): readonly ConfigIssue[] {
  if (result.issues === undefined) {
    return []
  }
  return result.issues
}

function validate(value: unknown): ObsidianMemConfigValidation {
  return validateObsidianMemConfig(value)
}

/** unknownKeysOf returns the UNKNOWN_CONFIG_KEYS paths carried on a successful validation. */
function unknownKeysOf(result: ObsidianMemConfigValidation): string[] {
  if (!('value' in result)) {
    throw new Error(`unexpected config issues: ${JSON.stringify(result.issues)}`)
  }
  // The validator attaches the paths as a non-enumerable symbol property.
  return ((result.value as { [UNKNOWN_CONFIG_KEYS]?: string[] })[UNKNOWN_CONFIG_KEYS]) ?? []
}

function paths(issues: readonly ConfigIssue[]): string[] {
  return issues.map((issue) => issue.path.join('.'))
}

describe('validateObsidianMemConfig: whole-config defaults', () => {
  it.each([[undefined], [null], [{}]])(
    'resolves a mounted %s to the complete default config',
    (value) => {
      const result = validate(value)

      expect(issuesOf(result)).toEqual([])
      const config = (result as { value: ResolvedObsidianMemConfig }).value
      expect(config.vaults).toEqual([])
      expect(config.vectorDim).toBe(VECTOR_DIM_DEFAULT)
      // Whole-group pins ride toStrictEqual (the F10 sweep, same reasoning
      // as the llm pin below): toEqual ignores keys whose value is
      // undefined, so a resolved group growing a phantom leaf passes the
      // pin.
      expect(config.model).toStrictEqual({ id: DEFAULT_MODEL_ID, dtype: 'q8', cacheDir: '' })
      expect(config.milvus).toStrictEqual({
        mode: 'spawn',
        address: '',
        dbPath: '',
        readinessTimeoutMs: DEFAULT_READINESS_TIMEOUT_MS,
        uvxPath: '',
      })
      // toStrictEqual, not toEqual: vitest's toEqual ignores a comparison
      // value that is undefined, so a broken DEFAULT_LLM_TIMEOUT_MS binding
      // would silently drop the timeoutMs check here.
      expect(config.llm).toStrictEqual({
        enabled: false,
        baseUrl: '',
        model: '',
        apiKeyEnv: '',
        timeoutMs: DEFAULT_LLM_TIMEOUT_MS,
      })
      expect(config.dreaming.nearDuplicateThreshold).toBe(DREAM_NEAR_DUPLICATE_THRESHOLD)
      expect(config.dreaming.schedules).toEqual([])
      // The core churn constants are these config defaults (TASK-003/Q4).
      expect(config.git).toStrictEqual({
        enabled: true,
        churnThresholdPercent: DEFAULT_CHURN_THRESHOLD_PERCENT,
        churnWindowCommits: DEFAULT_CHURN_WINDOW_COMMITS,
      })
    },
  )

  it('collects unknown keys without failing, at every nesting level', () => {
    const result = validate({
      typoTop: 1,
      milvus: { address: '127.0.0.1:19530', typoNested: true },
      budgets: { searchTopK: 5, typoBudget: -2 },
      git: { enabled: false, typoGit: 'x' },
    })

    expect(issuesOf(result)).toEqual([])
    const unknown = unknownKeysOf(result)
    expect(unknown).toContain('typoTop')
    expect(unknown).toContain('milvus.typoNested')
    expect(unknown).toContain('budgets.typoBudget')
    expect(unknown).toContain('git.typoGit')
    // Unknown values never reach the resolved config the plugin runs on.
    const resolved = (result as { value: ResolvedObsidianMemConfig }).value
    expect(Object.keys(resolved).sort()).toEqual(
      ['budgets', 'dreaming', 'git', 'llm', 'milvus', 'model', 'vaults', 'vectorDim'].sort(),
    )
    expect(resolved.budgets.searchTopK).toBe(5)
    expect(resolved.git.enabled).toBe(false)
  })

  it('answers a fractional budget with a report, pinning the whole-token rule on all seven keys (TASK-008)', () => {
    // All seven budgets keys share the positiveInteger rule the churn and
    // timeout knobs set (TASK-007): budgets are whole tokens and counts, so
    // the F5 defect (searchTopK: 5.9 silently resolving 5 through
    // positiveNumber + Math.trunc) is a validator report now. The pin shape
    // ports the churnWindowCommits table: one representative sub-1
    // fraction, zero, and negative per key, each reporting alone at its
    // leaf and yielding no resolved value (the reports-plus-keeps half).
    for (const key of Object.keys(DEFAULT_BUDGETS)) {
      for (const given of [0.5, 0, -3]) {
        const failed = validate({ budgets: { [key]: given } })
        const issues = issuesOf(failed)
        expect(paths(issues)).toEqual([`budgets.${key}`])
        expect(issues[0]!.message).toBe(`budgets.${key} must be a positive integer`)
        expect('value' in failed).toBe(false)
      }
    }

    // The exact F5 answer: 5.9 reports at budgets.searchTopK; no resolved
    // value exists, so the shipped default is what a corrected mount runs on.
    const fractional = validate({ budgets: { searchTopK: 5.9 } })
    expect(paths(issuesOf(fractional))).toEqual(['budgets.searchTopK'])

    // Floor of the rule: integer 1 is the smallest accepted budget, and a
    // valid integer is a known leaf that keeps its own value.
    const floor = validate({ budgets: { searchTopK: 1 } })
    expect(issuesOf(floor)).toEqual([])
    expect((floor as { value: ResolvedObsidianMemConfig }).value.budgets.searchTopK).toBe(1)
    expect(unknownKeysOf(floor)).toEqual([])

    // The kept-default mirror: a sibling leaf still resolves the rest of
    // the group to the shipped DEFAULT_BUDGETS table.
    const kept = validate({ budgets: { readSections: 3 } })
    expect((kept as { value: ResolvedObsidianMemConfig }).value.budgets)
      .toStrictEqual({ ...DEFAULT_BUDGETS, readSections: 3 })
  })

  it('keeps a mounted llm.timeoutMs, the 1 ms floor included (no truncation rule)', () => {
    const accepted = validate({ llm: { timeoutMs: 120_000 } })
    const custom = (accepted as { value: ResolvedObsidianMemConfig }).value
    expect(custom.llm.timeoutMs).toBe(120_000)

    // timeoutMs is a known leaf of the group. The known-leaf list is derived
    // from the group's defaults table, and a drift there would park the leaf
    // on UNKNOWN_CONFIG_KEYS while still validating clean.
    expect(unknownKeysOf(accepted)).toEqual([])

    // The rule is positive INTEGER ms, the rule TASK-008 extended to the
    // budgets loop: 0.5 reports (a truncated 0 would abort every chat
    // request) instead of rounding.
    const floor = validate({ llm: { timeoutMs: 1 } })
    expect(issuesOf(floor)).toEqual([])
    expect((floor as { value: ResolvedObsidianMemConfig }).value.llm.timeoutMs).toBe(1)
  })

  it('keeps mounted git values, both churn knobs on the integer rule (TASK-007)', () => {
    const result = validate({
      git: { enabled: false, churnThresholdPercent: 75, churnWindowCommits: 20 },
    })

    expect(issuesOf(result)).toEqual([])
    const resolved = (result as { value: ResolvedObsidianMemConfig }).value
    expect(resolved.git).toStrictEqual({ enabled: false, churnThresholdPercent: 75, churnWindowCommits: 20 })

    // (0, 100] boundaries are in: 1 and 100 percent validate.
    for (const percent of [1, 100]) {
      expect(issuesOf(validate({ git: { churnThresholdPercent: percent } }))).toEqual([])
    }

    // The window is a commit count: 8.7 reports instead of silently
    // becoming 8 (the integer rule llm.timeoutMs, churnThresholdPercent,
    // and since TASK-008 budgets share), and 0.5 reports instead of
    // truncing to 0 and disabling churn (the TASK-007 defect). A failing
    // leaf yields issues and no resolved config, so the group's default is
    // what survives and 0 is unresolvable.
    for (const given of [0.5, 8.7]) {
      const failed = validate({ git: { churnWindowCommits: given } })
      expect(paths(issuesOf(failed))).toEqual(['git.churnWindowCommits'])
      expect('value' in failed).toBe(false)
    }
  })

  it('pins the churnWindowCommits rejection table, the 1 floor, and the kept default (TASK-008)', () => {
    // Floor of the integer rule: 1 commit is the smallest accepted window,
    // the mirror of the percent group's 1 boundary. A valid integer keeps
    // its own resolved value, reports nothing, and is a known leaf.
    const floor = validate({ git: { churnWindowCommits: 1 } })
    expect(issuesOf(floor)).toEqual([])
    expect((floor as { value: ResolvedObsidianMemConfig }).value.git.churnWindowCommits).toBe(1)
    expect(unknownKeysOf(floor)).toEqual([])

    // The full sub-1 rejection table: 0 (the value that silently disabled
    // all churn before TASK-007), a negative window, and the fraction that
    // used to trunc to 0. Each reports at the leaf and carries no resolved
    // value, so a 0-commit window has nowhere to land.
    for (const given of [0.5, 0, -3]) {
      const failed = validate({ git: { churnWindowCommits: given } })
      expect(paths(issuesOf(failed))).toEqual(['git.churnWindowCommits'])
      expect('value' in failed).toBe(false)
    }

    // The kept default, other half of the reports-plus-keeps shape: a
    // reporting leaf never drags the group off its defaults. The validator
    // is all-or-nothing, so the surviving value is observable on the mount
    // an author lands on once the bogus leaf is removed: the group
    // resolves to the core defaults, and churnWindowCommits is never 0.
    const kept = validate({ git: { enabled: true } })
    expect((kept as { value: ResolvedObsidianMemConfig }).value.git).toStrictEqual({
      enabled: true,
      churnThresholdPercent: DEFAULT_CHURN_THRESHOLD_PERCENT,
      churnWindowCommits: DEFAULT_CHURN_WINDOW_COMMITS,
    })
  })

  it('pairs the timeoutMs and churnThresholdPercent reports with no resolved value, keeping group defaults (TASK-009)', () => {
    // The reports-plus-keeps shape the churnWindowCommits pin established
    // (TASK-008), closed over the two sibling integer knobs the rejection
    // table already lists. Here the pinned dimension is the SECOND half of
    // each pairing: a rejected leaf reports alone at its path and leaves no
    // resolved value behind, so a bogus timeout or percent has nowhere to
    // land; the kept-default mirror rides on the mounted groups below.
    // The leaf key and its issue path are separate columns: deriving the key
    // with leaf.split('.')[1] typed it string | undefined under
    // noUncheckedIndexedAccess, and that is not a computed property name
    // (the F1 TS2464).
    const rejections: Array<[group: string, key: string, issuePath: string, given: unknown]> = [
      ['llm', 'timeoutMs', 'llm.timeoutMs', 1500.5],
      ['llm', 'timeoutMs', 'llm.timeoutMs', 0],
      ['git', 'churnThresholdPercent', 'git.churnThresholdPercent', 12.5],
      ['git', 'churnThresholdPercent', 'git.churnThresholdPercent', 0],
      ['git', 'churnThresholdPercent', 'git.churnThresholdPercent', 101],
    ]
    for (const [group, key, issuePath, given] of rejections) {
      const failed = validate({ [group]: { [key]: given } })
      expect(paths(issuesOf(failed))).toEqual([issuePath])
      expect('value' in failed).toBe(false)
    }

    // The kept half for llm (git's kept default is pinned by the
    // churnWindowCommits test above): a sibling leaf mounted while the
    // rejected one is absent resolves the group to its shipped defaults.
    const kept = validate({ llm: { enabled: true } })
    expect((kept as { value: ResolvedObsidianMemConfig }).value.llm).toStrictEqual({
      enabled: true,
      baseUrl: '',
      model: '',
      apiKeyEnv: '',
      timeoutMs: DEFAULT_LLM_TIMEOUT_MS,
    })
  })

  it('keeps a mounted model.cacheDir string, including the "" default sentinel', () => {
    const custom = (validate({ model: { cacheDir: '/cache/models' } }) as { value: ResolvedObsidianMemConfig }).value
    expect(custom.model.cacheDir).toBe('/cache/models')

    // '' is the sentinel for "core modelCacheDir(homedir)" (the milvus.dbPath
    // rule): validation must accept it, because cordis re-validates the
    // resolved row where '' is the stored default.
    const sentinelResult = validate({ model: { cacheDir: '' } })
    expect(issuesOf(sentinelResult)).toEqual([])
    const sentinel = (sentinelResult as { value: ResolvedObsidianMemConfig }).value
    expect(sentinel.model.cacheDir).toBe('')
  })

  it('keeps a mounted milvus.uvxPath, the "" and omitted sentinels included (TASK-013)', () => {
    // A mounted path is a known leaf: it resolves verbatim (resolution is
    // resolveServiceConfig's job) and never lands on UNKNOWN_CONFIG_KEYS,
    // the drift this task fixes (the key used to be dropped as unknown).
    const custom = validate({ milvus: { uvxPath: '/opt/uv/bin/uvx' } })
    expect(issuesOf(custom)).toEqual([])
    expect(unknownKeysOf(custom)).toEqual([])
    const mounted = (custom as { value: ResolvedObsidianMemConfig }).value
    expect(mounted.milvus.uvxPath).toBe('/opt/uv/bin/uvx')

    // '' is the unset sentinel (the dbPath/cacheDir rule): validation
    // accepts it because cordis re-validates the resolved row where '' is
    // the stored default.
    const sentinelResult = validate({ milvus: { uvxPath: '' } })
    expect(issuesOf(sentinelResult)).toEqual([])
    const sentinel = (sentinelResult as { value: ResolvedObsidianMemConfig }).value
    expect(sentinel.milvus.uvxPath).toBe('')

    // Omitted takes the same sentinel default, and a non-string reports
    // alone at the leaf through the shared stringOr rule.
    const omitted = (validate({ milvus: { mode: 'spawn' } }) as { value: ResolvedObsidianMemConfig }).value
    expect(omitted.milvus.uvxPath).toBe('')
    const failed = validate({ milvus: { uvxPath: 42 } })
    expect(paths(issuesOf(failed))).toEqual(['milvus.uvxPath'])
    expect('value' in failed).toBe(false)
  })

  it('re-validates a fully resolved default config without issues (idempotent sentinels)', () => {
    const first = validate({})
    expect(first.issues).toBeUndefined()

    // The service constructor re-runs the schema over the already-resolved
    // row cordis validated; tightening the cacheDir rule past stringOr would
    // kill every default mount here.
    const again = validate((first as { value: ResolvedObsidianMemConfig }).value)
    expect(again.issues).toBeUndefined()
    expect((again as { value: ResolvedObsidianMemConfig }).value.model.cacheDir).toBe('')
    // The git group re-validates against itself (the default resolved config
    // must pass its own validation, the config idempotence contract).
    expect((again as { value: ResolvedObsidianMemConfig }).value.git).toStrictEqual({
      enabled: true,
      churnThresholdPercent: DEFAULT_CHURN_THRESHOLD_PERCENT,
      churnWindowCommits: DEFAULT_CHURN_WINDOW_COMMITS,
    })
  })
})

describe('validateObsidianMemConfig: rejection table', () => {
  const cases: Array<[label: string, value: ObsidianMemConfig | unknown, expectedPaths: string[]]> = [
    ['non-object config', 'vaults', ['']],
    ['vaults not an array', { vaults: '/tmp/v' }, ['vaults']],
    ['vault entry not an object', { vaults: ['x'] }, ['vaults.0']],
    ['vault path blank', { vaults: [{ path: '  ' }] }, ['vaults.0.path']],
    ['vault mode not in enum', { vaults: [{ path: '/v', mode: 'writable' }] }, ['vaults.0.mode']],
    ['vault globalFile leading slash', { vaults: [{ path: '/v', globalFile: '/GLOBAL.md' }] }, ['vaults.0.globalFile']],
    ['vault globalFile .. segment', { vaults: [{ path: '/v', globalFile: 'memory/../GLOBAL.md' }] }, ['vaults.0.globalFile']],
    ['vault globalFile bare ..', { vaults: [{ path: '/v', globalFile: '..' }] }, ['vaults.0.globalFile']],
    ['vault globalFile not a string', { vaults: [{ path: '/v', globalFile: 42 }] }, ['vaults.0.globalFile']],
    ['vectorDim off the whitelist', { vectorDim: 250 }, ['vectorDim']],
    ['model not an object', { model: 'e5' }, ['model']],
    ['model.id blank', { model: { id: '  ' } }, ['model.id']],
    ['model.cacheDir not a string', { model: { cacheDir: 42 } }, ['model.cacheDir']],
    ['milvus not an object', { milvus: 'spawn' }, ['milvus']],
    ['milvus.mode not in enum', { milvus: { mode: 'remote' } }, ['milvus.mode']],
    ['milvus.readinessTimeoutMs not positive', { milvus: { readinessTimeoutMs: 0 } }, ['milvus.readinessTimeoutMs']],
    ['milvus.address not a string', { milvus: { address: 42 } }, ['milvus.address']],
    ['milvus.uvxPath not a string', { milvus: { uvxPath: 42 } }, ['milvus.uvxPath']],
    ['budgets not an object', { budgets: 10 }, ['budgets']],
    ['budget not a positive integer', { budgets: { searchTopK: -1 } }, ['budgets.searchTopK']],
    ['budget recallSpendTokens not a positive integer', { budgets: { recallSpendTokens: 0 } }, ['budgets.recallSpendTokens']],
    ['budget searchTopK fractional', { budgets: { searchTopK: 5.9 } }, ['budgets.searchTopK']],
    ['llm not an object', { llm: true }, ['llm']],
    ['llm.enabled not a boolean', { llm: { enabled: 'yes' } }, ['llm.enabled']],
    ['llm.model not a string', { llm: { model: 7 } }, ['llm.model']],
    ['llm.timeoutMs not an integer', { llm: { timeoutMs: 1500.5 } }, ['llm.timeoutMs']],
    ['llm.timeoutMs sub-1 fraction', { llm: { timeoutMs: 0.5 } }, ['llm.timeoutMs']],
    ['llm.timeoutMs zero', { llm: { timeoutMs: 0 } }, ['llm.timeoutMs']],
    ['llm.timeoutMs negative', { llm: { timeoutMs: -1 } }, ['llm.timeoutMs']],
    ['llm.timeoutMs not a number', { llm: { timeoutMs: '45000' } }, ['llm.timeoutMs']],
    ['dreaming not an object', { dreaming: 'nightly' }, ['dreaming']],
    ['nearDuplicateThreshold out of range', { dreaming: { nearDuplicateThreshold: 1.5 } },
      ['dreaming.nearDuplicateThreshold']],
    ['dreaming.model not a string', { dreaming: { model: 1 } }, ['dreaming.model']],
    ['git not an object', { git: 'on' }, ['git']],
    ['git.enabled not a boolean', { git: { enabled: 'yes' } }, ['git.enabled']],
    ['git.churnThresholdPercent not an integer', { git: { churnThresholdPercent: 12.5 } },
      ['git.churnThresholdPercent']],
    ['git.churnThresholdPercent zero', { git: { churnThresholdPercent: 0 } },
      ['git.churnThresholdPercent']],
    ['git.churnThresholdPercent above 100', { git: { churnThresholdPercent: 101 } },
      ['git.churnThresholdPercent']],
    ['git.churnWindowCommits not positive', { git: { churnWindowCommits: -1 } },
      ['git.churnWindowCommits']],
    ['git.churnWindowCommits not a number', { git: { churnWindowCommits: '8' } },
      ['git.churnWindowCommits']],
    ['git.churnWindowCommits sub-1 fraction (used to trunc to 0)', { git: { churnWindowCommits: 0.5 } },
      ['git.churnWindowCommits']],
    ['git.churnWindowCommits not an integer', { git: { churnWindowCommits: 20.9 } },
      ['git.churnWindowCommits']],
  ]

  it.each(cases)('%s reports an issue at the config path', (_label, value, expectedPaths) => {
    const issues = issuesOf(validate(value))

    expect(paths(issues)).toEqual(expect.arrayContaining(expectedPaths))
    expect(issues.length).toBeGreaterThan(0)
  })

  it('reports every issue in one pass instead of only the first', () => {
    const issues = issuesOf(validate({ vectorDim: -1, llm: { enabled: 'on' }, budgets: { searchTopK: 'x' } }))

    expect(paths(issues).sort()).toEqual(['budgets.searchTopK', 'llm.enabled', 'vectorDim'])
  })
})

describe('validateObsidianMemConfig: dreaming schedules', () => {
  it('accepts cron and everySeconds rows, each with exactly one trigger', () => {
    const result = validate({
      dreaming: {
        schedules: [
          { id: 'nightly', label: 'Nightly', expression: '0 3 * * *' },
          { id: 'weekly', label: 'Weekly', everySeconds: 604_800 },
        ],
      },
    })

    expect(issuesOf(result)).toEqual([])
    const resolved = (result as { value: ResolvedObsidianMemConfig }).value
    expect(resolved.dreaming.schedules).toEqual([
      { id: 'nightly', label: 'Nightly', expression: '0 3 * * *' },
      { id: 'weekly', label: 'Weekly', everySeconds: 604_800 },
    ])
  })

  const badRows: Array<[label: string, row: unknown, path: string]> = [
    ['non-array schedules', 'nightly', 'dreaming.schedules'],
    ['row not an object', 7, 'dreaming.schedules.0'],
    ['blank id', { id: ' ', label: 'x', expression: '* * * * *' }, 'dreaming.schedules.0.id'],
    ['missing label', { id: 'a', expression: '* * * * *' }, 'dreaming.schedules.0.label'],
    ['both triggers', { id: 'a', label: 'x', expression: '* * * * *', everySeconds: 60 }, 'dreaming.schedules.0'],
    ['neither trigger', { id: 'a', label: 'x' }, 'dreaming.schedules.0'],
    ['expression not a string', { id: 'a', label: 'x', expression: 5 }, 'dreaming.schedules.0.expression'],
    ['everySeconds not positive', { id: 'a', label: 'x', everySeconds: 0 }, 'dreaming.schedules.0.everySeconds'],
  ] as const

  it.each(badRows)('%s names the offending row path', (_label, schedulesValue, expectedPath) => {
    const schedules = typeof schedulesValue === 'string' ? schedulesValue : [schedulesValue]
    const issues = issuesOf(validate({ dreaming: { schedules } }))

    expect(paths(issues)).toContain(expectedPath)
  })
})

describe('validateObsidianMemConfig: vault globalFile', () => {
  it('defaults an omitted globalFile to the layout default', () => {
    const resolved = (validate({ vaults: [{ path: '/v' }] }) as { value: ResolvedObsidianMemConfig }).value

    expect(resolved.vaults).toEqual([
      { path: '/v', mode: 'shared', globalFile: GLOBAL_MEMORY_FILE_DEFAULT },
    ])
  })

  it('keeps an explicit root name and a nested relative path (trimmed)', () => {
    const resolved = (validate({
      vaults: [
        { path: '/v', globalFile: 'GLOBAL.md' },
        { path: '/w', globalFile: ' memory/GLOBAL.md ' },
      ],
    }) as { value: ResolvedObsidianMemConfig }).value

    expect(resolved.vaults.map((v) => v.globalFile)).toEqual(['GLOBAL.md', 'memory/GLOBAL.md'])
  })

  it('defaults a blank or whitespace-only globalFile like core resolveVaults (R1 ruling)', () => {
    const resolved = (validate({
      vaults: [{ path: '/v', globalFile: '' }, { path: '/w', globalFile: '   ' }],
    }) as { value: ResolvedObsidianMemConfig }).value

    expect(resolved.vaults.map((v) => v.globalFile)).toEqual([
      GLOBAL_MEMORY_FILE_DEFAULT,
      GLOBAL_MEMORY_FILE_DEFAULT,
    ])
  })

  it('treats globalFile as a known vault key: never in UNKNOWN_CONFIG_KEYS', () => {
    const result = validate({ vaults: [{ path: '/v', globalFile: 'G.md', typoVault: 1 }] })

    expect(issuesOf(result)).toEqual([])
    const unknown = unknownKeysOf(result)
    expect(unknown).toEqual(['vaults.0.typoVault'])
  })
})

describe('resolveServiceConfig and path helpers', () => {
  it('expands ~ and relativizes vault paths against the home, filling the dbPath default', () => {
    const validated = validate({
      vaults: [{ path: '~/notes' }, { path: '/abs/vault', globalFile: 'memory/GLOBAL.md' }],
    })
    const config = (validated as { value: ResolvedObsidianMemConfig }).value

    const resolved = resolveServiceConfig(config, '/home/tester')

    // globalFile is vault-root-relative: resolution never touches it.
    // Home-expanded paths are joined through node:path, so the pins name
    // the runner's own path form (TASK-010); the absolute row passes
    // through the host isAbsolute call unchanged.
    expect(resolved.vaults).toEqual([
      { path: hostPath('/home/tester/notes'), mode: 'shared', globalFile: GLOBAL_MEMORY_FILE_DEFAULT },
      { path: '/abs/vault', mode: 'shared', globalFile: 'memory/GLOBAL.md' },
    ])
    expect(resolved.milvus.dbPath).toBe(dbDir('/home/tester'))
  })

  it('expands a configured dbPath too, and keeps an absolute one', () => {
    const validated = validate({ milvus: { dbPath: '~/mem-db' } })
    const config = (validated as { value: ResolvedObsidianMemConfig }).value

    expect(resolveServiceConfig(config, '/home/tester').milvus.dbPath)
      .toBe(hostPath('/home/tester/mem-db'))
  })

  it('expands a configured milvus.uvxPath and keeps "" as the unset sentinel (TASK-013)', () => {
    const tilde = (validate({ milvus: { uvxPath: '~/bin/uvx.exe' } }) as { value: ResolvedObsidianMemConfig }).value
    expect(resolveServiceConfig(tilde, '/home/tester').milvus.uvxPath)
      .toBe(hostPath('/home/tester/bin/uvx.exe'))

    // Absolute pass-through is pinned on the runner's own path flavor (the
    // dbPath tests' discipline): a Windows host classifies `C:\uv\uvx.exe`
    // absolute through the same isAbsolute call.
    const absolute = (validate({ milvus: { uvxPath: '/srv/uv/uvx' } }) as { value: ResolvedObsidianMemConfig }).value
    expect(resolveServiceConfig(absolute, '/home/tester').milvus.uvxPath).toBe('/srv/uv/uvx')

    // '' passes through: it is the launcher's "run resolveUvx" sentinel,
    // never home-expanded into a path that cannot exist.
    const unset = (validate({}) as { value: ResolvedObsidianMemConfig }).value
    expect(resolveServiceConfig(unset, '/home/tester').milvus.uvxPath).toBe('')
  })

  it('fills model.cacheDir: the "" default takes core modelCacheDir, custom paths expand', () => {
    const defaulted = (validate({}) as { value: ResolvedObsidianMemConfig }).value
    expect(resolveServiceConfig(defaulted, '/home/tester').model.cacheDir)
      .toBe(modelCacheDir('/home/tester'))

    const tilde = (validate({ model: { cacheDir: '~/models-cache' } }) as { value: ResolvedObsidianMemConfig }).value
    expect(resolveServiceConfig(tilde, '/home/tester').model.cacheDir)
      .toBe(hostPath('/home/tester/models-cache'))

    const relative = (validate({ model: { cacheDir: 'models-cache' } }) as { value: ResolvedObsidianMemConfig }).value
    expect(resolveServiceConfig(relative, '/home/tester').model.cacheDir)
      .toBe(hostPath('/home/tester/models-cache'))

    const absolute = (validate({ model: { cacheDir: '/srv/models' } }) as { value: ResolvedObsidianMemConfig }).value
    expect(resolveServiceConfig(absolute, '/home/tester').model.cacheDir).toBe('/srv/models')
  })

  it('expandHomePath passes absolute paths through and resolves relative ones against home', () => {
    expect(expandHomePath('~', '/h')).toBe('/h')
    expect(expandHomePath('~/a/b', '/h')).toBe(hostPath('/h/a/b'))
    expect(expandHomePath('/already/abs', '/h')).toBe('/already/abs')
    expect(expandHomePath('relative/dir', '/h')).toBe(hostPath('/h/relative/dir'))
  })

  it('vaultKey truncates to the stored vault column width', () => {
    const long = `/${'x'.repeat(500)}`

    expect(vaultKey(long)).toBe(long.slice(0, MILVUS_SCALAR_MAX_LENGTHS.vault))
    expect(vaultKey(long).length).toBe(MILVUS_SCALAR_MAX_LENGTHS.vault)
  })
})

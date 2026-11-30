/**
 * The card-settings domain: the whitelist tree operations behind the
 * settings store (override filtering, the merge over the row config, patch
 * folding, path removal, the effective-view slice, the shipped-defaults
 * slice, and the changed-path diff). Pure functions only; disk reads,
 * persistence, escalation, and
 * logging stay with ObsidianMemService, and CARD_SETTINGS_KEYS (config.ts)
 * stays the single whitelist source.
 * @module dsh-plugin-obsidian-mem/service/card-settings
 */

import { pickPath, setPath } from '../../core/lib/index.js'
import {
  CARD_SETTINGS_KEYS,
  defaults,
  isRecord,
  resolveServiceConfig,
  validateObsidianMemConfig,
} from './config.js'
import type {
  CardEditableConfig,
  ObsidianMemConfigValidation,
  ResolvedObsidianMemConfig,
} from './config.js'

/**
 * FilterCardSettingsTree keeps only the CARD_SETTINGS_KEYS leaf paths of a
 * patch or stored override tree: whitelist leaves pass through untyped (the
 * merged config is schema-revalidated as a whole), records that prefix a
 * whitelist key recurse, and everything else lands in `rejected` as its
 * dot-path. Validation-only callers (updateCardSettings) pass an
 * accumulator and discard the kept tree; persistence-load callers
 * (readSettingsOverrides) keep the filtered tree and warn naming `rejected`.
 */
export function filterCardSettingsTree(
  value: Record<string, unknown>,
  rejected: string[],
  prefix: readonly string[] = [],
): Record<string, unknown> {
  const kept: Record<string, unknown> = {}
  for (const [key, given] of Object.entries(value)) {
    const path = [...prefix, key].join('.')
    if (CARD_SETTINGS_KEYS.includes(path)) {
      kept[key] = given
      continue
    }
    if (isRecord(given) && CARD_SETTINGS_KEYS.some((leaf) => leaf.startsWith(`${path}.`))) {
      const nested = filterCardSettingsTree(given, rejected, [...prefix, key])
      if (Object.keys(nested).length > 0) kept[key] = nested
      continue
    }
    rejected.push(path)
  }
  return kept
}

/**
 * MergeCardSettingsOverrides writes each present whitelist path onto a
 * structural copy of the resolved row config, so a partial override keeps
 * every sibling the row already set (an override of budgets.searchTopK
 * alone leaves the row's other budgets in place).
 */
export function mergeCardSettingsOverrides(
  resolved: ResolvedObsidianMemConfig,
  overrides: Record<string, unknown>,
): ResolvedObsidianMemConfig {
  const merged: ResolvedObsidianMemConfig = {
    ...resolved,
    vaults: resolved.vaults.map((vault) => ({ ...vault })),
    model: { ...resolved.model },
    milvus: { ...resolved.milvus },
    budgets: { ...resolved.budgets },
    llm: { ...resolved.llm },
    git: { ...resolved.git },
    dreaming: {
      ...resolved.dreaming,
      schedules: resolved.dreaming.schedules.map((schedule) => ({ ...schedule })),
    },
  }
  const leafTree = merged as unknown as Record<string, unknown>
  for (const key of CARD_SETTINGS_KEYS) {
    const given = pickPath(overrides, key)
    if (given === undefined) continue
    // Every whitelist key is a `leaf` or `group.leaf` of a resolved config, so
    // the group this writes onto always exists. setPath is the writer the card
    // uses to build its patch: one nested-shape rule on both ends of the wire.
    setPath(leafTree, key, given)
  }
  return merged
}

/**
 * ValidateMergedCardSettings merges an override tree over a resolved config
 * and revalidates the draft through the full config schema: the one
 * merge+validate expression the boot merge, the apply-time draft gate, and
 * the effective view share. A rejected draft answers its issues; the caller
 * owns the fallback and its warn wording.
 */
export function validateMergedCardSettings(
  base: ResolvedObsidianMemConfig,
  overrides: Record<string, unknown>,
): ObsidianMemConfigValidation {
  return validateObsidianMemConfig(mergeCardSettingsOverrides(base, overrides))
}

/**
 * MergeCardSettingsPatch folds a path-validated patch into the stored
 * overrides tree: groups merge key-wise so a partial group keeps its
 * stored siblings, leaves overwrite.
 */
export function mergeCardSettingsPatch(
  target: Record<string, unknown>,
  patch: Record<string, unknown>,
): void {
  for (const [key, given] of Object.entries(patch)) {
    if (isRecord(given)) {
      const existing = target[key]
      const nested = isRecord(existing) ? existing : {}
      mergeCardSettingsPatch(nested, given)
      target[key] = nested
      continue
    }
    target[key] = given
  }
}

/**
 * RemoveCardSettingsPath deletes one whitelist dot-path from the stored
 * overrides tree and prunes the group the deletion emptied, so the file
 * records only real edits. A missing intermediate is already the unset
 * answer.
 */
export function removeCardSettingsPath(tree: Record<string, unknown>, path: string): void {
  const [head, ...rest] = path.split('.')
  if (rest.length === 0) {
    delete tree[head!]
    return
  }
  const nested = tree[head!]
  if (!isRecord(nested)) return
  removeCardSettingsPath(nested, rest.join('.'))
  if (Object.keys(nested).length === 0) delete tree[head!]
}

/**
 * CardEditableSlice copies the card-editable group fields out of a
 * (resolved) config so the view never aliases the running config object.
 */
export function cardEditableSlice(config: ResolvedObsidianMemConfig): CardEditableConfig {
  return {
    vectorDim: config.vectorDim,
    model: { id: config.model.id, cacheDir: config.model.cacheDir },
    milvus: { dbPath: config.milvus.dbPath },
    budgets: { ...config.budgets },
    llm: { ...config.llm },
    git: { ...config.git },
  }
}

/**
 * CardDefaultsSlice answers every card-editable leaf at its SHIPPED default
 * in the {@link CardEditableConfig} shape: the same defaults() table every
 * boot resolves, run through resolveServiceConfig so the path sentinels
 * carry this home's core layout defaults. It is the one derivation of the
 * GET settings route's `defaults` slice (PLAN-honest-signals TASK-015), so
 * the card's placeholders ride host-owned digits and no second list exists.
 */
export function cardDefaultsSlice(homedir: string): CardEditableConfig {
  return cardEditableSlice(resolveServiceConfig(defaults(), homedir))
}

/**
 * DifferingCardSettingsPaths answers the whitelisted dot-paths where two
 * card views differ: the before/after diff of an apply and the
 * persisted-vs-running restartPending diff. Every card-editable leaf is a
 * scalar, so strict inequality IS the deep diff.
 */
export function differingCardSettingsPaths(
  left: CardEditableConfig | ResolvedObsidianMemConfig,
  right: CardEditableConfig | ResolvedObsidianMemConfig,
): string[] {
  return CARD_SETTINGS_KEYS.filter(
    (key) => pickPath(left, key) !== pickPath(right, key),
  )
}

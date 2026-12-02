/**
 * The one `uvx` locator (PLAN-winuv TASK-002), shared by the launcher
 * (TASK-003) and the service pre-warm (TASK-008). It wraps core's pure
 * candidate list (`uvCandidatePaths`: PATH entries, then the uv installer
 * target `~/.local/bin`, then the Windows-only scoop and WinGet shim
 * directories) with a filesystem probe and returns the first hit. Every
 * environment fact (platform, PATH, home, `%LOCALAPPDATA%`) arrives through
 * {@link ResolveUvxInput}: this module reads no `process.env`, `homedir()`,
 * or `process.platform`, and the unit tier runs against an injected
 * `isExecutable` instead of the real filesystem. A caller that already
 * knows the program (`override`, the expanded `milvus.uvxPath`) short-circuits
 * the sweep here, so the "explicit path wins, else sweep" preference rule
 * has exactly one home (TASK-014).
 * @module dsh-plugin-obsidian-mem/service/milvus/uv
 */

import { accessSync, constants } from 'node:fs'
import { join } from 'node:path'

import {
  splitPathEntries,
  uvCandidatePaths,
  type HostPlatform,
} from '../../../core/lib/index.js'
import type { HostFacts } from '../host-facts.js'

/** IsExecutable answers whether one candidate path is a usable program. */
export type IsExecutable = (path: string, platform: HostPlatform) => boolean

/**
 * ResolveUvxInput is everything resolveUvx reads; no ambient facts. The
 * platform/env/home clump is the shared {@link HostFacts} record, so a
 * caller hands its one fact set straight to the resolver (TASK-009). PATH
 * and LOCALAPPDATA are read through {@link lookupEnvValue}, so a hand-built
 * env spelling them in the Win32 style (`Path`, `LocalAppData`) resolves
 * too; the exact spelling always wins.
 */
export interface ResolveUvxInput extends HostFacts {
  /**
   * The program the caller vouches for (the expanded `milvus.uvxPath`,
   * TASK-014). A non-empty string is returned verbatim with no probe: an
   * explicit path is what the user named, so it is never second-guessed by
   * a sweep, and a bad one surfaces through the launcher's spawn-error
   * copy (TASK-005) rather than a silent fallback to a discovered binary.
   * `''` (the config unset sentinel) or omission runs the candidate sweep.
   */
  override?: string
  /** Probe for each candidate; default {@link defaultIsExecutable}(). */
  isExecutable?: IsExecutable
}

/**
 * ResolveUvx returns a non-empty {@link ResolveUvxInput.override} verbatim
 * with nothing probed, else the first `uvx` candidate the probe accepts, or
 * null when none is executable. Candidates come from core in probe order,
 * so a PATH entry always wins over the installer-target directories.
 * @param input - platform, env, home, the optional override, and the
 * optional injected probe.
 */
export function resolveUvx(input: ResolveUvxInput): string | null {
  // The whole override rule lives on this line pair: the launcher and the
  // service pre-warm hand in their configured path and keep no branch.
  if (input.override) {
    return input.override
  }
  const isExecutable = input.isExecutable ?? defaultIsExecutable()
  const localAppData = lookupEnvValue(input.env, 'LOCALAPPDATA')
  const candidates = uvCandidatePaths({
    pathEntries: splitPathEntries(lookupEnvValue(input.env, 'PATH') ?? '', input.platform),
    home: input.home,
    platform: input.platform,
    // Conditional spread: exactOptionalPropertyTypes forbids a literal
    // `localAppData: undefined` on the core input's optional field.
    ...(localAppData === undefined ? {} : { localAppData }),
    joinPath: join,
  })
  for (const candidate of candidates) {
    if (isExecutable(candidate, input.platform)) {
      return candidate
    }
  }
  return null
}

/**
 * DefaultIsExecutable builds the production probe. On Windows the check is
 * existence of `uvx.exe` and `fs.constants.X_OK` carries no meaning there,
 * so F_OK is the honest test; elsewhere X_OK requires the executable bit.
 * Any fs throw (missing path, unreadable parent directory) reads as false
 * so one dead candidate never aborts the sweep.
 */
export function defaultIsExecutable(): IsExecutable {
  return (path, platform) => {
    try {
      accessSync(path, platform === 'windows' ? constants.F_OK : constants.X_OK)
      return true
    } catch {
      return false
    }
  }
}

/**
 * LookupEnvValue reads an env key with the exact spelling first, then the
 * first case-variant in insertion order. Production `process.env` on
 * Windows is a case-insensitive view holding one spelling, so the exact
 * lookup already hits (TASK-004 finding); the scan serves injected or
 * hand-built envs that spell the key `Path` or `LocalAppData`. Exact-first
 * keeps the answer deterministic when an env carries both spellings.
 */
function lookupEnvValue(env: NodeJS.ProcessEnv, key: string): string | undefined {
  const exact = env[key]
  if (exact !== undefined) {
    return exact
  }
  for (const [name, value] of Object.entries(env)) {
    if (value !== undefined && name.toUpperCase() === key.toUpperCase()) {
      return value
    }
  }
  return undefined
}

/**
 * The one `uvx` locator (PLAN-winuv TASK-002), shared by the launcher
 * (TASK-003) and the service pre-warm (TASK-008). It wraps core's pure
 * candidate list (`uvCandidatePaths`: PATH entries, then the uv installer
 * target `~/.local/bin`, then the Windows-only scoop and WinGet shim
 * directories) with a filesystem probe and returns the first hit. Every
 * environment fact (platform, PATH, home, `%LOCALAPPDATA%`) arrives through
 * {@link ResolveUvxInput}: this module reads no `process.env`, `homedir()`,
 * or `process.platform`, and the unit tier runs against an injected
 * `isExecutable` instead of the real filesystem.
 * @module dsh-plugin-obsidian-mem/service/milvus/uv
 */

import { accessSync, constants } from 'node:fs'
import { join } from 'node:path'

import {
  splitPathEntries,
  uvCandidatePaths,
  type HostPlatform,
} from '../../../core/lib/index.js'

/** IsExecutable answers whether one candidate path is a usable program. */
export type IsExecutable = (path: string, platform: HostPlatform) => boolean

/** ResolveUvxInput is everything resolveUvx reads; no ambient facts. */
export interface ResolveUvxInput {
  platform: HostPlatform
  /** Env for the probe: PATH and LOCALAPPDATA entries only. */
  env: NodeJS.ProcessEnv
  /** Home is `%USERPROFILE%` on Windows, `$HOME` elsewhere. */
  home: string
  /** Probe for each candidate; default {@link defaultIsExecutable}(). */
  isExecutable?: IsExecutable
}

/**
 * ResolveUvx returns the first `uvx` candidate the probe accepts, or null
 * when none is executable. Candidates come from core in probe order, so a
 * PATH entry always wins over the installer-target directories.
 * @param input - platform, env, home, and the optional injected probe.
 */
export function resolveUvx(input: ResolveUvxInput): string | null {
  const isExecutable = input.isExecutable ?? defaultIsExecutable()
  const candidates = uvCandidatePaths({
    pathEntries: splitPathEntries(input.env.PATH ?? '', input.platform),
    home: input.home,
    platform: input.platform,
    // Conditional spread: exactOptionalPropertyTypes forbids a literal
    // `localAppData: undefined` on the core input's optional field.
    ...(input.env.LOCALAPPDATA === undefined
      ? {}
      : { localAppData: input.env.LOCALAPPDATA }),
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

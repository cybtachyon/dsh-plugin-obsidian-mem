/**
 * HostFacts is the one set of host facts behind uvx resolution, the OS-keyed
 * uv install, child env, and the OS-split kill path (PLAN-winuv TASK-009).
 * The service composes the record once from its injected seams and forwards
 * it to the launcher and the resolver, so no component re-reads process
 * facts ad hoc and the Node platform string is classified exactly once by
 * core `hostPlatform()`. The Data Clump this names: `platform`, `env`, and
 * `home` traveled as three loose fields through ObsidianMemHooks, the
 * service fields, MilvusLauncherOptions, and ResolveUvxInput.
 * @module dsh-plugin-obsidian-mem/service/host-facts
 */

import { homedir as osHomedir } from 'node:os'

import { hostPlatform, type HostPlatform } from '../../core/lib/index.js'

/** HostFacts is the classified platform plus the env and home it runs with. */
export interface HostFacts {
  /** OS family, already classified by core {@link hostPlatform}. */
  platform: HostPlatform
  /**
   * Env the uvx resolver probes (PATH and LOCALAPPDATA, read with a
   * case-insensitive fallback in milvus/uv.ts) and every child inherits.
   */
  env: NodeJS.ProcessEnv
  /** User home: `%USERPROFILE%` on Windows, `$HOME` elsewhere. */
  home: string
}

/**
 * DefaultHostFacts reads the ambient process facts: the fallback for a
 * launcher or service built without an injected fact set. Unit tiers
 * inject a record instead, so nothing else reads `process` directly.
 */
export function defaultHostFacts(): HostFacts {
  return {
    platform: hostPlatform(process.platform),
    env: process.env,
    home: osHomedir(),
  }
}

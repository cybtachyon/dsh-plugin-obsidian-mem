import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import type { HostPlatform } from '../../core/lib/index.js'
import { defaultIsExecutable, resolveUvx } from '../src/milvus/uv.ts'

/**
 * Unit tests for the one uvx resolver (PLAN-winuv TASK-002): candidate
 * order, per-OS executable names, and the Windows-only scoop and WinGet
 * shim directories are asserted through an injected isExecutable over
 * injected env/home, so this tier probes no real filesystem for resolution
 * and needs no Windows host. Only the default probe touches the fs, on a
 * temp-dir fixture.
 */

/** ProbeStub records every probed path and answers a fixed allow-list. */
function probeStub(executables: readonly string[]): {
  probed: string[]
  isExecutable: (path: string, platform: HostPlatform) => boolean
} {
  const probed: string[] = []
  const allowed = new Set(executables)
  return {
    probed,
    isExecutable: (path) => {
      probed.push(path)
      return allowed.has(path)
    },
  }
}

const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('resolveUvx override (TASK-014)', () => {
  it('returns a non-empty override verbatim without probing anything', () => {
    // The PATH hit is executable on purpose: the named path must win even
    // over a discovered binary, and the probe must never be consulted.
    const pathHit = join('/opt/uv/bin', 'uvx')
    const probe = probeStub([pathHit])

    const found = resolveUvx({
      platform: 'linux',
      env: { PATH: '/opt/uv/bin:/usr/bin' },
      home: '/home/u',
      isExecutable: probe.isExecutable,
      override: '/custom/place/uvx',
    })

    expect(found).toBe('/custom/place/uvx')
    expect(probe.probed).toEqual([])
  })

  it('falls through to the sweep for the empty-string unset sentinel', () => {
    const pathHit = join('/opt/uv/bin', 'uvx')
    const probe = probeStub([pathHit])

    const found = resolveUvx({
      platform: 'linux',
      env: { PATH: '/opt/uv/bin:/usr/bin' },
      home: '/home/u',
      isExecutable: probe.isExecutable,
      override: '',
    })

    expect(found).toBe(pathHit)
  })

  it('falls through to the sweep when the override is omitted', () => {
    const pathHit = join('/opt/uv/bin', 'uvx')
    const probe = probeStub([pathHit])

    const found = resolveUvx({
      platform: 'linux',
      env: { PATH: '/opt/uv/bin:/usr/bin' },
      home: '/home/u',
      isExecutable: probe.isExecutable,
    })

    expect(found).toBe(pathHit)
  })
})

describe('resolveUvx PATH order', () => {
  it('prefers a PATH hit over ~/.local/bin on Linux', () => {
    const home = '/home/u'
    const pathHit = join('/opt/uv/bin', 'uvx')
    const localHit = join(home, '.local', 'bin', 'uvx')
    const probe = probeStub([pathHit, localHit])

    const found = resolveUvx({
      platform: 'linux',
      env: { PATH: '/opt/uv/bin:/usr/bin' },
      home,
      isExecutable: probe.isExecutable,
    })

    expect(found).toBe(pathHit)
    expect(probe.probed[0]).toBe(pathHit)
  })
})

describe('resolveUvx on Windows', () => {
  const home = 'C:\\Users\\u'

  it('probes uvx.exe names only, never a bare uvx', () => {
    const probe = probeStub([])

    resolveUvx({
      platform: 'windows',
      env: { PATH: 'C:\\tools\\uv;C:\\Windows', LOCALAPPDATA: 'C:\\Users\\u\\AppData\\Local' },
      home,
      isExecutable: probe.isExecutable,
    })

    expect(probe.probed.length).toBeGreaterThan(0)
    expect(probe.probed.every((candidate) => candidate.endsWith('uvx.exe'))).toBe(true)
  })

  it('finds uvx.exe on a PATH entry', () => {
    const pathHit = join('C:\\tools\\uv', 'uvx.exe')
    const probe = probeStub([pathHit])

    const found = resolveUvx({
      platform: 'windows',
      env: { PATH: 'C:\\tools\\uv;C:\\Windows' },
      home,
      isExecutable: probe.isExecutable,
    })

    expect(found).toBe(pathHit)
  })

  it('finds a scoop shim when PATH lacks uv', () => {
    const shim = join(home, 'scoop', 'shims', 'uvx.exe')
    const probe = probeStub([shim])

    const found = resolveUvx({
      platform: 'windows',
      env: { PATH: 'C:\\Windows' },
      home,
      isExecutable: probe.isExecutable,
    })

    expect(found).toBe(shim)
  })

  it('finds a WinGet Links shim when PATH and scoop lack uv and LOCALAPPDATA is set', () => {
    const localAppData = 'C:\\Users\\u\\AppData\\Local'
    const link = join(localAppData, 'Microsoft', 'WinGet', 'Links', 'uvx.exe')
    const probe = probeStub([link])

    const found = resolveUvx({
      platform: 'windows',
      env: { PATH: 'C:\\Windows', LOCALAPPDATA: localAppData },
      home,
      isExecutable: probe.isExecutable,
    })

    expect(found).toBe(link)
  })

  it('skips the WinGet Links directory when LOCALAPPDATA is absent', () => {
    const probe = probeStub([])

    resolveUvx({
      platform: 'windows',
      env: { PATH: 'C:\\Windows' },
      home,
      isExecutable: probe.isExecutable,
    })

    expect(probe.probed.some((candidate) => candidate.includes('WinGet'))).toBe(false)
  })
})

describe('resolveUvx env key casing', () => {
  const home = 'C:\\Users\\u'

  it('reads a Path-spelled PATH value on a hand-built Windows env', () => {
    // Win32 documents the variable as `Path`; an env built by hand can use
    // that spelling even though process.env itself is case-insensitive.
    const pathHit = join('C:\\tools\\uv', 'uvx.exe')
    const probe = probeStub([pathHit])

    const found = resolveUvx({
      platform: 'windows',
      env: { Path: 'C:\\tools\\uv;C:\\Windows' },
      home,
      isExecutable: probe.isExecutable,
    })

    expect(found).toBe(pathHit)
  })

  it('reads a LocalAppData-spelled value for the WinGet Links candidate', () => {
    const localAppData = 'C:\\Users\\u\\AppData\\Local'
    const link = join(localAppData, 'Microsoft', 'WinGet', 'Links', 'uvx.exe')
    const probe = probeStub([link])

    const found = resolveUvx({
      platform: 'windows',
      env: { PATH: 'C:\\Windows', LocalAppData: localAppData },
      home,
      isExecutable: probe.isExecutable,
    })

    expect(found).toBe(link)
  })

  it('prefers the exact PATH key over a case-variant spelling', () => {
    // Determinism rule: with both spellings present, only the exact one is
    // read, so the variant's directory never enters the candidate list.
    const variantHit = join('/opt/uv/bin', 'uvx')
    const probe = probeStub([variantHit])

    const found = resolveUvx({
      platform: 'linux',
      env: { PATH: '/usr/bin', Path: '/opt/uv/bin' },
      home: '/home/u',
      isExecutable: probe.isExecutable,
    })

    expect(found).toBeNull()
    expect(probe.probed).not.toContain(variantHit)
  })
})

describe('resolveUvx directory breadth', () => {
  it('never probes scoop or WinGet directories on Linux', () => {
    const probe = probeStub([])

    resolveUvx({
      platform: 'linux',
      env: { PATH: '/usr/bin', LOCALAPPDATA: '/home/u/AppData/Local' },
      home: '/home/u',
      isExecutable: probe.isExecutable,
    })

    expect(probe.probed.some((candidate) => /scoop|WinGet/.test(candidate))).toBe(false)
  })
})

describe('resolveUvx when uv is absent', () => {
  it('reads no executable candidate as null with no throw', () => {
    const probe = probeStub([])

    const found = resolveUvx({
      platform: 'linux',
      env: {},
      home: '/home/u',
      isExecutable: probe.isExecutable,
    })

    expect(probe.probed.length).toBeGreaterThan(0)
    expect(found).toBeNull()
  })

  it('falls back to the default probe when isExecutable is omitted', () => {
    // A real executable file in a real PATH entry: the only way to prove
    // the default wiring without a Windows host or a stub.
    const dir = mkdtempSync(join(tmpdir(), 'uv-resolve-'))
    tempDirs.push(dir)
    const uvx = join(dir, 'uvx')
    writeFileSync(uvx, '#!/bin/sh\n')
    chmodSync(uvx, 0o755)

    const found = resolveUvx({ platform: 'linux', env: { PATH: dir }, home: '/home/u' })

    expect(found).toBe(uvx)
  })
})

describe('defaultIsExecutable', () => {
  it('never throws for a nonexistent path on either platform', () => {
    const probe = defaultIsExecutable()
    const missing = join(tmpdir(), 'obsidian-mem-no-such-uvx-file')

    expect(probe(missing, 'linux')).toBe(false)
    expect(probe(missing, 'macos')).toBe(false)
    expect(probe(missing, 'windows')).toBe(false)
  })

  it('reads an existing file as found on Windows and missing on Linux without the exec bit', () => {
    const dir = mkdtempSync(join(tmpdir(), 'uv-probe-'))
    tempDirs.push(dir)
    const file = join(dir, 'uvx.exe')
    writeFileSync(file, '')
    const probe = defaultIsExecutable()

    // F_OK (Windows): existence alone; X_OK (Linux): the exec bit, unset here.
    expect(probe(file, 'windows')).toBe(true)
    expect(probe(file, 'linux')).toBe(false)

    chmodSync(file, 0o755)
    expect(probe(file, 'linux')).toBe(true)
  })
})

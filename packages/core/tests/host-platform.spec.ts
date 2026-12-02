import { describe, expect, it } from 'vitest'
import * as core from '../src/index.ts'
import {
  HOST_PLATFORM_BY_NODE_PLATFORM,
  hostPlatform,
  pathDelimiter,
  splitPathEntries,
  uvCandidateDirectories,
  uvCandidatePaths,
  uvExecutableNames,
  uvInstallCommand,
  UV_INSTALL_SCRIPT_UNIX,
  UV_INSTALL_SCRIPT_WINDOWS,
} from '../src/host-platform.ts'
import type { UvCandidateInput } from '../src/host-platform.ts'

/** UnixJoin joins with the POSIX separator on any host, standing in for node:path join. */
function unixJoin(base: string, ...segments: string[]): string {
  return [base, ...segments].join('/')
}

/** WinJoin joins with the Windows separator on any host, standing in for node:path win32 join. */
function winJoin(base: string, ...segments: string[]): string {
  return [base, ...segments].join('\\')
}

/** UnixInput is a linux candidate input with home /home/me and two PATH entries. */
function unixInput(over: Partial<UvCandidateInput> = {}): UvCandidateInput {
  return {
    pathEntries: ['/usr/bin', '/opt/bin'],
    home: '/home/me',
    platform: 'linux',
    joinPath: unixJoin,
    ...over,
  }
}

/** WinInput is a windows candidate input with a PATH entry, USERPROFILE home, and LOCALAPPDATA. */
function winInput(over: Partial<UvCandidateInput> = {}): UvCandidateInput {
  return {
    pathEntries: ['C:\\Windows\\system32'],
    home: 'C:\\Users\\me',
    platform: 'windows',
    localAppData: 'C:\\Users\\me\\AppData\\Local',
    joinPath: winJoin,
    ...over,
  }
}

describe('hostPlatform', () => {
  it('maps the three Node platform strings of the osMap', () => {
    expect(hostPlatform('linux')).toBe('linux')
    expect(hostPlatform('win32')).toBe('windows')
    expect(hostPlatform('darwin')).toBe('macos')
  })

  it('reads an unknown platform as linux, like the reference fallback', () => {
    expect(hostPlatform('freebsd')).toBe('linux')
    expect(hostPlatform('')).toBe('linux')
  })

  it('ships the osMap with exactly the three known rows', () => {
    expect(HOST_PLATFORM_BY_NODE_PLATFORM).toEqual({
      linux: 'linux',
      win32: 'windows',
      darwin: 'macos',
    })
  })
})

describe('pathDelimiter and splitPathEntries', () => {
  it('delimits windows with ; and unix with :', () => {
    expect(pathDelimiter('windows')).toBe(';')
    expect(pathDelimiter('linux')).toBe(':')
    expect(pathDelimiter('macos')).toBe(':')
  })

  it('splits a windows PATH on ; and a linux PATH on :', () => {
    expect(
      splitPathEntries('C:\\Windows\\system32;C:\\Users\\me\\.local\\bin', 'windows'),
    ).toEqual(['C:\\Windows\\system32', 'C:\\Users\\me\\.local\\bin'])
    expect(splitPathEntries('/usr/local/bin:/usr/bin', 'linux')).toEqual([
      '/usr/local/bin',
      '/usr/bin',
    ])
  })

  it('keeps the other OS delimiter inside an entry', () => {
    expect(splitPathEntries('a;b', 'linux')).toEqual(['a;b'])
    expect(splitPathEntries('a:b', 'windows')).toEqual(['a:b'])
  })

  it('drops empty segments and reads an empty value as no entries', () => {
    expect(splitPathEntries('', 'linux')).toEqual([])
    expect(splitPathEntries('/a::/b', 'linux')).toEqual(['/a', '/b'])
    expect(splitPathEntries(';;', 'windows')).toEqual([])
  })
})

describe('uvExecutableNames', () => {
  it('names uvx.exe on windows and uvx elsewhere', () => {
    expect(uvExecutableNames('windows')).toEqual(['uvx.exe'])
    expect(uvExecutableNames('linux')).toEqual(['uvx'])
    expect(uvExecutableNames('macos')).toEqual(['uvx'])
  })
})

describe('uv install scripts', () => {
  it('carry the astral installer URLs', () => {
    expect(UV_INSTALL_SCRIPT_UNIX).toBe('https://astral.sh/uv/install.sh')
    expect(UV_INSTALL_SCRIPT_WINDOWS).toBe('https://astral.sh/uv/install.ps1')
  })
})

describe('uvInstallCommand', () => {
  it('runs sh with the curl one-liner on linux and macos', () => {
    for (const platform of ['linux', 'macos'] as const) {
      expect(uvInstallCommand(platform)).toEqual({
        command: 'sh',
        args: ['-c', 'curl -LsSf https://astral.sh/uv/install.sh | sh'],
        manualHint: 'curl -LsSf https://astral.sh/uv/install.sh | sh',
      })
    }
  })

  it('runs powershell.exe with the irm one-liner on windows', () => {
    expect(uvInstallCommand('windows')).toEqual({
      command: 'powershell.exe',
      args: [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-Command',
        'irm https://astral.sh/uv/install.ps1 | iex',
      ],
      manualHint: 'powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"',
    })
  })

  it('never names sh or curl on windows', () => {
    const windows = uvInstallCommand('windows')
    const invocation = [windows.command, ...windows.args, windows.manualHint].join(' ')
    expect(invocation).not.toMatch(/(^|\s)sh(\s|$)/)
    expect(invocation).not.toContain('curl')
  })

  it('keeps macos and linux identical and distinct from windows', () => {
    expect(uvInstallCommand('macos')).toEqual(uvInstallCommand('linux'))
    expect(uvInstallCommand('windows').command).not.toBe(uvInstallCommand('macos').command)
  })
})

describe('uvCandidateDirectories', () => {
  it('lists PATH entries first, then ~/.local/bin, on linux', () => {
    expect(
      uvCandidateDirectories({
        pathEntries: ['/usr/bin', '/opt/bin'],
        home: '/home/me',
        platform: 'linux',
        joinPath: unixJoin,
      }),
    ).toEqual(['/usr/bin', '/opt/bin', '/home/me/.local/bin'])
  })

  it('adds the scoop and WinGet directories after ~/.local/bin on windows', () => {
    expect(uvCandidateDirectories(winInput())).toEqual([
      'C:\\Windows\\system32',
      'C:\\Users\\me\\.local\\bin',
      'C:\\Users\\me\\scoop\\shims',
      'C:\\Users\\me\\AppData\\Local\\Microsoft\\WinGet\\Links',
    ])
  })

  it('omits the WinGet directory without localAppData and both extras off windows', () => {
    const { localAppData: _localAppData, ...withoutLocalAppData } = winInput()
    expect(uvCandidateDirectories(withoutLocalAppData)).toEqual([
      'C:\\Windows\\system32',
      'C:\\Users\\me\\.local\\bin',
      'C:\\Users\\me\\scoop\\shims',
    ])
    expect(uvCandidateDirectories(unixInput({ platform: 'macos' }))).toEqual([
      '/usr/bin',
      '/opt/bin',
      '/home/me/.local/bin',
    ])
  })

  it('de-duplicates a directory already on PATH, keeping the PATH occurrence', () => {
    expect(
      uvCandidateDirectories(
        unixInput({ pathEntries: ['/home/me/.local/bin', '/usr/bin'] }),
      ),
    ).toEqual(['/home/me/.local/bin', '/usr/bin'])
    expect(
      uvCandidateDirectories(
        winInput({ pathEntries: ['C:\\Users\\me\\.local\\bin', 'C:\\Windows\\system32'] }),
      ),
    ).toEqual([
      'C:\\Users\\me\\.local\\bin',
      'C:\\Windows\\system32',
      'C:\\Users\\me\\scoop\\shims',
      'C:\\Users\\me\\AppData\\Local\\Microsoft\\WinGet\\Links',
    ])
  })

  it('drops empty PATH entries', () => {
    expect(
      uvCandidateDirectories(unixInput({ pathEntries: ['', '/usr/bin', ''] })),
    ).toEqual(['/usr/bin', '/home/me/.local/bin'])
  })
})

describe('uvCandidatePaths', () => {
  it('crosses the candidate directories with uvx.exe on windows', () => {
    expect(uvCandidatePaths(winInput())).toEqual([
      'C:\\Windows\\system32\\uvx.exe',
      'C:\\Users\\me\\.local\\bin\\uvx.exe',
      'C:\\Users\\me\\scoop\\shims\\uvx.exe',
      'C:\\Users\\me\\AppData\\Local\\Microsoft\\WinGet\\Links\\uvx.exe',
    ])
  })

  it('crosses the candidate directories with uvx on linux', () => {
    expect(uvCandidatePaths(unixInput())).toEqual([
      '/usr/bin/uvx',
      '/opt/bin/uvx',
      '/home/me/.local/bin/uvx',
    ])
  })
})

describe('core barrel', () => {
  it('re-exports the host-platform module from the package root', () => {
    expect(core.hostPlatform).toBe(hostPlatform)
    expect(core.uvCandidatePaths).toBe(uvCandidatePaths)
    expect(core.UV_INSTALL_SCRIPT_WINDOWS).toBe(UV_INSTALL_SCRIPT_WINDOWS)
  })
})

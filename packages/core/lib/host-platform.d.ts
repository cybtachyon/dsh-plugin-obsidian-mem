/**
 * Host-platform facts and OS-keyed uv prerequisite data: the pure half of the
 * cross-platform Milvus-Lite prerequisite story (PLAN-winuv TASK-001). Turns a
 * Node platform string into a HostPlatform, splits PATH with the host's own
 * delimiter, names the uv executable per OS, carries the per-OS uv installer
 * command, and enumerates the directories a `uvx` may be found in. Every
 * input (platform, environment values, home) arrives as a parameter and the
 * module imports nothing, not even `node:path`: directory and file joining
 * goes through the caller-supplied `joinPath` callback (the caller passes
 * `node:path`'s `join`), so the service layer keeps the only `node:` imports.
 * The service launcher and resolver consume these facts; nothing here reads
 * the environment or spawns a process.
 * @module dsh-plugin-obsidian-mem/core/host-platform
 */
/** HostPlatform is the OS family this plugin distinguishes for prerequisites. */
export type HostPlatform = 'linux' | 'windows' | 'macos';
/**
 * HOST_PLATFORM_BY_NODE_PLATFORM maps Node `process.platform` strings to the
 * HostPlatform, mirroring the reference osMap in dsh-plugin-local-infer
 * `runHardwareProbes`. Unknown values are not a key: readers apply the
 * {@link hostPlatform} fallback.
 */
export declare const HOST_PLATFORM_BY_NODE_PLATFORM: Record<string, HostPlatform>;
/**
 * HostPlatform classifies a Node platform string; anything outside
 * {@link HOST_PLATFORM_BY_NODE_PLATFORM} reads as `linux`, like the reference
 * `?? 'linux'` fallback.
 * @param nodePlatform - a Node `process.platform` value.
 */
export declare function hostPlatform(nodePlatform: string): HostPlatform;
/** PathDelimiter returns the PATH entry separator for the OS. */
export declare function pathDelimiter(platform: HostPlatform): ';' | ':';
/**
 * SplitPathEntries splits a PATH value on the OS delimiter and drops empty
 * segments. Never uses the running host's `path.delimiter`, so a unit test on
 * Linux reads a Windows PATH value faithfully.
 * @param pathValue - a raw PATH environment value, possibly `''`.
 * @param platform - the OS whose delimiter the value is written with.
 */
export declare function splitPathEntries(pathValue: string, platform: HostPlatform): string[];
/** UvExecutableNames returns the file names a uvx install answers under. */
export declare function uvExecutableNames(platform: HostPlatform): readonly string[];
/** UV_INSTALL_SCRIPT_UNIX is the astral installer script for Linux and macOS. */
export declare const UV_INSTALL_SCRIPT_UNIX = "https://astral.sh/uv/install.sh";
/** UV_INSTALL_SCRIPT_WINDOWS is the astral installer script for Windows. */
export declare const UV_INSTALL_SCRIPT_WINDOWS = "https://astral.sh/uv/install.ps1";
/** UvInstallCommand is one OS's uv auto-install invocation plus its manual copy. */
export interface UvInstallCommand {
    command: string;
    args: readonly string[];
    /** ManualHint is the copy/paste one-liner for that OS, for error messages. */
    manualHint: string;
}
/** UvInstallCommand returns the OS's uv installer invocation from the per-OS table. */
export declare function uvInstallCommand(platform: HostPlatform): UvInstallCommand;
/** UvCandidateInput is everything uvCandidateDirectories and uvCandidatePaths read. */
export interface UvCandidateInput {
    /** PathEntries are PATH directories in PATH order; empty entries are dropped. */
    pathEntries: readonly string[];
    /** Home is the user home: `%USERPROFILE%` on Windows, `$HOME` elsewhere. */
    home: string;
    platform: HostPlatform;
    /** LocalAppData is the `%LOCALAPPDATA%` value; Windows WinGet candidates only. */
    localAppData?: string;
    /** JoinPath is the caller's path joiner (`node:path`'s `join` for callers). */
    joinPath: (base: string, ...segments: string[]) => string;
}
/**
 * UvCandidateDirectories lists the directories a `uvx` may live in, in probe
 * order: PATH entries first, then the uv installer target `~/.local/bin`,
 * then, on Windows only, `~\scoop\shims` and
 * `%LOCALAPPDATA%\Microsoft\WinGet\Links` (the last only when `localAppData`
 * is supplied). Joining goes through {@link UvCandidateInput.joinPath}: core
 * never imports `node:path`. De-duplication is exact string equality keeping
 * the first occurrence, so a directory already on PATH is not probed twice;
 * a case-variant on Windows stays a second entry and costs one extra probe.
 * A custom `UV_INSTALL_DIR` needs no special case here: the installer adds it
 * to PATH, and the `uvxPath` config knob overrides resolution outright.
 * @param input - PATH entries, home, platform, optional `%LOCALAPPDATA%`, and the joiner.
 */
export declare function uvCandidateDirectories(input: UvCandidateInput): string[];
/**
 * UvCandidatePaths crosses {@link uvCandidateDirectories} with
 * {@link uvExecutableNames} through the same `joinPath`, in the same probe
 * order, so a caller can probe each path for executability.
 * @param input - the same input {@link uvCandidateDirectories} reads.
 */
export declare function uvCandidatePaths(input: UvCandidateInput): string[];
//# sourceMappingURL=host-platform.d.ts.map

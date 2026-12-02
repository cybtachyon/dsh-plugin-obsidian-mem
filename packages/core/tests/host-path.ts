/**
 * Test-only helper: rewrite '/'-spelled fixture paths into the runner's own
 * path form, so hand-built fixtures that flow through node:path-based
 * production code (join, normalize, relative, sep) are native strings on
 * every OS. Identity on POSIX runners; a '/'-to-'\' rewrite on win32, which
 * is exactly what win32.normalize and win32.join do to a clean
 * '/'-separated template. Real-filesystem tests skip this: their paths come
 * from mkdtemp and node:path already, so they are host-native by birth.
 * @module dsh-plugin-obsidian-mem/core/tests/host-path
 */

/**
 * HostPath converts a '/'-separated fixture path to the runner's separator.
 * Use it on every path-shaped literal that is passed to production code or
 * compared against a production-computed path; leave pure-string fixtures
 * (URLs, git-report bodies, opaque note-relative names) unwrapped.
 * @param path - a '/'-separated absolute fixture path or template result.
 */
export function hostPath(path: string): string {
  return process.platform === 'win32' ? path.replaceAll('/', '\\') : path
}

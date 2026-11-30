/**
 * The one dot-path walker pair of the repo, shared across the bundle boundary
 * (PLAN-findings-ledger TASK-006 for the read, TASK-007 for the write). Zero
 * imports and zero node dependency: the client card value-imports this leaf
 * module (never the barrel) so the walks inline into `dsh/client.js` without
 * dragging any node-dependent core module along.
 * @module dsh-plugin-obsidian-mem/core/object-path
 */

// IsContainer is the shape the walkers descend: a non-null object that is not
// an array. One predicate so the read refusal and the write replacement can
// never disagree about what counts as a group.
function isContainer(value: unknown): boolean {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * PickPath walks one dot-path through a nested object and answers the leaf.
 * A missing or non-object intermediate (null, a scalar, or an array) answers
 * undefined, so callers never distinguish "absent" from "not a container".
 * An empty path looks up the `''` key at the root; it is not a root echo.
 */
export function pickPath(source: unknown, path: string): unknown {
  let current: unknown = source
  for (const part of path.split('.')) {
    if (!isContainer(current)) return undefined
    current = (current as Record<string, unknown>)[part]
  }
  return current
}

/**
 * SetPath writes one dot-path onto a nested object, the write counterpart of
 * {@link pickPath}: a group the path names that is absent or not a container
 * becomes a fresh object, and one already there is written into so its
 * siblings survive. The card folds its draft rows into the nested `set` patch
 * and the service folds card overrides onto a resolved config through this one
 * writer, so the nesting rule has no second copy on either end of the wire.
 */
export function setPath(target: Record<string, unknown>, path: string, value: unknown): void {
  const parts = path.split('.')
  let node = target
  for (const part of parts.slice(0, -1)) {
    const existing = node[part]
    const nested = isContainer(existing) ? existing as Record<string, unknown> : {}
    node[part] = nested
    node = nested
  }
  node[parts[parts.length - 1]!] = value
}

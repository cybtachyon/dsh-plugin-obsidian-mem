/**
 * The one dot-path walker pair of the repo, shared across the bundle boundary
 * (PLAN-findings-ledger TASK-006 for the read, TASK-007 for the write). Zero
 * imports and zero node dependency: the client card value-imports this leaf
 * module (never the barrel) so the walks inline into `dsh/client.js` without
 * dragging any node-dependent core module along.
 * @module dsh-plugin-obsidian-mem/core/object-path
 */
/**
 * PickPath walks one dot-path through a nested object and answers the leaf.
 * A missing or non-object intermediate (null, a scalar, or an array) answers
 * undefined, so callers never distinguish "absent" from "not a container".
 * An empty path looks up the `''` key at the root; it is not a root echo.
 */
export declare function pickPath(source: unknown, path: string): unknown;
/**
 * SetPath writes one dot-path onto a nested object, the write counterpart of
 * {@link pickPath}: a group the path names that is absent or not a container
 * becomes a fresh object, and one already there is written into so its
 * siblings survive. The card folds its draft rows into the nested `set` patch
 * and the service folds card overrides onto a resolved config through this one
 * writer, so the nesting rule has no second copy on either end of the wire.
 */
export declare function setPath(target: Record<string, unknown>, path: string, value: unknown): void;
//# sourceMappingURL=object-path.d.ts.map

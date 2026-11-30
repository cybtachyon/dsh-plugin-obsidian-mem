/**
 * The one dot-path walker of the repo, shared across the bundle boundary
 * (PLAN-findings-ledger TASK-006). Zero imports and zero node dependency:
 * the client card value-imports this leaf module (never the barrel) so the
 * walk inlines into `dsh/client.js` without dragging any node-dependent
 * core module along.
 * @module dsh-plugin-obsidian-mem/core/object-path
 */
/**
 * PickPath walks one dot-path through a nested object and answers the leaf.
 * A missing or non-object intermediate (null, a scalar, or an array) answers
 * undefined, so callers never distinguish "absent" from "not a container".
 * An empty path looks up the `''` key at the root; it is not a root echo.
 */
export function pickPath(source, path) {
    let current = source;
    for (const part of path.split('.')) {
        if (typeof current !== 'object' || current === null || Array.isArray(current)) {
            return undefined;
        }
        current = current[part];
    }
    return current;
}
//# sourceMappingURL=object-path.js.map

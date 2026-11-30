# TASK-006 f3-walker-shared-home

Finding F3: `pickFieldPath` (`packages/client/src/sections/configuration.tsx`
~251) and `pickCardSettingsPath`
(`packages/service/src/card-settings.ts` ~28) are the same dot-path
walker across the bundle boundary; a shared module needs a
dependency-free core carrier (TASK-015 option B was rejected for VALUES;
a pure function has no node dependency and inlines fine into the card).

## Decision

Pending questionnaire Q1. Recommended: share via a dependency-free module
that survives the client bundle boundary.

## Plan (share variant)

1. Add `packages/core/src/object-path.ts` exporting
   `pickPath(source: unknown, path: string): unknown`: the dot-path walk,
   a missing or non-object intermediate answers `undefined`. Pure, zero
   imports. Export through `packages/core/src/index.ts`. Add a core spec
   pinning the walk (missing intermediate, non-object intermediate, empty
   path, hit, miss).
2. `card-settings.ts` deletes `pickCardSettingsPath` and calls core
   `pickPath`; keep its doc comment intent on the call sites or the core
   doc.
3. `configuration.tsx` deletes `pickFieldPath` and value-imports
   `pickPath` from `../../core/lib/object-path.js` (the ONLY runtime value
   import from core in the client; it must be the leaf module path, never
   the barrel, so no node-dependent core module rides the bundle).
4. Rebuild `dsh/client.js`; the artifact must carry the inlined walker;
   the existing `configuration.spec.ts` placeholder pins keep passing
   unchanged.
5. AGENTS.md client bullet: note the one sanctioned core value import and
   why a leaf-only import keeps the bundle node-free.

## Definition of Done

- One walker in the repo (`grep -rn "pickFieldPath\|pickCardSettingsPath"`
  prints nothing).
- The card bundle builds; `pnpm build` twice zero drift; a grep of
  `dsh/client.js` proves no `node:` specifier rode in.
- Gates: build, `pnpm test`, `pnpm lint`, prek. One commit
  (`refactor(core,client,service): ...`).

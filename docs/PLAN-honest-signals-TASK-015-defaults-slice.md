# TASK-015 defaults-slice

Kill the recurring budget-default re-authoring: derive the card's placeholder
digits from a single host-owned source instead of literals.

Ground: the seven `budgets.*` placeholders in
`packages/client/src/sections/configuration.tsx:92-142` ('6', '1200', '2860',
'40000', '2', '350', '3') are hand-copied digits, pinned by
`packages/client/tests/configuration.spec.ts:188-196` against
`DEFAULT_BUDGETS`. Every re-size forces a three-way edit (config default,
placeholder literal, spec). The note this task's memory audit found says the
"Changing a shipped config default value" section keeps growing because of
exactly this.

DECIDED (Q5): option A, the payload defaults slice. Option B is recorded
below as the rejected alternative.
- A (payload defaults slice): `GET /obsidian-mem/settings` (ui index.ts:799
  `deps.service.cardSettings()`) gains a `defaults` slice carrying the
  resolved default for each CARD_SETTINGS_KEY. The client `CONFIG_FIELDS`
  drop their `placeholder` digits for the budgets group and fill placeholders
  at render time from the fetched defaults. Keeps the digits OUT of the
  tracked `dsh/client.js` artifact.
- B (node-free core module): a small core module exports the card-visible
  default strings; the client imports it (esbuild external-free) and derives
  placeholders at build time. Digits land in the bundle but from one source.

Prefer A (it also removes the digits from the shipped artifact and matches the
"host owns defaults" style). Record the decision in the commit body.

Then:
- Demote the tautological digit pins at configuration.spec.ts:190-196: the
  placeholder now equals the source of truth, so assert the DERIVATION
  (placeholder is populated from the defaults slice / core export) rather
  than a hard-coded digit.
- Split the note's "Changing a shipped config default value" section: see
  TASK-016 (a vault-side note edit, separate).

Definition of Done:
- The seven budget placeholders render from the chosen single source; changing
  a `DEFAULT_BUDGETS` value in core/service is reflected without touching
  configuration.tsx.
- configuration.spec no longer pins raw digits for the budgets group; a new
  pin covers the derivation.
- If A: a ui/service test pins the `defaults` slice shape; `pnpm build` leaves
  the budgets digits out of `dsh/client.js` (grep the artifact for '2860' ->
  absent).
- pnpm build + client/ui/service tests green; emit + client artifact staged.

Dependencies: none.

# TASK-006: prototype high-entropy wake-keyword extraction

Prototype candidate (b) in `packages/core/src/triggers.ts` behind a
clearly marked EXPERIMENT (a new exported harvest function plus a flag or
extra `TriggerInput` field the production indexer does NOT yet set, so
the shipped extraction is byte-identical until the verdict):

- New candidate path: harvest maximal alphanumeric runs from the section
  text matching a token shape (letter-led, 16..64 chars, contains both
  letters and digits; the harvested candidate still passes through
  `isUsableKeyword` — legality has ONE home; if the harvest needs a rule
  isUsableKeyword cannot express, state that in the findings doc rather
  than silently widening it).
- Replay measurement (read-only, like the wake-gate spec's §Pre-flight
  replay): run extractTriggers (heuristic tier only, indexer-identical
  enumeration) over `/home/derek/.dsh/obsidian-mem` with the harvest
  enabled; report wake-array growth per chunk, how many chunks hit the
  96 capacity cap, and total distinct wake vocabulary before/after.
- Unit tests for the harvest predicate in the core tests tier.

Definition of Done: prototype + tests committed (`feat(core):` marked
experimental in the message body), replay numbers recorded in the findings
doc §Candidate evaluations (b).

Depends on: TASK-003.

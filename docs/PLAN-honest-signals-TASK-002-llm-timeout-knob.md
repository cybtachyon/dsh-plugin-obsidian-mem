# TASK-002 llm-timeout-knob

Make the LLM request timeout a named knob (or raise the named constant to at
least the measured p50), and fix the llm-errors remedy line.

Defect: `LLM_REQUEST_TIMEOUT_MS = 15_000` (packages/service/src/llm-refine.ts:61)
kills every call against the configured endpoint, measured at 23,799 ms for
the short refine prompt; real prompts run to the 6,000-char cap
(`LLM_INPUT_CHAR_CAP`, llm-refine.ts:58). The timeout is an unnamed literal on
the hot path.

Also in scope: the audit remedy line (packages/service/src/audit.ts:921)
currently points the `indexer.llm-errors` reader at `llm.enabled` and
`apiKeyEnv`. After TASK-001 the sentinel is honored, so the line must tell the
truth about what actually produces llm-errors: a slow/unreachable endpoint
versus the timeout, the baseUrl, the model name, and the key variable.
Re-word it to name the timeout knob (or constant) first.

DECIDED (Q3): the named config knob. Implement the first shape; the constant
alternative is recorded here only as the rejected option.
- Config knob: add `llm.timeoutMs` (positive integer ms) to the `llm` group in
  packages/service/src/config.ts (defaults + validateLlm-style validation +
  `CARD_SETTINGS_KEYS` around config.ts:213), carry it through `buildIndexer`
  (service.ts:2133) into `LlmRefinerOptions`, use it at llm-refine.ts:177-179;
  add the matching `configuration.tsx` field gated by `llm.enabled`; default >=
  45000 (measured p50 23,799 ms, full prompts are longer).
- Or named constant: raise `LLM_REQUEST_TIMEOUT_MS` to >= 45000 with a comment
  citing the 2026-11-30 measurement.

Definition of Done:
- The chosen shape ships with tests: config validation accepts/rejects per its
  rule; the refiner honors an injected timeout (fake timers or a short
  injected value plus an AbortError count); audit spec pins the new remedy
  wording.
- pnpm build + touched tests green; emit staged.

Dependencies: TASK-001.

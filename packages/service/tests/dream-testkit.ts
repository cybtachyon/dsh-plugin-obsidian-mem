/**
 * Shared dream-launch test doubles (dream-launch TASK-005: one create()
 * builder for every launch assertion). The fake agents gateway records
 * create payloads, followups, and the call order, and its agent double
 * answers ownEvents with a scripted transcript; the session-record
 * builders name the turn/end shapes the failed-turn scan reads.
 */

import { expect } from 'vitest'

import type { DreamAgentHandle, DreamAgentsGateway, DreamAgentPromptScope } from '../src/dream-gateways.ts'

export interface GatewayRecorder {
  gateway: DreamAgentsGateway
  created: Array<{
    sessionId: string
    agentOptions?: { provider?: string; model?: string }
    meta?: { cwd?: string }
    // Widened to the mirror's awaitable setup (PLAN-dream-delegation
    // TASK-004/005): the orchestrator hands create() an async setup, and
    // specs awaiting the captured call must typecheck under the tests tier.
    setup?: (agentCtx: DreamAgentPromptScope) => void | Promise<unknown>
  }>
  followups: unknown[]
  calls: string[]
  disposed: number
}

/**
 * CreatedEntry builds the expected {@link GatewayRecorder.created} entry of
 * one dream launch: the provider/model pair, the dbPath meta bucket, and the
 * prompt-isolation setup the orchestrator always hands create(). The entry
 * SHAPE lives in this one home, so a new create() option is added here, not
 * retyped at every exact-equality pin (dream.spec and service.spec share
 * these pins). `sessionId` takes a literal or an asymmetric matcher.
 */
export function createdEntry(expected: {
  sessionId: unknown
  provider: string
  model: string
  cwd: string
}): Record<string, unknown> {
  return {
    sessionId: expected.sessionId,
    agentOptions: { provider: expected.provider, model: expected.model },
    meta: { cwd: expected.cwd },
    setup: expect.any(Function),
  }
}

export type SessionRecord = { type: string; data?: unknown }

// A real clean dream turn closes with reason kind 'completed' (verified
// against ~/.dsh/sessions transcripts); the double answers ownEvents with
// this unless a test scripts its own transcript.
export const CLEAN_TRANSCRIPT: SessionRecord[] = [
  { type: 'turn/start', data: { turn: 1 } },
  { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
]

export function turnEndRecord(reason: Record<string, unknown>): SessionRecord {
  return { type: 'turn/end', data: { turn: 1, reason } }
}

export function failedTurnError(message: string): SessionRecord {
  return turnEndRecord({ kind: 'error', error: { message, code: 'UNKNOWN' } })
}

export function fakeGateway(options: {
  whenIdle?: () => Promise<void>
  /** Transcript the agent double's ownEvents answers with; defaults to a clean one. */
  sessionEvents?: SessionRecord[]
  /** Replaces the whole session slice; null omits it (TASK-003 defensive path). */
  session?: DreamAgentHandle['agent']['session'] | null
} = {}): GatewayRecorder {
  const recorder: GatewayRecorder = {
    created: [],
    followups: [],
    calls: [],
    disposed: 0,
    gateway: null as never,
  }
  recorder.gateway = {
    async create(createOptions) {
      recorder.created.push(createOptions)
      recorder.calls.push('create')
      const agent: DreamAgentHandle['agent'] = {
        followup: (message: unknown) => {
          recorder.calls.push('followup')
          recorder.followups.push(message)
          return undefined
        },
        whenIdle: async () => {
          recorder.calls.push('whenIdle')
          await (options.whenIdle?.() ?? Promise.resolve())
        },
      }
      if (options.session !== null) {
        agent.session = options.session ?? { ownEvents: () => options.sessionEvents ?? CLEAN_TRANSCRIPT }
      }
      return {
        agent,
        dispose: async () => {
          recorder.calls.push('dispose')
          recorder.disposed += 1
        },
      }
    },
  }
  return recorder
}

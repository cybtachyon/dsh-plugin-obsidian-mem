/**
 * The Index status section: the seam phase and the Milvus backend (mode,
 * address, version, degradation banner with the host's own error text), the
 * indexer progress counters, the embedder model and vectorDim readout, the
 * configured recall budgets, and the two live budget meters.
 *
 * Both meters draw the status poll's live `budgetUsage` readings, so they
 * are readable without running an audit (TASK-012 retired the audit-echo
 * meter and its pre-audit hint): "Recall spend" is Budget A (all four recall
 * paths since the last successful dream or host restart) and "Turn-start
 * memory" is Budget B (the turn-start channel of one development cycle).
 * Past the cap the fill goes red; the remedy pointer lives in the Audit
 * section's callout.
 *
 * While the badge reads `inactive` (the lazy-start decision: activation stays
 * side-effect free until the first memory use), a hint line under the Indexer
 * row says what the state means, so it is not mistaken for lost vaults
 * (PLAN-restart-vaults TASK-004).
 * @module dsh-plugin-obsidian-mem/client/sections/indexStatus
 */

import type { ReactNode } from 'react'
import type { GlobalMemoryIndex } from '../../../service/lib/index.js'
import type { StatusPayload } from '../api.js'
import { budgetPercent, formatAge, formatCount } from '../format.js'
import { renderStateDot, renderTag } from '../primitives.js'
import { react } from '../react.js'
import { RowHint } from '../cardRoot.js'
import {
  HINT_STYLE,
  KEY_STYLE,
  METER_TRACK_STYLE,
  MONO_STYLE,
  ROW_STYLE,
  WARNING_BANNER_STYLE,
  meterFillStyle,
} from '../styles.js'

export interface IndexStatusSectionProps {
  status: StatusPayload | null
}

// The inactive-state explanation (PLAN-restart-vaults TASK-004, questionnaire
// answer 1). The lazy-start badge says the index waits for the first memory
// use; the second clause states the restart fact so the listed vaults are not
// read as lost. indexStatus.spec.ts pins the copy.
const INACTIVE_HINT = 'Index idle: it starts on the first memory use. '
  + 'A restart leaves vaults registered and the index idle; nothing is lost.'

// The meter window captions. Budget A counts every recall path until a
// successful dream or a host restart zeroes the counters. Budget B counts
// only turn-start injections for the current cycle: its clauses mirror the
// window wording the service audit ships (indexStatus.spec.ts pins them
// against BUDGET_CYCLE_WINDOW and BUDGET_CYCLE_RESET), and the tail states
// the TASK-006 fact that every depth-0 root registration zeroes the summed
// counter, so with several live roots the reading covers the last root, not
// host uptime.
const RECALL_SPEND_CAPTION = 'all recall paths, since the last successful dream or host restart'
const TURN_START_CAPTION = 'turn start memory, in this development cycle; '
  + 'a new root session starts a fresh cycle and a host restart clears the counter; '
  + 'with several live roots the window covers since the last root session registered'

export function IndexStatusSection(props: IndexStatusSectionProps): ReactNode {
  const status = props.status
  if (status === null) {
    return <RowHint text="Reading the memory status…" />
  }
  const { milvus, indexer, model, budgets } = status
  return (
    <>
      {(milvus.degraded || status.state === 'degraded') && (
        <div style={WARNING_BANNER_STYLE}>
          {`Index degraded: ${milvus.error ?? 'the Milvus backend reported no detail.'}`}
        </div>
      )}
      <div style={ROW_STYLE}>
        <span style={KEY_STYLE}>Milvus</span>
        {renderStateDot(milvus.degraded ? 'warning' : status.state === 'ready' ? 'done' : 'idle')}
        {renderTag('quiet', milvus.mode)}
        <span style={MONO_STYLE}>
          {milvus.address ?? `spawn ${milvus.dbPath}`}
        </span>
        {milvus.version !== null && renderTag('neutral', `v ${milvus.version}`)}
      </div>
      <div style={ROW_STYLE}>
        <span style={KEY_STYLE}>Indexer</span>
        {indexer === null
          ? <span>not started</span>
          : (
            <>
              {renderTag('success', `${formatCount(indexer.indexed)} indexed`)}
              {renderTag('info', `${formatCount(indexer.pending)} pending`)}
              {indexer.errors > 0
                ? renderTag('danger', `${formatCount(indexer.errors)} errors`)
                : renderTag('quiet', '0 errors')}
            </>
          )}
      </div>
      {status.state === 'inactive' && !milvus.degraded && (
        <RowHint text={INACTIVE_HINT} />
      )}
      <div style={ROW_STYLE}>
        <span style={KEY_STYLE}>Model</span>
        <span style={MONO_STYLE}>{`${model.id} (${model.dtype})`}</span>
        <span style={KEY_STYLE}>vectorDim</span>
        <span>{String(status.vectorDim)}</span>
      </div>
      <div style={ROW_STYLE}>
        <span style={KEY_STYLE}>Budgets</span>
        <span>
          {`turn recall ${formatCount(budgets.turnStartRecallTokens)} t · `
            + `global ${formatCount(budgets.globalMemoryTokens)} t · `
            + `recall spend ${formatCount(budgets.recallSpendTokens)} t · `
            + `topK ${String(budgets.searchTopK)}`}
        </span>
      </div>
      <BudgetMeter
        label="Recall spend"
        index={status.budgetUsage.recallSpend}
        caption={RECALL_SPEND_CAPTION}
      />
      <BudgetMeter
        label="Turn-start memory"
        index={status.budgetUsage.turnStart}
        caption={TURN_START_CAPTION}
      />
      {status.dream.lastDreamAt !== null && (
        <div style={ROW_STYLE}>
          <span style={KEY_STYLE}>Last dream</span>
          <span>{formatAge(status.dream.lastDreamAt, Date.now())}</span>
        </div>
      )}
    </>
  )
}

// BudgetMeter renders one live budget meter: the status poll's
// GlobalMemoryIndex for one budget as a track filled by usage (red past the
// cap) over its window caption. Over budget fills red; the compaction
// remedy pointer lives in the Audit section's callout.
export function BudgetMeter(props: {
  label: string
  index: GlobalMemoryIndex
  caption: string
}): ReactNode {
  const percent = budgetPercent(props.index.usedTokens, props.index.budgetTokens)
  return (
    <>
      <div style={ROW_STYLE}>
        <span style={KEY_STYLE}>{props.label}</span>
        <div
          style={METER_TRACK_STYLE}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
        >
          <div style={meterFillStyle(percent, props.index.overBudget)} />
        </div>
        <span>
          {`${formatCount(props.index.usedTokens)} / ${formatCount(props.index.budgetTokens)} tokens`}
        </span>
      </div>
      <div style={HINT_STYLE}>{props.caption}</div>
    </>
  )
}

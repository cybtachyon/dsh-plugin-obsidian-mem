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
 * @module dsh-plugin-obsidian-mem/client/sections/indexStatus
 */
import type { ReactNode } from 'react';
import type { GlobalMemoryIndex } from '../../../service/lib/index.js';
import type { StatusPayload } from '../api.js';
export interface IndexStatusSectionProps {
    status: StatusPayload | null;
}
export declare function IndexStatusSection(props: IndexStatusSectionProps): ReactNode;
export declare function BudgetMeter(props: {
    label: string;
    index: GlobalMemoryIndex;
    caption: string;
}): ReactNode;
//# sourceMappingURL=indexStatus.d.ts.map

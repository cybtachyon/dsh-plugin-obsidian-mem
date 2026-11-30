/**
 * The Audit section: the read-only doctor pass (GET /obsidian-mem/audit),
 * the view selector for the bounded note rows, the top issues with ISSUE
 * severity above INFO, and the over-budget callout pointing at Dreaming.
 *
 * The audit runs only when the operator asks (it walks the vaults and probes
 * the collection once). Its budget report is Budget B's, so the callout
 * names the turn-start cycle window; the report no longer travels anywhere
 * (the Index section's meters read the live status poll since TASK-012).
 * @module dsh-plugin-obsidian-mem/client/sections/audit
 */
import type { ReactNode } from 'react';
/** Issues above this many are truncated with a counted tail. */
export declare const AUDIT_ISSUES_SHOWN = 8;
/** Note rows above this many are truncated with a counted tail. */
export declare const AUDIT_ROWS_SHOWN = 10;
export declare function AuditSection(): ReactNode;
//# sourceMappingURL=audit.d.ts.map

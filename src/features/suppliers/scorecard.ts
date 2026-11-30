import { addDays, businessDate, daysBetween, formatDate } from '../../lib/format.ts';

/** Matches v_supplier_scorecard: received/closed POs sent on or after _today() - 180. */
export const SUPPLIER_SCORECARD_LOOKBACK_DAYS = 180;

/** Requested visual guides; supplier rating calculations still use business settings. */
export const SUPPLIER_SCORE_GUIDES = [
  { score: 75, label: 'Watch', color: 'var(--butter-800)' },
  { score: 90, label: 'Excellent', color: 'var(--mint-800)' },
] as const;

export function supplierScorecardWindow(today = businessDate()) {
  const from = addDays(today, -SUPPLIER_SCORECARD_LOOKBACK_DAYS);
  return { from, label: `Last ${SUPPLIER_SCORECARD_LOOKBACK_DAYS} Days · POs Sent Since ${formatDate(from)}` };
}

export interface LeadTimeOrder {
  id: number;
  supplier_id: number;
  sent_on: string;
  quoted_lead_days: number | null;
}

/** Average orders, not supplier averages; an unreceived closed PO has no actual lead time. */
export function averageSupplierLeadTimes(
  orders: LeadTimeOrder[],
  receipts: { po_id: number; received_on: string }[],
  supplierIds: number[],
) {
  const active = new Set(supplierIds);
  const first = new Map<number, string>();
  for (const receipt of receipts) {
    if (!first.has(receipt.po_id) || receipt.received_on < first.get(receipt.po_id)!) first.set(receipt.po_id, receipt.received_on);
  }
  const actual: number[] = [];
  const quoted: number[] = [];
  for (const order of orders) {
    if (!active.has(order.supplier_id)) continue;
    const received = first.get(order.id);
    if (received) actual.push(daysBetween(order.sent_on, received));
    if (order.quoted_lead_days != null) quoted.push(Number(order.quoted_lead_days));
  }
  const average = (values: number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  return { actual: average(actual), quoted: average(quoted) };
}

import { useQuery } from '@tanstack/react-query';
import { fetchRows } from '@/features/items/api';
import { queryKeys } from '@/lib/queryKeys';
import { supplierScorecardWindow, type LeadTimeOrder } from './scorecard';

/** Read the same PO cohort as v_supplier_scorecard, retaining each order's weight. */
export function useSupplierLeadTimeOrders() {
  const { from } = supplierScorecardWindow();
  return useQuery({
    queryKey: queryKeys.suppliers.scope('lead-time-orders', { from }),
    queryFn: async () => {
      const orders = await fetchRows<LeadTimeOrder>('purchase_orders', {
        columns: 'id,supplier_id,sent_on,quoted_lead_days',
        in: ['status', ['received', 'closed']], gte: { sent_on: from }, order: [['id']],
      });
      const receipts: { po_id: number; received_on: string }[] = [];
      // Bound each URL and page receipts separately so many partial receipts cannot truncate an order.
      for (let start = 0; start < orders.length; start += 100) {
        receipts.push(...await fetchRows<{ po_id: number; received_on: string }>('po_receipts', {
          columns: 'po_id,received_on', in: ['po_id', orders.slice(start, start + 100).map(order => order.id)], order: [['id']],
        }));
      }
      return { orders, receipts };
    },
  });
}

import { useQuery } from '@tanstack/react-query';
import { fetchRows, toNumber } from '@/features/items/api';
import { addDays, businessDate, daysBetween } from '@/lib/format';
import { queryKeys } from '@/lib/queryKeys';
import type { SortState } from '@/components/DataTable';
import { supabase } from '@/lib/supabase';
import { RpcError } from '@/lib/rpc';
import type { ApBill, ApPayment, PoLine, PoReceipt, PoReceiptLine, PurchaseOrder } from '@/types/domain';

export interface PoView extends PurchaseOrder {
  lines: PoLine[];
  ordered: number;
  received: number;
  cancelled: number;
  /** Still expected: ordered - received - cancelled. */
  open: number;
  /** A sent order with some stock in and some still to come. */
  partial: boolean;
  /** Past its expected date with stock still to come. */
  late: boolean;
  daysLate: number;
}

export function decoratePo(po: PurchaseOrder, lines: PoLine[], today = businessDate()): PoView {
  const ordered = lines.reduce((s, l) => s + toNumber(l.qty_ordered), 0);
  const received = lines.reduce((s, l) => s + toNumber(l.qty_received), 0);
  const cancelled = lines.reduce((s, l) => s + toNumber(l.qty_cancelled), 0);
  const open = Math.max(0, ordered - received - cancelled);
  const isSent = po.status === 'sent';
  const daysLate = isSent && po.expected_on && open > 0 ? Math.max(0, daysBetween(po.expected_on, today)) : 0;
  return { ...po, lines, ordered, received, cancelled, open, partial: isSent && received > 0 && open > 0, late: daysLate > 0, daysLate };
}

/** The status key to show in a StatusBadge. A partly received order reads "Partially received". */
export function poStatusKey(po: Pick<PoView, 'status' | 'partial'>): { status: string; label?: string } {
  if (po.partial) return { status: 'partially_received' };
  if (po.status === 'sent') return { status: 'sent', label: 'Order sent' };
  return { status: po.status };
}

export type OrderTab = 'all' | 'draft' | 'sent' | 'received' | 'closed';
export const ORDER_PAGE_SIZE = 25;
export interface OrderListRow extends Pick<PurchaseOrder, 'id' | 'po_number' | 'status' | 'supplier_id' | 'ship_to_location_id' | 'created_on' | 'sent_on' | 'expected_on' | 'quoted_lead_days' | 'total' | 'source'> {
  supplier_name: string;
  ordered: number;
  received: number;
  partial: boolean;
  days_late: number;
}
interface OrderCounts {
  total_count: number; draft: number; sent: number; received: number; closed: number;
  sent_value: number; late: number; owed: number; overdue: number;
}
const listColumns = 'id,po_number,status,supplier_id,supplier_name,ship_to_location_id,created_on,sent_on,expected_on,quoted_lead_days,total,source,ordered,received,partial,days_late';

export function useOrderPage(tab: OrderTab, page: number, sort: SortState | null, search: string) {
  return useQuery({
    queryKey: queryKeys.purchasing.list({ tab, page, sort, search }),
    queryFn: async () => {
      let q = supabase.from('v_purchase_order_list').select(listColumns, { count: 'exact' });
      if (tab === 'closed') q = q.in('status', ['closed', 'cancelled']);
      else if (tab !== 'all') q = q.eq('status', tab);
      if (search) q = q.ilike('search_text', '%' + search.replace(/[\\%_]/g, '\\$&') + '%');
      if (sort) q = q.order(sort.key === 'supplier' ? 'supplier_name' : sort.key, { ascending: sort.dir === 'asc', nullsFirst: false });
      const start = page * ORDER_PAGE_SIZE;
      const { data, count, error } = await q.order('id', { ascending: false }).range(start, start + ORDER_PAGE_SIZE - 1);
      if (page > 0 && error?.code === 'PGRST103') return { rows: [], total: 0 };
      if (error) throw new RpcError('purchase orders', error.message, { code: error.code });
      return { rows: (data ?? []) as unknown as OrderListRow[], total: count ?? 0 };
    },
  });
}

export function useOrderCounts() {
  return useQuery({
    queryKey: queryKeys.purchasing.scope('counts'),
    queryFn: async () => {
      const { data, error } = await supabase.from('v_purchase_order_counts').select('*').single();
      if (error) throw new RpcError('purchase order counts', error.message, { code: error.code });
      return data as OrderCounts;
    },
  });
}

export function useSupplierOrders(id: number) {
  return useQuery({
    queryKey: queryKeys.purchasing.scope('supplier-orders', { id }), enabled: Number.isFinite(id),
    queryFn: () => fetchRows<OrderListRow>('v_purchase_order_list', { columns: listColumns, eq: { supplier_id: id }, order: [['id', false]] }),
  });
}

/** Receiving uses line-level outstanding quantities to match a barcode across open orders. */
export function useReceivingOrders() {
  return useQuery({
    queryKey: queryKeys.purchasing.scope('receiving-orders'),
    queryFn: async () => {
      const orders = await fetchRows<PurchaseOrder>('purchase_orders', { eq: { status: 'sent' }, order: [['id', false]] });
      const grouped = new Map<number, PoLine[]>();
      for (let i = 0; i < orders.length; i += 100) {
        const ids = orders.slice(i, i + 100).map(order => order.id);
        const lines = await fetchRows<PoLine>('po_lines', { in: ['po_id', ids], order: [['id']] });
        for (const line of lines) {
          const bucket = grouped.get(line.po_id) ?? [];
          bucket.push(line);
          grouped.set(line.po_id, bucket);
        }
      }
      return orders.map(order => decoratePo(order, grouped.get(order.id) ?? []));
    },
  });
}

export interface ReceiptView extends PoReceipt { lines: PoReceiptLine[] }
export interface BillView extends ApBill { payments: ApPayment[] }
export interface PoDetail { po: PoView; receipts: ReceiptView[]; bills: BillView[] }

export function usePurchaseOrder(id: number) {
  return useQuery({
    queryKey: queryKeys.purchasing.detail(id),
    enabled: Number.isFinite(id),
    queryFn: async (): Promise<PoDetail | null> => {
      const pos = await fetchRows<PurchaseOrder>('purchase_orders', { eq: { id } });
      const po = pos[0];
      if (!po) return null;
      const [lines, receipts, bills] = await Promise.all([
        fetchRows<PoLine>('po_lines', { eq: { po_id: id }, order: [['id']] }),
        fetchRows<PoReceipt>('po_receipts', { eq: { po_id: id }, order: [['id']] }),
        fetchRows<ApBill>('ap_bills', { eq: { po_id: id }, order: [['id']] }),
      ]);
      const [receiptLines, payments] = await Promise.all([
        fetchRows<PoReceiptLine>('po_receipt_lines', { in: ['receipt_id', receipts.map((r) => r.id)] }),
        fetchRows<ApPayment>('ap_payments', { in: ['bill_id', bills.map((b) => b.id)], order: [['id']] }),
      ]);
      return {
        po: decoratePo(po, lines),
        receipts: receipts.map((r) => ({ ...r, lines: receiptLines.filter((l) => l.receipt_id === r.id) })),
        bills: bills.map((b) => ({ ...b, payments: payments.filter((p) => p.bill_id === b.id) })),
      };
    },
  });
}



/** Item ids that already sit on a draft purchase order, mapped to the PO number. */
export function useDraftItems() {
  return useQuery({
    queryKey: queryKeys.purchasing.scope('draft-items'),
    queryFn: async (): Promise<Map<number, string>> => {
      const drafts = await fetchRows<Pick<PurchaseOrder, 'id' | 'po_number'>>('purchase_orders', { columns: 'id,po_number', eq: { status: 'draft' } });
      const lines = await fetchRows<Pick<PoLine, 'po_id' | 'item_id'>>('po_lines', { columns: 'po_id,item_id', in: ['po_id', drafts.map((d) => d.id)] });
      const numbers = new Map(drafts.map((d) => [d.id, d.po_number]));
      return new Map(lines.map((l) => [l.item_id, numbers.get(l.po_id) ?? 'a draft']));
    },
  });
}

/** Date an order would arrive if sent today, from the longest lead time of its lines. */
export function estimateExpected(leadDays: number[], from = businessDate()): string | null {
  return leadDays.length ? addDays(from, Math.max(...leadDays)) : null;
}

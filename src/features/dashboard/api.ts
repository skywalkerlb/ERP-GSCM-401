import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { addDays, businessDate, dateRange, formatDate } from '@/lib/format';
import { queryKeys } from '@/lib/queryKeys';
import { RpcError, reports } from '@/lib/rpc';
import { useEventRefresh } from '@/hooks/useRealtimeInvalidation';
import type { OnlineUser } from '@/hooks/usePresence';
import type { AppEvent } from '@/types/domain';

function fail(source: string, e: { message: string; code?: string }): never {
  throw new RpcError(source, e.message, { code: e.code });
}

/* ------------------------------------------------------------------ sales today vs the same weekday last week */

export function useTodaySales(today: string) {
  return useQuery({
    queryKey: queryKeys.sales.scope('dash-today', { today }),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('dashboard_sales_today', { p_today: today }).single();
      if (error) fail('dashboard_sales_today', error);
      return data as { today: string; todayNet: number; lastWeekSoFar: number; lastWeekFullDay: number };
    },
  });
}

/* ------------------------------------------------------------------ gross margin month to date */

export function useDashboardFinancials(today: string) {
  const refresh = useEventRefresh();
  return useQuery({
    ...refresh,
    queryKey: queryKeys.finance.scope('dashboard-financials', { today }),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('dashboard_financials', { p_today: today }).single();
      if (error) fail('dashboard_financials', error);
      return data as { margin: number | null; previous_margin: number | null; inventory: number; previous_inventory: number };
    },
  });
}

/* ------------------------------------------------------------------ orders */

export function useDashboardOrders(today: string) {
  return useQuery({
    queryKey: queryKeys.orders.scope('dash-orders', { today }),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('dashboard_orders', { p_today: today }).single();
      if (error) fail('dashboard_orders', error);
      return data as { open: number; dueSoon: number; newThisWeek: number; total: number; catering: number };
    },
  });
}

/* ------------------------------------------------------------------ waste this week */

export function useWasteWeek(today: string) {
  const refresh = useEventRefresh();
  return useQuery({
    ...refresh,
    queryKey: queryKeys.freshness.scope('dash-waste', { today }),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('dashboard_waste_week', { p_today: today }).single();
      if (error) fail('dashboard_waste_week', error);
      return data as { cost: number; pct: number | null; previous_pct: number | null };
    },
  });
}

/* ------------------------------------------------------------------ 30-day sales trend by shop */

export interface TrendData {
  shops: Array<{ id: number; name: string }>;
  rows: Array<Record<string, string | number>>;
}

export function useSalesTrend(shops: Array<{ id: number; name: string }>) {
  const refresh = useEventRefresh();
  const to = businessDate();
  const ids = shops.map((s) => s.id);
  return useQuery({
    ...refresh,
    queryKey: queryKeys.sales.scope('dash-trend', { ids, to }),
    enabled: shops.length > 0,
    queryFn: async (): Promise<TrendData> => {
      const from = addDays(to, -29);
      const { data, error } = await supabase.rpc('dashboard_net_sales', { p_from: from, p_to: to });
      if (error) fail('dashboard_net_sales', error);
      const amounts = new Map<string, number>();
      for (const r of data as Array<{ business_date: string; location_id: number; net_sales: number }>) {
        amounts.set(r.business_date + '/' + r.location_id, Number(r.net_sales));
      }
      const days = dateRange(from, to);
      const rows = days.map((d) => {
        const row: Record<string, string | number> = { date: d, label: formatDate(d).replace(/, \d{4}$/, '') };
        let total = 0;
        shops.forEach((s) => {
          const v = amounts.get(d + '/' + s.id) ?? 0;
          row[s.name] = v;
          total += v;
        });
        row.total = total;
        return row;
      });
      return { shops, rows };
    },
  });
}

/* ------------------------------------------------------------------ needs attention */

export function useLatePurchaseOrders() {
  return useQuery({
    queryKey: queryKeys.purchasing.scope('dash-late'),
    queryFn: async () => {
      const today = businessDate();
      const { data, error } = await supabase
        .from('purchase_orders')
        .select('id, po_number, expected_on, total, suppliers(name)')
        .eq('status', 'sent')
        .lt('expected_on', today)
        .order('expected_on');
      if (error) fail('purchase_orders', error);
      return ((data ?? []) as unknown as Array<{ id: number; po_number: string; expected_on: string; total: number; suppliers: { name: string } | null }>).map((r) => ({
        id: r.id, po_number: r.po_number, expected_on: r.expected_on, total: r.total, supplier: r.suppliers?.name ?? 'Supplier',
      }));
    },
  });
}

export function useMrpExpedites() {
  return useQuery({
    queryKey: queryKeys.mrp.scope('dash-expedite'),
    queryFn: async () => {
      const rows = await reports.mrpWeekly({ weeks: 4, include_forecast: false });
      const byItem = new Map<number, (typeof rows)[number]>();
      for (const r of rows) {
        if (!r.is_expedite) continue;
        const cur = byItem.get(r.item_id);
        if (!cur || (r.order_by_date ?? '') < (cur.order_by_date ?? '')) byItem.set(r.item_id, r);
      }
      return [...byItem.values()].sort((a, b) => (a.order_by_date ?? '').localeCompare(b.order_by_date ?? ''));
    },
  });
}

/* ------------------------------------------------------------------ live activity feed */

export function useActivityFeed(limit = 20) {
  return useQuery({
    queryKey: queryKeys.events.list({ limit }),
    queryFn: async (): Promise<AppEvent[]> => {
      const { data, error } = await supabase.from('app_events').select('*').neq('topic', 'inventory.changed').order('at', { ascending: false }).order('id', { ascending: false }).limit(limit);
      if (error) fail('app_events', error);
      return (data ?? []) as AppEvent[];
    },
  });
}

/* ------------------------------------------------------------------ who is online */

interface PresenceMeta {
  user_id?: string;
  name: string;
  role: string;
  location_id: number | null;
}

/**
 * Reads the presence channel the app shell already joined ("glazed-presence") without joining it again. Presence
 * callbacks cannot be added to a channel that is already subscribed, so this samples its state every few seconds.
 */
export function useOnlineNow(myUserId: string | null, intervalMs = 3000): OnlineUser[] {
  const [users, setUsers] = useState<OnlineUser[]>([]);
  useEffect(() => {
    function read() {
      const channel = supabase.getChannels().find((c) => c.topic === 'realtime:glazed-presence');
      if (!channel) {
        setUsers((prev) => (prev.length ? [] : prev));
        return;
      }
      const state = channel.presenceState<PresenceMeta>();
      const byUser = new Map<string, OnlineUser>();
      for (const metas of Object.values(state)) {
        for (const m of metas) {
          if (!m.user_id) continue;
          byUser.set(m.user_id, { userId: m.user_id, name: m.name, role: m.role, locationId: m.location_id ?? null, isMe: m.user_id === myUserId });
        }
      }
      const next = [...byUser.values()].sort((a, b) => Number(b.isMe) - Number(a.isMe) || a.name.localeCompare(b.name));
      setUsers((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    }
    read();
    const t = window.setInterval(read, intervalMs);
    return () => window.clearInterval(t);
  }, [myUserId, intervalMs]);
  return users;
}

/** Re-renders every `ms` so relative times ("2 min ago") stay current. */
export function useNow(ms = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), ms);
    return () => window.clearInterval(t);
  }, [ms]);
  return now;
}

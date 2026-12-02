import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/Button';
import { Alert } from '@/components/Alert';
import { Badge } from '@/components/Badge';
import { Card } from '@/components/Card';
import { EmptyState } from '@/components/EmptyState';
import { Icon, type IconName } from '@/components/Icon';
import { PageHeader } from '@/components/PageHeader';
import { SkeletonLines } from '@/components/Skeleton';
import { StatCard, type StatCardProps } from '@/components/StatCard';
import { useApBills } from '@/features/finance/api';
import { useItemAvailability, useReorderAnalysis } from '@/features/reports/api';
import '@/features/reports/insights.css';
import { useAuth } from '@/hooks/useAuth';
import { useSelectedLocation } from '@/hooks/useLocations';
import { businessDate, businessNowParts, daysBetween, formatDate, formatDateTime, formatItemQty, formatMoney, formatNumber, formatPct, formatRelative, initials, sentenceCase } from '@/lib/format';
import { rpcErrorMessage } from '@/lib/rpc';
import {
  useActivityFeed, useDashboardFinancials, useLatePurchaseOrders, useMrpExpedites, useNow, useOnlineNow, useDashboardOrders,
  useTodaySales, useWasteWeek,
} from './api';
import './dashboard.css';

function greeting(hour: number): string {
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

function weekdayName(ymd: string): string {
  return new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${ymd}T00:00:00Z`));
}

type Delta = Pick<StatCardProps, 'delta' | 'trend'>;

/** Percent change as an arrow and an unsigned figure. */
function pctDelta(cur: number, base: number): Delta {
  if (!base) return {};
  const d = (cur - base) / Math.abs(base);
  return { delta: formatPct(Math.abs(d), 1), trend: d > 0.0005 ? 'up' : d < -0.0005 ? 'down' : 'flat' };
}

interface FigureQuery {
  isLoading: boolean;
  isError: boolean;
  isFetching: boolean;
  dataUpdatedAt: number;
  refetch: () => Promise<unknown>;
}
const SalesTrendCard = lazy(() => import('./SalesTrendCard'));

export default function DashboardPage() {
  const { user } = useAuth();
  const { shops } = useSelectedLocation();
  const now = useNow();

  const today = businessDate(now);
  const sales = useTodaySales(today);
  const financials = useDashboardFinancials(today);
  const open = useDashboardOrders(today);
  const reorder = useReorderAnalysis();
  const waste = useWasteWeek(today);

  const hour = businessNowParts(now).hour;
  const catering = open.data?.catering ?? 0;
  const lead = open.isLoading
    ? 'here is how the shops are doing'
    : catering > 0
      ? `${formatNumber(catering)} catering ${catering === 1 ? 'order' : 'orders'} this week`
      : open.data && open.data.total > 0
        ? `${formatNumber(open.data.total)} ${open.data.total === 1 ? 'order' : 'orders'} this week`
        : sales.data
          ? `${formatMoney(sales.data.todayNet)} in sales so far today`
          : 'here is how the shops are doing';

  const s = sales.data;
  const salesCmp = s ? (s.lastWeekSoFar > 0 ? s.lastWeekSoFar : s.lastWeekFullDay) : 0;
  const salesCaption = s
    ? salesCmp > 0
      ? `vs ${formatMoney(salesCmp)} ${s.lastWeekSoFar > 0 ? 'by this time' : 'all day'} last ${weekdayName(s.today)}`
      : `no sales last ${weekdayName(s.today)}`
    : undefined;

  const m = financials.data;
  const marginDelta: Delta =
    m && m.margin !== null && m.previous_margin !== null
      ? { delta: `${formatNumber(Math.abs(m.margin - m.previous_margin), 1)} pts`, trend: m.margin - m.previous_margin > 0.05 ? 'up' : m.margin - m.previous_margin < -0.05 ? 'down' : 'flat' }
      : {};

  const v = financials.data;
  const valueDelta: Delta = v && v.previous_inventory !== null && v.previous_inventory !== 0 ? pctDelta(v.inventory, v.previous_inventory) : {};

  const lowCount = (reorder.data ?? []).filter((r) => r.below_rop).length;
  const lateCount = (reorder.data ?? []).filter((r) => r.urgency === 'late').length;

  const w = waste.data;
  const wasteDelta: Delta =
    w && w.pct !== null && w.previous_pct !== null
      ? { delta: `${formatNumber(Math.abs(w.pct - w.previous_pct), 1)} pts ${w.pct <= w.previous_pct ? 'lower' : 'higher'}`, trend: 'flat' }
      : {};

  const stats: Array<{ key: string; props: StatCardProps; query: FigureQuery }> = [
    { key: 'sales', query: sales, props: { label: 'Sales today', icon: 'receipt', value: formatMoney(s?.todayNet), caption: salesCaption, ...(s && salesCmp > 0 ? pctDelta(s.todayNet, salesCmp) : {}) } },
    { key: 'margin', query: financials, props: { label: 'Gross margin, month to date', icon: 'chart', tint: 'mint', value: formatPct(m?.margin, 1, { scale: 'percent' }), caption: m?.previous_margin != null ? `vs ${formatPct(m.previous_margin, 1, { scale: 'percent' })} same days last month` : m ? m.margin == null ? 'No net sales this month' : 'No prior margin to compare' : undefined, ...marginDelta } },
    { key: 'value', query: financials, props: { label: 'Inventory value', icon: 'box', tint: 'cocoa', value: formatMoney(v?.inventory), caption: v?.previous_inventory != null ? `vs ${formatMoney(v.previous_inventory)} a week ago` : 'GL account 1200', ...valueDelta } },
    { key: 'orders', query: open, props: { label: 'Open orders', icon: 'clipboard', tint: 'lilac', value: formatNumber(open.data?.open), delta: open.data ? `${formatNumber(open.data.newThisWeek)} placed this week` : undefined, trend: 'flat', caption: open.data ? `${formatNumber(open.data.dueSoon)} due in 7 days` : undefined } },
    { key: 'low', query: reorder, props: { label: 'Low-stock items', icon: 'alert', tint: 'butter', value: formatNumber(reorder.data ? lowCount : undefined), delta: !reorder.data ? undefined : lateCount > 0 ? `${formatNumber(lateCount)} already late to order` : 'none late to order', trend: 'flat', caption: 'at or below reorder point' } },
    { key: 'waste', query: waste, props: { label: 'Waste this week', icon: 'leaf', value: formatPct(w?.pct, 1, { scale: 'percent' }), caption: w && w.pct == null ? `${formatMoney(w.cost)} waste. No production cost recorded this week.` : w ? `${formatMoney(w.cost)} of production cost${w.previous_pct != null ? `, last week ${formatPct(w.previous_pct, 1, { scale: 'percent' })}` : ''}` : undefined, ...wasteDelta } },
  ];

  const headlinesReady = stats.every(card => !card.query.isLoading);

  return (
    <>
      <PageHeader title="Dashboard" breadcrumb={[{ label: 'Insights' }, { label: 'Dashboard' }]} />
      <div className="gz-stack">
        <h2 className="text-display ins-greeting">{`${greeting(hour)} — ${lead}`}</h2>
        <div className="ins-grid-6">
          {stats.map(({ key, props, query }) => query.isLoading ? (
            <div key={key} className="gz-stat"><SkeletonLines lines={3} /></div>
          ) : query.isError ? (
            <div key={key} className="gz-stack gz-stack--sm">
              <StatCard {...props} />
              <Alert tone="warning" title="Could not refresh this figure" action={<Button size="sm" disabled={query.isFetching} onClick={() => void query.refetch()}>Retry</Button>}>
                {query.dataUpdatedAt ? `Last updated ${formatDateTime(query.dataUpdatedAt)}.` : 'Try again to load the latest figure.'}
              </Alert>
            </div>
          ) : <StatCard key={key} {...props} />)}
        </div>
        <div className="ins-split">
          <div className="gz-stack">
            <WhenVisible ready={headlinesReady} chart><SalesTrendCard shops={shops.map((x) => ({ id: x.id, name: x.name }))} /></WhenVisible>
            <WhenVisible ready={headlinesReady}><NeedsAttention reorderLoading={reorder.isLoading} /></WhenVisible>
          </div>
          <div className="gz-stack">
            <ActivityCard now={now} />
            <OnlineCard myUserId={user?.id ?? null} />
          </div>
        </div>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ sales trend */

function WhenVisible({ ready, children, chart = false }: { ready: boolean; children: ReactNode; chart?: boolean }) {
  const element = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!ready || visible || !element.current) return;
    if (!window.IntersectionObserver) { setVisible(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) setVisible(true);
    });
    observer.observe(element.current);
    return () => observer.disconnect();
  }, [ready, visible]);
  const placeholder = chart
    ? <Card title="Net sales, last 30 days"><div className="gz-chart gz-chart--md gz-chart--loading" role="status" aria-label="Loading sales chart" /></Card>
    : <Card><SkeletonLines lines={5} /></Card>;
  return <div ref={element}>{visible ? <Suspense fallback={placeholder}>{children}</Suspense> : placeholder}</div>;
}

/* ------------------------------------------------------------------ needs attention */

interface AttentionItem {
  id: string;
  badge: string;
  tone: 'danger' | 'warning';
  title: string;
  meta: string;
  to: string;
}

interface AttentionGroup {
  key: string;
  title: string;
  seeAll: string;
  items: AttentionItem[];
  loading: boolean;
}

function NeedsAttention({ reorderLoading }: { reorderLoading: boolean }) {
  const today = businessDate();
  const late = useLatePurchaseOrders();
  const expedites = useMrpExpedites();
  const reorder = useReorderAnalysis();
  const ap = useApBills();
  const avail = useItemAvailability();

  const groups: AttentionGroup[] = useMemo(() => {
    const lowItems = (reorder.data ?? [])
      .filter((r) => r.urgency !== 'ok')
      .sort((a, b) => (a.order_by_date ?? '9999').localeCompare(b.order_by_date ?? '9999'));
    return [
      {
        key: 'po', title: 'Late purchase orders', seeAll: '/purchasing', loading: late.isLoading,
        items: (late.data ?? []).map((r) => ({
          id: `po-${r.id}`, badge: 'Late', tone: 'danger' as const, title: `${r.po_number} from ${r.supplier}`,
          meta: `Expected ${formatDate(r.expected_on)}, ${daysBetween(r.expected_on, today)} days late. ${formatMoney(r.total)}`, to: `/purchasing/${r.id}`,
        })),
      },
      {
        key: 'mrp', title: 'Material planning expedites', seeAll: '/mrp', loading: expedites.isLoading,
        items: (expedites.data ?? []).map((r) => ({
          id: `mrp-${r.item_id}`, badge: 'Expedite', tone: 'danger' as const, title: r.item_name,
          meta: `Needed ${formatDate(r.requirement_date)}; should have been ordered by ${formatDate(r.order_by_date)}. Plan ${formatItemQty(r.planned_order_qty, { uom: r.uom })}`, to: '/mrp',
        })),
      },
      {
        key: 'low', title: 'Low stock', seeAll: '/purchasing/replenish', loading: reorderLoading || reorder.isLoading,
        items: lowItems.map((r) => ({
          id: `low-${r.item_id}`, badge: r.urgency === 'late' ? 'Late' : 'Order now', tone: r.urgency === 'late' ? ('danger' as const) : ('warning' as const), title: r.name,
          meta: `${formatItemQty(r.on_hand, r)} on hand. Order by ${formatDate(r.order_by_date)}${r.suggested_qty > 0 ? `, suggest ${formatItemQty(r.suggested_qty, r)}` : ''}`, to: '/purchasing/replenish',
        })),
      },
      {
        key: 'ap', title: 'Overdue bills', seeAll: '/finance?tab=ap', loading: ap.isLoading,
        items: (ap.data ?? []).filter((b) => b.is_overdue).sort((a, b) => b.days_overdue - a.days_overdue).map((b) => ({
          id: `ap-${b.bill_id}`, badge: 'Overdue', tone: 'danger' as const, title: `${b.supplier_name}${b.po_number ? `, ${b.po_number}` : ''}`,
          meta: `${formatMoney(b.balance)} was due ${formatDate(b.due_date)}, ${b.days_overdue} days overdue`, to: '/finance?tab=ap',
        })),
      },
      {
        key: 'bo', title: 'Backordered sales orders', seeAll: '/orders', loading: avail.isLoading,
        items: (avail.data ?? []).filter((r) => r.backordered > 0).sort((a, b) => b.backordered - a.backordered).map((r) => ({
          id: `bo-${r.item_id}-${r.location_id}`, badge: 'Backordered', tone: 'warning' as const, title: `${r.name} at ${r.location_name}`,
          meta: `${formatItemQty(r.backordered, r)} short for placed orders. Expected ${formatDate(r.est_available_date)}`, to: '/orders',
        })),
      },
    ];
  }, [late.data, late.isLoading, expedites.data, expedites.isLoading, reorder.data, reorder.isLoading, reorderLoading, ap.data, ap.isLoading, avail.data, avail.isLoading, today]);

  const failed = [late, expedites, reorder, ap, avail].filter(q => q.isError);
  const loading = groups.some((g) => g.loading);
  const total = groups.reduce((sum, g) => sum + g.items.length, 0);
  const nonEmpty = groups.filter((g) => g.items.length > 0);

  return (
    <Card title="Needs attention" subtitle="Each item opens the screen where you can fix it." actions={total > 0 ? <Badge tone="warning">{`${total} open`}</Badge> : undefined}>
      {failed.length > 0 && <Alert tone="warning" title="Some attention items could not load" action={<Button size="sm" onClick={() => failed.forEach(q => void q.refetch())}>Retry</Button>} />}
      {loading && !total ? (
        <SkeletonLines lines={5} />
      ) : !total && failed.length ? null : nonEmpty.length === 0 ? (
        <EmptyState icon="checkCircle" title="Nothing needs attention" description="No late purchase orders, low stock or overdue bills right now." />
      ) : (
        <div className="gz-stack gz-stack--sm">
          {nonEmpty.map((g) => (
            <section key={g.key} aria-label={g.title}>
              <div className="ins-group-head">
                <h3 className="text-h3">{`${g.title} (${g.items.length})`}</h3>
                {g.items.length > 3 && <Link className="ins-link text-body-sm" to={g.seeAll}>See all</Link>}
              </div>
              <ul className="ins-list">
                {g.items.slice(0, 3).map((it) => (
                  <li key={it.id}>
                    <Badge tone={it.tone}>{it.badge}</Badge>
                    <div className="ins-list__main">
                      <Link className="ins-link text-body-strong" to={it.to}>{it.title}</Link>
                      <div className="text-body-sm ins-list__meta">{it.meta}</div>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ live activity */

function topicIcon(topic: string): IconName {
  const p = topic.split('.')[0];
  switch (p) {
    case 'sale': return 'receipt';
    case 'return': return 'undo';
    case 'so': return 'clipboard';
    case 'po': return 'truck';
    case 'mo': return 'factory';
    case 'transfer': return 'swap';
    case 'inventory': return 'box';
    case 'waste':
    case 'day': return 'leaf';
    case 'forecast':
    case 'bakeplan': return 'trendingUp';
    case 'expense': return 'money';
    case 'settings': return 'settings';
    default: return 'bell';
  }
}

function ActivityCard({ now }: { now: Date }) {
  const q = useActivityFeed(20);
  const { locations } = useSelectedLocation();
  const code = (id: number | null) => (id === null ? null : locations.find((l) => l.id === id)?.code ?? null);
  return (
    <Card title="Live activity" subtitle="Updates as soon as anyone sells, receives or bakes." actions={<Badge tone="success">Live</Badge>}>
      {q.isLoading ? (
        <SkeletonLines lines={6} />
      ) : q.isError ? (
        <Alert tone="danger" title="Could not load activity">{rpcErrorMessage(q.error)} It retries on its own.</Alert>
      ) : (q.data ?? []).length === 0 ? (
        <EmptyState icon="bell" title="Quiet so far" description="Sales, receipts and bakes show up here the moment they happen." />
      ) : (
        <ul className="ins-list" aria-live="polite">
          {(q.data ?? []).map((e) => (
            <li key={e.id}>
              <span className="ins-avatar" aria-hidden="true"><Icon name={topicIcon(e.topic)} size={16} /></span>
              <div className="ins-list__main">
                <div className="ins-list__title text-body">{e.summary || sentenceCase(e.topic.replace('.', ' '))}</div>
                <div className="text-caption ins-list__meta">{code(e.location_id) ? `${code(e.location_id)} · ` : ''}{formatRelative(e.at, now)}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ who is online */

function OnlineCard({ myUserId }: { myUserId: string | null }) {
  const users = useOnlineNow(myUserId);
  const { locations } = useSelectedLocation();
  const where = (id: number | null) => (id === null ? null : locations.find((l) => l.id === id)?.name ?? null);
  return (
    <Card title="Who is online" subtitle={users.length ? `${users.length} signed in right now` : undefined}>
      {users.length === 0 ? (
        <p className="text-body-sm ins-note">Only you, or the connection is still starting.</p>
      ) : (
        <ul className="ins-list">
          {users.map((u) => (
            <li key={u.userId}>
              <span className={`ins-avatar${u.isMe ? ' is-me' : ''}`} aria-hidden="true">{initials(u.name)}</span>
              <div className="ins-list__main">
                <div className="text-body-strong">{u.name}{u.isMe ? ' (you)' : ''}</div>
                <div className="text-body-sm ins-list__meta">{sentenceCase(u.role)}{where(u.locationId) ? ` at ${where(u.locationId)}` : ''}</div>
              </div>
              <span className="ins-pulse" role="img" aria-label="Online" />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Badge, Button, DataTable, EmptyState, MoneyCell, PageHeader, StatCard, StatusBadge, Tabs, Toolbar, Pagination, TextField, type SortState, type DataTableColumn,
} from '@/components';
import { indexBy } from '@/features/items/api';
import { ErrorAlert, sourceLabel } from '@/features/items/ui';
import { useLocations } from '@/hooks/useLocations';
import { formatDate, formatMoney, formatNumber, formatPct } from '@/lib/format';
import { ORDER_PAGE_SIZE, poStatusKey, useOrderCounts, useOrderPage, type OrderListRow, type OrderTab } from './api';

const defaultSort = (tab: OrderTab): SortState => tab === 'sent' ? { key: 'expected_on', dir: 'asc' } : { key: 'po_number', dir: 'desc' };

export default function PurchasingPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<OrderTab>('sent');
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [sort, setSort] = useState<SortState | null>(defaultSort('sent'));
  useEffect(() => {
    if (search.trim() === filter) return;
    const timer = setTimeout(() => { setPage(0); setFilter(search.trim()); }, 200);
    return () => clearTimeout(timer);
  }, [search, filter]);
  const posQ = useOrderPage(tab, page, sort, filter);
  const countsQ = useOrderCounts();
  const counts = countsQ.data;
  const total = posQ.data?.total;
  useEffect(() => {
    if (total !== undefined) setPage(p => Math.min(p, Math.max(0, Math.ceil(total / ORDER_PAGE_SIZE) - 1)));
  }, [total]);
  const locationsQ = useLocations();
  const locMap = useMemo(() => indexBy(locationsQ.data, l => l.id), [locationsQ.data]);
  const columns: DataTableColumn<OrderListRow>[] = [
    { key: 'po_number', header: 'Purchase order', mono: true, sortable: true },
    { key: 'supplier', header: 'Supplier', sortable: true, sortValue: (p) => p.supplier_name, render: (p) => <strong>{p.supplier_name ?? '—'}</strong> },
    { key: 'ship', header: 'Ship to', render: (p) => locMap.get(p.ship_to_location_id)?.name ?? '—' },
    {
      key: 'status', header: 'Status',
      render: (p) => {
        const s = poStatusKey(p);
        return <StatusBadge status={s.status} label={s.label} />;
      },
    },
    {
      key: 'progress', header: 'Received',
      render: (p) => {
        if (p.status === 'draft' || p.status === 'cancelled') return <span className="gz-muted">—</span>;
        const pct = p.ordered > 0 ? p.received / p.ordered : 0;
        return (
          <span>
            <span className="gz-num">{formatPct(pct, 0)}</span>
            <span className="stk-sub text-body-sm">{formatNumber(p.received)} of {formatNumber(p.ordered)}</span>
          </span>
        );
      },
    },
    {
      key: 'expected_on', header: 'Expected', sortable: true,
      render: (p) => (
        <span className="gz-row" style={{ gap: 'var(--space-2)', flexWrap: 'nowrap' }}>
          <span className="gz-num">{p.expected_on ? formatDate(p.expected_on) : <span className="gz-muted">Set when sent</span>}</span>
          {p.days_late > 0 && <StatusBadge status="late" label={`${p.days_late} ${p.days_late === 1 ? 'day' : 'days'} late`} />}
        </span>
      ),
    },
    { key: 'source', header: 'Source', render: (p) => (p.source === 'auto_replenish' ? <Badge tone="accent">{sourceLabel(p.source)}</Badge> : <span className="gz-muted">{sourceLabel(p.source)}</span>) },
    { key: 'created_on', header: 'Created', sortable: true, render: (p) => <span className="gz-num">{formatDate(p.created_on)}</span> },
    { key: 'total', header: 'Total', align: 'right', sortable: true, render: (p) => <MoneyCell value={p.total} strong /> },
  ];

  return (
    <div className="gz-stack">
      <PageHeader
        title="Purchasing"
        breadcrumb={[{ label: 'Buy' }, { label: 'Purchasing' }]}
        subtitle="Purchase orders from draft to received. Late orders are flagged."
        actions={
          <>
            <Button icon="refresh" onClick={() => navigate('/purchasing/review')}>Periodic review</Button>
            <Button icon="sparkles" onClick={() => navigate('/purchasing/replenish')}>Auto-replenish</Button>
            <Button variant="primary" icon="plus" onClick={() => navigate('/purchasing/new')}>New purchase order</Button>
          </>
        }
      />
      {(posQ.error || countsQ.error) && <ErrorAlert error={posQ.error ?? countsQ.error} onRetry={() => { void posQ.refetch(); void countsQ.refetch(); }} />}

      <div className="gz-grid-stats">
        <StatCard label="Drafts to send" value={formatNumber(counts?.draft)} icon="edit" tint="lilac" caption="Created but not yet sent" />
        <StatCard label="On order" value={formatMoney(counts?.sent_value)} icon="truck" tint="mint" caption={counts && `${formatNumber(counts.sent)} open orders`} />
        <StatCard label="Late deliveries" value={formatNumber(counts?.late)} icon="clock" tint={counts?.late ? 'butter' : 'mint'} caption="Past the expected date" />
        <StatCard label="Owed to suppliers" value={formatMoney(counts?.owed)} icon="bank" tint="cocoa" caption={counts && (counts.overdue ? `${formatNumber(counts.overdue)} bills overdue` : 'Nothing overdue')} />
      </div>

      <div>
        <Toolbar>
          <TextField label="Search orders" value={search} onChange={event => setSearch(event.target.value)} placeholder="Order number or supplier" />
          <Tabs
            aria-label="Purchase order status" value={tab} onChange={(v) => { const next = v as OrderTab; setPage(0); setSort(defaultSort(next)); setTab(next); }}
            items={[
              { value: 'all', label: 'All', count: counts?.total_count },
              { value: 'draft', label: 'Draft', count: counts?.draft },
              { value: 'sent', label: 'Order sent', count: counts?.sent },
              { value: 'received', label: 'Received', count: counts?.received },
              { value: 'closed', label: 'Closed', count: counts?.closed },
            ]}
          />
        </Toolbar>
        <DataTable<OrderListRow>
          aria-label="Purchase orders" columns={columns} rows={posQ.data?.rows ?? []} loading={posQ.isLoading}
          onRowClick={(p) => navigate(`/purchasing/${p.id}`)} sort={sort} onSortChange={next => { setSort(next); setPage(0); }}
          empty={filter ? "No orders match your search." :
            <EmptyState
              icon="bag" title={tab === 'draft' ? 'No drafts waiting' : 'No purchase orders here yet'}
              description="Create one by hand, or let auto-replenish draft what the shop needs."
              action={<Button onClick={() => navigate('/purchasing/replenish')}>See what to reorder</Button>}
            />
          }
        />
        {total !== undefined && total > ORDER_PAGE_SIZE && <Pagination page={page} pageSize={ORDER_PAGE_SIZE} total={total} onPageChange={setPage} />}
      </div>
    </div>
  );
}

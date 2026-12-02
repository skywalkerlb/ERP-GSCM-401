import { useProductionLocations } from '@/hooks/useProductionLocations';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Alert, Button, Card, Checkbox, DataTable, EmptyState, PageHeader, Select, Skeleton, SkeletonLines, StatCard, StatusBadge, Toolbar,
  type DataTableColumn,
} from '@/components';
import { STOCK_DOMAINS, toNumber, useAction } from '@/features/items/api';
import { ErrorAlert, ItemCell, plural } from '@/features/items/ui';
import { businessDate, formatDate, formatMoney, formatNumber } from '@/lib/format';
import { queryKeys } from '@/lib/queryKeys';
import { reports, rpc } from '@/lib/rpc';
import type { AutoReplenishPo, PurchasingNeed } from '@/types/domain';

export default function ReplenishPage() {
  const production = useProductionLocations();
  if (production.error) return <ErrorAlert error={production.error} onRetry={() => void production.refetch()} />;
  if (production.loading) return <div className="gz-stack"><Skeleton variant="title" width="30%" /><SkeletonLines lines={4} /></div>;
  if (!production.defaultLocation) return <EmptyState icon="package" title="No production location" description="Set up an active production location to see purchasing needs." />;
  return <LocationNeeds key={production.defaultLocation.id} locationId={production.defaultLocation.id} locationName={production.defaultLocation.name} />;
}

function LocationNeeds({ locationId, locationName }: { locationId: number; locationName: string }) {
  const navigate = useNavigate();
  const [useRop, setUseRop] = useState(true);
  const [useMrp, setUseMrp] = useState(true);
  const [horizon, setHorizon] = useState('7');
  const [created, setCreated] = useState<AutoReplenishPo[] | null>(null);
  const [choices, setChoices] = useState<Record<number, number>>({});
  const suggestionParams = { location_id: locationId, use_rop: useRop, use_mrp: useMrp, horizon_days: Number(horizon) };
  const sugQ = useQuery({
    queryKey: queryKeys.purchasing.scope('replenish', suggestionParams),
    queryFn: () => reports.purchasingNeeds(suggestionParams),
    enabled: !!locationId,
  });
  const rows = sugQ.data ?? [];
  function selected(row: PurchasingNeed) {
    if (!row.supplier_id) return 0;
    const choice = choices[row.item_id];
    return choice === 0 || choice === row.qty || choice === row.firm_qty ? choice : row.firm_qty;
  }
  function choose(row: PurchasingNeed, qty: number) {
    setChoices(previous => ({ ...previous, [row.item_id]: qty }));
  }
  const orderable = rows.filter(row => selected(row) > 0);
  const totalSpend = orderable.reduce((sum, row) => sum + selected(row) * Number(row.unit_cost), 0);
  const supplierCount = new Set(orderable.map(row => row.supplier_id)).size;
  const lateCount = orderable.filter(row => row.order_by_date < businessDate()).length;

  const run = useAction(
    () => rpc.draftPurchasingNeeds({ ...suggestionParams, lines: orderable.map(row => ({ item_id: row.item_id, qty: selected(row), draft_qty: row.draft_qty })) }).catch(error => {
      void sugQ.refetch();
      throw error;
    }),
    {
      invalidate: STOCK_DOMAINS, errorTitle: 'Could not create the draft orders',
      success: (r) => (r.length ? `${plural(r.length, 'draft purchase order')} created.` : 'Nothing needed ordering right now.'),
      onSuccess: setCreated,
    },
  );
  const send = useAction((poId: number) => rpc.sendPurchaseOrder({ po_id: poId }), {
    invalidate: STOCK_DOMAINS, success: 'Order sent.', errorTitle: 'Could not send the order',
  });
  const [sent, setSent] = useState<Set<number>>(new Set());
  async function sendOne(poId: number) {
    await send.mutateAsync(poId).then(() => setSent((s) => new Set(s).add(poId))).catch(() => undefined);
  }

  const columns: DataTableColumn<PurchasingNeed>[] = [
    { key: 'item', header: 'Item', render: r => <ItemCell item={{ id: r.item_id, name: r.name, sku: r.sku }} to /> },
    { key: 'why', header: 'Why order', render: r => <>{r.reason}
      {r.shortage > 0 && <span className="stk-sub">Short {formatNumber(r.shortage, 3)} {r.uom}</span>}
      {r.draft_qty > 0 && <span className="stk-sub">{formatNumber(r.draft_qty)} {r.uom} on draft POs</span>}
      <details><summary>How the quantity is calculated</summary>
        Fresh stock {formatNumber(r.on_hand, 3)} {r.uom}. Average daily use {formatNumber(r.daily_usage, 3)} {r.uom}.
        {' '}Reorder point {formatNumber(r.reorder_point, 3)} {r.uom}. Economic order quantity {formatNumber(r.eoq, 3)} {r.uom}.
        {' '}Order in packs of {formatNumber(r.pack_size, 3)} {r.uom}.
      </details>
      {r.documents && <details><summary>Contributing orders</summary>{r.documents}</details>}</> },
    { key: 'supplier', header: 'Supplier', render: r => r.supplier_name ?? 'Supplier quote needed' },
    { key: 'need_date', header: 'Needed by', render: r => formatDate(r.need_date) },
    { key: 'order_by', header: 'Order by', sortable: true, sortValue: r => r.order_by_date, render: r => formatDate(r.order_by_date) },
    { key: 'qty', header: 'Order quantity', render: r => r.qty > 0 ? <>
      <Checkbox label={formatNumber(r.firm_qty || r.qty, 3) + ' ' + r.uom} checked={selected(r)>0} disabled={!r.supplier_id}
        onChange={e => choose(r,e.target.checked ? r.firm_qty || r.qty : 0)} />
      {r.firm_qty > 0 && r.qty > r.firm_qty && <Checkbox label={'Include top-up to ' + formatNumber(r.qty, 3) + ' ' + r.uom}
        checked={selected(r)===r.qty} disabled={!r.supplier_id} onChange={e => choose(r,e.target.checked ? r.qty : r.firm_qty)} />}
      </> : 'Covered by draft' },
    { key: 'cost', header: 'Unit cost', render: r => r.unit_cost === null ? '—' : formatMoney(r.unit_cost) },
  ];

  const poTotal = created?.reduce((s, p) => s + toNumber(p.total), 0) ?? 0;

  return (
    <div className="gz-stack">
      <PageHeader
        title="Auto-replenish"
        breadcrumb={[{ label: 'Buy' }, { label: 'Purchasing', to: '/purchasing' }, { label: 'Auto-replenish' }]}
        subtitle="What to order now, why, and how much. One click turns it into draft purchase orders grouped by supplier."
        actions={
          <>
            <Button variant="secondary" icon="plus" onClick={() => navigate('/purchasing/new')}>New purchase order</Button>
            <Button variant="primary" icon="sparkles" onClick={() => run.mutate(undefined)} disabled={run.isPending || !sugQ.isSuccess || orderable.length === 0 || !locationId}>
              {run.isPending ? 'Creating' : 'Create draft POs'}
            </Button>
          </>
        }
      />
      <p className="gz-muted">Production needs and receiving location · {locationName}</p>
      {sugQ.error && <ErrorAlert error={sugQ.error} onRetry={() => void sugQ.refetch()} />}
      {sugQ.isSuccess && rows.length > 0 && rows.every(r => r.qty === 0) && (
        <Alert tone="info" title="All suggested items are already on draft orders">
          Open <Link className="gz-link" to="/purchasing">Purchasing</Link> and select the Draft tab to review them.
        </Alert>
      )}

      {created && (
        <Card
          title={created.length ? `${plural(created.length, 'draft PO')} created, ${formatMoney(poTotal)} in total` : 'Nothing to order'}
          subtitle={created.length ? 'Review them, then send each one to its supplier.' : 'No draft purchase orders were created.'}
          actions={created.length ? <Button variant="ghost" onClick={() => setCreated(null)}>Dismiss</Button> : undefined}
        >
          <div className="gz-stack gz-stack--sm">
            {created.map((p) => (
              <div key={p.po_id} className="gz-card" style={{ padding: 'var(--space-4)', boxShadow: 'none' }}>
                <div className="gz-row" style={{ justifyContent: 'space-between' }}>
                  <div>
                    <strong>{p.supplier}</strong>{' '}
                    <Link className="gz-link gz-mono" to={`/purchasing/${p.po_id}`}>{p.po_number}</Link>
                    <span className="stk-sub text-body-sm">{plural(p.lines.length, 'line')}: {p.lines.map((l) => l.name).join(', ')}</span>
                  </div>
                  <div className="gz-row">
                    <strong className="gz-num">{formatMoney(p.total)}</strong>
                    <Button size="sm" icon="printer" onClick={() => navigate(`/purchasing/${p.po_id}/print`)}>Print</Button>
                    {sent.has(p.po_id) ? <StatusBadge status="sent" label="Order sent" /> : <Button size="sm" icon="truck" onClick={() => void sendOne(p.po_id)} disabled={send.isPending}>Send</Button>}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {sugQ.isSuccess && (
        <div className="gz-grid-stats">
          <StatCard label="Items to order" value={formatNumber(orderable.length)} icon="package" tint="pink" caption="Selected for purchase" />
          <StatCard label="Suppliers" value={formatNumber(supplierCount)} icon="building" tint="lilac" caption="One draft PO each" />
          <StatCard label="Estimated spend" value={formatMoney(totalSpend)} icon="money" tint="mint" caption="At each supplier's quoted cost" />
          <StatCard label="Late to order" value={formatNumber(lateCount)} icon="clock" tint={lateCount ? 'butter' : 'mint'} caption="Order-by date already passed" />
        </div>
      )}

      <div>
        <Toolbar end={<Button variant="ghost" onClick={() => navigate('/purchasing/review')}>Periodic review instead</Button>}>
          <Checkbox label="Reorder point and EOQ" checked={useRop} onChange={(e) => setUseRop(e.target.checked)} />
          <Checkbox label="Production plans and sales" checked={useMrp} onChange={(e) => setUseMrp(e.target.checked)} />
          <Select
            label="Planning horizon" value={horizon} onChange={(e) => setHorizon(e.target.value)} className="stk-toolbar-field--sm"
            options={[{ value: '3', label: 'Next 3 days' }, { value: '7', label: 'Next 7 days' }, { value: '14', label: 'Next 14 days' }, { value: '28', label: 'Next 28 days' }]}
          />
        </Toolbar>
        {(sugQ.isPending || sugQ.isSuccess) && (
          <DataTable<PurchasingNeed>
            aria-label="Replenishment suggestions" columns={columns} rows={rows} rowKey="item_id" loading={sugQ.isPending}
            defaultSort={{ key: 'order_by', dir: 'asc' }}
            empty={<EmptyState icon="checkCircle" title="Nothing needs ordering" description="No items qualify for automatic ordering with the selected filters. Use New purchase order to choose items yourself." />}
          />
        )}
      </div>

    </div>
  );
}

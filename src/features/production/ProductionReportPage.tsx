import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Card, DataTable, DocNo, EmptyState, PageHeader, Skeleton, TextField, type DataTableColumn } from '@/components';
import { addDays, businessDate, formatDateTime, formatMoney, formatNumber, formatPct } from '@/lib/format';
import { queryKeys } from '@/lib/queryKeys';
import { reports, rpcErrorMessage } from '@/lib/rpc';
import type { ProductionReport } from '@/types/domain';
import { formatDuration } from './api';

type ReportOrder = ProductionReport['orders'][number];
type ReportItem = ProductionReport['by_item'][number];
const quantity = (value: number | null, uom: string) => value == null ? '—' : `${formatNumber(value)} ${uom}`;
const statusLabel: Record<ReportOrder['status'], string> = { planned: 'Planned', in_progress: 'In progress', completed: 'Completed', cancelled: 'Cancelled' };

export default function ProductionReportPage() {
  const navigate = useNavigate();
  const today = businessDate();
  const [from, setFrom] = useState(addDays(today, -29));
  const [to, setTo] = useState(today);
  const valid = Boolean(from) && Boolean(to) && from <= to;
  const q = useQuery({ queryKey: queryKeys.reports.scope('production', { from, to }), enabled: valid,
    queryFn: () => reports.productionReport({ from, to }) });
  const r = q.data;
  const orderCols: DataTableColumn<ReportOrder>[] = [
    { key: 'mo_number', header: 'Order', sortable: true, render: o => <Link className="gz-link" to={`/production/${o.mo_id}`}><DocNo value={o.mo_number} /></Link> },
    { key: 'name', header: 'Item', sortable: true },
    { key: 'location_name', header: 'Location', sortable: true },
    { key: 'status', header: 'Status', render: o => statusLabel[o.status] },
    { key: 'created_at', header: 'Created', sortable: true, render: o => formatDateTime(o.created_at) },
    { key: 'started_at', header: 'Started', render: o => o.started_at ? formatDateTime(o.started_at) : '—' },
    { key: 'finished_at', header: 'Finished', render: o => o.finished_at ? formatDateTime(o.finished_at) : '—' },
    { key: 'qty_planned', header: 'Planned', align: 'right', render: o => quantity(o.qty_planned, o.uom) },
    { key: 'qty_started', header: 'Started quantity', align: 'right', render: o => quantity(o.qty_started, o.uom) },
    { key: 'qty_good', header: 'Good', align: 'right', render: o => quantity(o.qty_good, o.uom) },
    { key: 'qty_scrapped', header: 'Scrap', align: 'right', render: o => quantity(o.qty_scrapped, o.uom) },
    { key: 'qty_reworked', header: 'Rework', align: 'right', render: o => quantity(o.qty_reworked, o.uom) },
    { key: 'cycle_hours', header: 'Cycle time', render: o => formatDuration(o.cycle_hours) },
  ];
  const itemCols: DataTableColumn<ReportItem>[] = [
    { key: 'name', header: 'Item', sortable: true },
    { key: 'orders', header: 'Completed orders', align: 'right' },
    { key: 'yield', header: 'Yield', align: 'right', render: o => formatPct(o.yield) },
    { key: 'scrap_rate', header: 'Scrap rate', align: 'right', render: o => formatPct(o.scrap_rate) },
    { key: 'first_pass_yield', header: 'First-pass yield', align: 'right', render: o => formatPct(o.first_pass_yield) },
    { key: 'schedule_attainment', header: 'Schedule attainment', align: 'right', render: o => formatPct(o.schedule_attainment) },
    { key: 'qty_good', header: 'Good', align: 'right', render: o => quantity(o.qty_good, o.uom) },
    { key: 'qty_scrapped', header: 'Scrap', align: 'right', render: o => quantity(o.qty_scrapped, o.uom) },
    { key: 'cost_per_unit', header: 'Issued cost / good unit', align: 'right', render: o => formatMoney(o.cost_per_unit) },
  ];
  return <div className="gz-stack">
    <PageHeader title="Production report" breadcrumb={[{ label: 'Make' }, { label: 'Production', to: '/production' }, { label: 'Production report' }]}
      subtitle="Orders created in the selected range. Quality metrics include completed orders only."
      actions={<Button icon="factory" onClick={() => navigate('/production')}>Production orders</Button>} />
    <div className="gz-row" style={{ alignItems: 'end' }}>
      <TextField label="From" type="date" value={from} max={to} onChange={e => setFrom(e.target.value)} />
      <TextField label="To" type="date" value={to} min={from} max={today} onChange={e => setTo(e.target.value)} />
      <Button onClick={() => { setFrom(addDays(today, -6)); setTo(today); }}>Last 7 days</Button>
      <Button onClick={() => { setFrom(addDays(today, -29)); setTo(today); }}>Last 30 days</Button>
      <Button onClick={() => { setFrom(addDays(today, -89)); setTo(today); }}>Last 90 days</Button>
    </div>
    {!valid && <Alert tone="warning" title="Check the dates">The start date must be on or before the end date.</Alert>}
    {q.error && <Alert tone="danger" title="Could not load the report">{rpcErrorMessage(q.error)}</Alert>}
    {q.isLoading && <Skeleton variant="block" />}
    {r && r.orders.length === 0 && <EmptyState icon="factory" title="No orders in this range" description="Choose a longer range to see production orders." />}
    {r && r.orders.length > 0 && <>
      <Card title="Quality by item" subtitle="Yield = good ÷ started; scrap rate = scrap ÷ started; first-pass yield = (good − rework) ÷ started."
        padded={false}>
        {r.completed_orders > 0 ? <DataTable columns={itemCols} rows={r.by_item} rowKey="item_id" scroll aria-label="Completed production quality by item" /> :
          <p className="gz-muted">No completed orders in this range yet.</p>}
      </Card>
      <Card title="Orders" subtitle={`${formatNumber(r.orders.length)} orders created in the selected range.`} padded={false}>
        <DataTable columns={orderCols} rows={r.orders} rowKey="mo_id" defaultSort={{ key: 'created_at', dir: 'desc' }} scroll aria-label="Production orders" />
      </Card>
    </>}
  </div>;
}

import { CartesianGrid, Legend, Line, LineChart, Tooltip, XAxis, YAxis } from 'recharts';
import { axisProps, chartColor, ChartTooltip, gridProps } from '@/components/charts';
import { ChartCard } from '@/components/ChartCard';
import { Alert } from '@/components/Alert';
import { Button } from '@/components/Button';
import { formatDateTime, formatMoney } from '@/lib/format';
import { useSalesTrend } from './api';

const compactMoney = (v: number | string) => formatMoney(Number(v), { compact: true });

export default function SalesTrendCard({ shops }: { shops: Array<{ id: number; name: string }> }) {
  const q = useSalesTrend(shops);
  const rows = q.data?.rows ?? [];
  const total = rows.reduce((sum, r) => sum + Number(r.total), 0);
  const names = q.data?.shops.map((x) => x.name) ?? [];
  const columns = [
    { key: 'label', header: 'Day' },
    ...names.map((n) => ({ key: n, header: n, align: 'right' as const, render: (r: Record<string, string | number>) => formatMoney(Number(r[n] ?? 0)) })),
    { key: 'total', header: 'All shops', align: 'right' as const, render: (r: Record<string, string | number>) => formatMoney(Number(r.total)) },
  ];
  if (q.isError && !q.data) return <Alert tone="warning" title="Could not load net sales" action={<Button size="sm" onClick={() => void q.refetch()}>Retry</Button>} />;
  return (
    <>
      {q.isError && <Alert tone="warning" title="Could not refresh net sales" action={<Button size="sm" onClick={() => void q.refetch()}>Retry</Button>}>Last updated {formatDateTime(q.dataUpdatedAt)}.</Alert>}
      <ChartCard
        title="Net sales, last 30 days"
        subtitle="By shop. Net of discounts and returns, before tax."
        summary={`${formatMoney(total)} across ${names.length} shops`}
        loading={q.isLoading || (shops.length === 0)}
        empty={!q.isLoading && shops.length > 0 && total === 0 ? 'No sales in the last 30 days.' : undefined}
        table={{ columns, rows, rowKey: 'date' }}
      >
        <LineChart data={rows}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="label" {...axisProps} interval="preserveStartEnd" minTickGap={24} />
          <YAxis {...axisProps} tickFormatter={compactMoney} />
          <Tooltip content={<ChartTooltip valueFormatter={(val) => formatMoney(Number(val))} />} />
          <Legend />
          {names.map((n, i) => (
            <Line key={n} type="monotone" dataKey={n} name={n} stroke={chartColor(i)} strokeWidth={2} dot={false} />
          ))}
        </LineChart>
      </ChartCard>
    </>
  );
}

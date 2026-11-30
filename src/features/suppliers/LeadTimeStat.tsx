import { StatCard } from '@/components';
import { formatNumber } from '@/lib/format';
import { supplierScorecardWindow } from './scorecard';

export function LeadTimeStat({ actual, quoted, loading = false }: {
  actual: number | null | undefined;
  quoted: number | null | undefined;
  loading?: boolean;
}) {
  const days = (value: number | null | undefined) => value == null ? '—' : `${formatNumber(value, 1)} days`;
  return (
    // ds-exception: user-requested Title Case metric name (README §8.1/§8.2).
    <StatCard label="Average Actual Lead Time" value={loading ? '…' : days(actual)} icon="clock" tint="butter"
      caption={`${supplierScorecardWindow().label} · Quoted Lead Time: ${loading ? '…' : days(quoted)}.${!loading && actual == null ? ' No qualifying receipts yet.' : ''}`} />
  );
}

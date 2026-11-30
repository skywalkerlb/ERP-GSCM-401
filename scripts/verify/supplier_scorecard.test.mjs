import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SUPPLIER_SCORECARD_LOOKBACK_DAYS, supplierScorecardWindow, averageSupplierLeadTimes } from '../../src/features/suppliers/scorecard.ts';

test('supplier metric timeframe stays aligned with the database scorecard cohort', () => {
  const sql = readFileSync(new URL('../../supabase/migrations/20261109000010_views_planning.sql', import.meta.url), 'utf8');
  const days = Number(sql.match(/po\.sent_on\s*>=\s*_today\(\)\s*-\s*(\d+)/)[1]);
  assert.equal(SUPPLIER_SCORECARD_LOOKBACK_DAYS, days);
  assert.match(sql, /po\.status in \('received', 'closed'\)/);
  assert.deepEqual(supplierScorecardWindow('2026-11-30'), {
    from: '2026-06-03', label: 'Last 180 Days · POs Sent Since Jun 3, 2026',
  });
});

test('supplier metric timeframe crosses year and leap-day boundaries correctly', () => {
  assert.equal(supplierScorecardWindow('2026-01-01').from, '2025-07-05');
  assert.equal(supplierScorecardWindow('2024-08-27').from, '2024-02-29');
});


test('overall lead time weights POs equally and uses first receipts, not supplier averages or receipt counts', () => {
  const orders = [
    { id: 1, supplier_id: 1, sent_on: '2026-11-01', quoted_lead_days: 3 },
    { id: 2, supplier_id: 1, sent_on: '2026-11-01', quoted_lead_days: 3 },
    { id: 3, supplier_id: 2, sent_on: '2026-11-01', quoted_lead_days: 9 },
    { id: 4, supplier_id: 2, sent_on: '2026-11-01', quoted_lead_days: 5 },
    { id: 5, supplier_id: 99, sent_on: '2026-11-01', quoted_lead_days: 100 },
  ];
  const receipts = [
    { po_id: 1, received_on: '2026-11-08' },
    { po_id: 1, received_on: '2026-11-03' },
    { po_id: 2, received_on: '2026-11-07' },
    { po_id: 3, received_on: '2026-11-11' },
    { po_id: 5, received_on: '2026-11-30' },
  ];
  assert.deepEqual(averageSupplierLeadTimes(orders, receipts, [1, 2]), { actual: 6, quoted: 5 });
  assert.deepEqual(averageSupplierLeadTimes(orders, receipts, [1]), { actual: 4, quoted: 3 });
  receipts.push({ po_id: 4, received_on: '2026-11-01' });
  assert.deepEqual(averageSupplierLeadTimes(orders, receipts, [1, 2]), { actual: 4.5, quoted: 5 });
});

test('lead times distinguish missing data from same-day receipt and zero-day quote', () => {
  assert.deepEqual(averageSupplierLeadTimes([], [], []), { actual: null, quoted: null });
  const order = { id: 1, supplier_id: 1, sent_on: '2026-11-30', quoted_lead_days: null };
  assert.deepEqual(averageSupplierLeadTimes([order], [], [1]), { actual: null, quoted: null });
  assert.deepEqual(averageSupplierLeadTimes([{ ...order, quoted_lead_days: 0 }], [{ po_id: 1, received_on: '2026-11-30' }], [1]), { actual: 0, quoted: 0 });
});

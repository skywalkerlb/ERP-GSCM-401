import { test } from 'node:test';
import assert from 'node:assert/strict';
import { codeOrderDiscount } from '../../src/features/pos/discounts.ts';
import { computeTotals } from '../../src/features/pos/calc.ts';

for (const [code, percent, total] of [['EMPGlazed', 20, 85.8], ['BLKFRI25', 25, 80.44], ['DonutDay10', 10, 96.53]]) {
  test(`${code} verifies and calculates discounted tax and total`, () => {
    const discount = { code, percent, name: code };
    assert.equal(discount.percent, percent);
    const payload = codeOrderDiscount(discount);
    assert.deepEqual(payload, { type: 'pct', value: percent, code });
    const totals = computeTotals([{ qty: 4, unitPrice: 25, discountPct: 0 }], payload, 0.0725);
    assert.equal(totals.discountTotal, percent);
    assert.equal(totals.total, total);
  });
}
test('manual amount and percent overrides retain existing behavior', () => {
  const lines = [{ qty: 1, unitPrice: 100, discountPct: 0 }];
  assert.equal(computeTotals(lines, { type: 'amount', value: 12.5 }, 0).total, 87.5);
  assert.equal(computeTotals(lines, { type: 'pct', value: 15 }, 0).total, 85);
  assert.equal(computeTotals(lines, null, 0).total, 100);
});
test('new manager-created codes use the same checkout calculation', () => {
  const payload = codeOrderDiscount({ code: 'WEEKEND15', name: 'Weekend Special', percent: 15 });
  assert.deepEqual(payload, { type: 'pct', value: 15, code: 'WEEKEND15' });
  assert.equal(computeTotals([{ qty: 1, unitPrice: 100, discountPct: 0 }], payload, 0).total, 85);
});

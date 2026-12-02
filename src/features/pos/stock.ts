import type { CheckoutStockRow, StockCondition } from '@/types/domain';

export const checkoutStockKey = (itemId: number, condition: StockCondition) => `${itemId}:${condition}`;

type Stock = ReadonlyMap<string, CheckoutStockRow[]>;
type Supply = 'on_hand' | 'unreserved';
type Line = { item_id: number; qty: number; condition: StockCondition };

export function unitsInStock(stock: Stock | undefined, itemId: number, condition: StockCondition, supply: Supply) {
  const rows = stock?.get(checkoutStockKey(itemId, condition));
  if (!rows?.length) return 0;
  const units = Math.min(...rows.map((row) => Number(row[supply]) / Number(row.qty_per)));
  return rows.some((row) => row.stock_item_id !== itemId) ? Math.floor(units + 1e-8) : units;
}

/** Return every cart line affected by a missing or overcommitted stock component. */
export function checkoutShortages(stock: Stock, lines: Line[], supply: Supply): Set<string> {
  const demand = new Map<string, { required: number; supply: number; lines: Set<string> }>();
  const shortages = new Set<string>();
  for (const line of lines) {
    if (line.qty <= 0) continue;
    const key = checkoutStockKey(line.item_id, line.condition);
    const rows = stock.get(key);
    if (!rows?.length) shortages.add(key);
    for (const row of rows ?? []) {
      const component = checkoutStockKey(row.stock_item_id, row.condition);
      const usage = demand.get(component) ?? { required: 0, supply: Math.round(Number(row[supply]) * 1000), lines: new Set() };
      // Match Postgres numeric quantities, then aggregate in integer thousandths.
      usage.required += Math.round(Math.round(line.qty * 1000) * Number(row.qty_per) + 1e-8);
      usage.lines.add(key);
      demand.set(component, usage);
    }
  }
  for (const usage of demand.values()) {
    if (usage.required > usage.supply) {
      for (const key of usage.lines) shortages.add(key);
    }
  }
  return shortages;
}

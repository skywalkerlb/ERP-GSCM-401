import { lazy, Suspense, useCallback, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Alert, Badge, Button, Card, Checkbox, EmptyState, PageHeader, Select, Skeleton, Tabs, TextField, useToast } from '@/components';
import { Icon } from '@/components/Icon';
import { useBarcodeScanner } from '@/hooks/useBarcodeScanner';
import { useSelectedLocation } from '@/hooks/useLocations';
import { formatMoney, formatNumber, formatPct } from '@/lib/format';
import { rpc, rpcErrorMessage } from '@/lib/rpc';
import { queryKeys } from '@/lib/queryKeys';
import type { OrderDiscount, Payment, StockCondition } from '@/types/domain';
import { invalidateSelling, useCheckoutStock, useCustomerOptions, useSellableItems, useSellSettings, type SellableItem } from './api';
import { computeTotals, splitMessage, toNumber, unitPriceFor } from './calc';
import { codeOrderDiscount, type DiscountCode } from './discounts';
import { resolveDiscountCode } from '@/features/discounts/api';
import { CustomerPicker } from './CustomerPicker';
import { PaymentDialog } from './PaymentDialog';
import { QtyStepper } from './QtyStepper';
import { checkoutShortages, checkoutStockKey as lineKey, unitsInStock } from './stock';
import './pos.css';

// The camera scanner pulls in the barcode decoder, so it only loads when someone opens it.
const CameraScanner = lazy(() => import('@/components/CameraScanner').then((m) => ({ default: m.CameraScanner })));

interface CartLine {
  key: string;
  item: SellableItem;
  condition: StockCondition;
  qty: number;
  discountPct: number;
}

// ds-exception: discount control names use Title Case at the user’s request (README §8.1).
const OTHER = 'Other';

export default function PosPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const { location, locationId, loading: locationLoading } = useSelectedLocation();
  const itemsQ = useSellableItems();
  const availQ = useCheckoutStock(location?.kind === 'shop' ? locationId : null);
  const settingsQ = useSellSettings();
  useCustomerOptions(); // warm the picker

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [lines, setLines] = useState<CartLine[]>([]);
  const [customerId, setCustomerId] = useState<number | null>(null);
  const [taxExempt, setTaxExempt] = useState(false);
  const [exemptionReason, setExemptionReason] = useState('');
  const [discType, setDiscType] = useState<'pct' | 'amount'>('pct');
  const [discValue, setDiscValue] = useState('');
  const [codeInput, setCodeInput] = useState('');
  const [appliedCode, setAppliedCode] = useState<DiscountCode | null>(null);
  const [codeError, setCodeError] = useState('');
  const [codeBusy, setCodeBusy] = useState(false);
  const codeRequest = useRef(0);
  const [paymentLocation, setPaymentLocation] = useState<number | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraLoaded, setCameraLoaded] = useState(false);
  const [announce, setAnnounce] = useState('');

  const items = useMemo(() => itemsQ.data ?? [], [itemsQ.data]);
  const avail = availQ.data;
  const payOpen = paymentLocation !== null && paymentLocation === locationId;
  const markdown = settingsQ.data?.day_old_markdown_pct ?? 0.5;
  const taxRate = taxExempt ? 0 : Number(location?.tax_rate ?? settingsQ.data?.default_tax_rate ?? 0);
  const isShop = location?.kind === 'shop';
  const shortLines = useMemo(() => avail ? checkoutShortages(
    avail, lines.map(({ item, qty, condition }) => ({ item_id: item.id, qty, condition })), 'unreserved',
  ) : new Set<string>(), [avail, lines]);
  const stockReady = availQ.isSuccess && shortLines.size === 0;

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const i of items) counts.set(i.category ?? OTHER, (counts.get(i.category ?? OTHER) ?? 0) + 1);
    return [{ value: 'all', label: 'All items', count: items.length }, ...[...counts.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([c, n]) => ({ value: c, label: c, count: n }))];
  }, [items]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter(
      (i) =>
        (category === 'all' || (i.category ?? OTHER) === category) &&
        (!q || i.name.toLowerCase().includes(q) || i.sku.toLowerCase().includes(q) || (i.barcode ?? '').toLowerCase().includes(q)),
    );
  }, [items, search, category]);

  const orderDiscount: OrderDiscount | null = appliedCode ? codeOrderDiscount(appliedCode) : toNumber(discValue) > 0 ? { type: discType, value: toNumber(discValue) } : null;
  const totals = useMemo(
    () =>
      computeTotals(
        lines.map((l) => ({ qty: l.qty, unitPrice: unitPriceFor(l.item.list_price, l.condition, markdown), discountPct: l.discountPct })),
        orderDiscount,
        taxRate,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lines, markdown, discType, discValue, appliedCode, taxRate],
  );

  async function applyCode() {
    const request = ++codeRequest.current;
    setCodeBusy(true);
    setAppliedCode(null);
    setCodeError('');
    try {
      const discount = await resolveDiscountCode(codeInput);
      if (request !== codeRequest.current) return;
      setAppliedCode(discount);
      setCodeInput(discount.code);
      setDiscValue('');
      setLines((current) => current.map((line) => ({ ...line, discountPct: 0 })));
    } catch (error) {
      if (request === codeRequest.current) setCodeError(rpcErrorMessage(error));
    } finally {
      if (request === codeRequest.current) setCodeBusy(false);
    }
  }

  function clearCode() {
    codeRequest.current += 1;
    setCodeBusy(false);
    setCodeInput('');
    setAppliedCode(null);
    setCodeError('');
  }

  const addItem = useCallback(
    (item: SellableItem) => {
      if (!availQ.isSuccess || !avail) return;
      for (const condition of ['fresh', 'day_old'] as const) {
        const key = lineKey(item.id, condition);
        const found = lines.find((line) => line.key === key);
        const next = found
          ? lines.map((line) => line.key === key ? { ...line, qty: line.qty + 1 } : line)
          : [...lines, { key, item, condition, qty: 1, discountPct: 0 }];
        if (checkoutShortages(avail, next.map((line) => ({
          item_id: line.item.id, qty: line.qty, condition: line.condition,
        })), 'unreserved').has(key)) continue;
        setLines(next);
        setAnnounce(`${item.name} added`);
        return;
      }
      toast.warning(`No more ${item.name} available for this sale`);
    },
    [avail, availQ.isSuccess, lines, toast],
  );

  const handleScan = useCallback(
    (raw: string) => {
      const code = raw.trim().toLowerCase();
      const item = items.find((i) => i.barcode?.toLowerCase() === code || i.sku.toLowerCase() === code);
      if (!item) {
        toast.warning(`No item found for ${raw.trim()}`, 'Check the label, or search for the item by name.');
        return;
      }
      setSearch('');
      addItem(item);
    },
    [items, addItem, toast],
  );

  useBarcodeScanner({ onScan: handleScan, enabled: isShop && !payOpen && !cameraOpen });

  function patch(key: string, change: Partial<CartLine>) {
    setLines((cur) =>
      cur.flatMap((l) => {
        if (l.key !== key) return [l];
        const next = { ...l, ...change };
        // Switching fresh/day-old can merge into a line that already exists.
        return [{ ...next, key: lineKey(next.item.id, next.condition) }];
      }),
    );
  }
  function setCondition(key: string, condition: StockCondition) {
    setLines((cur) => {
      const line = cur.find((l) => l.key === key);
      if (!line || line.condition === condition) return cur;
      const newKey = lineKey(line.item.id, condition);
      const other = cur.find((l) => l.key === newKey);
      if (other) return cur.filter((l) => l.key !== key).map((l) => (l.key === newKey ? { ...l, qty: l.qty + line.qty } : l));
      return cur.map((l) => (l.key === key ? { ...l, condition, key: newKey } : l));
    });
  }
  const remove = (key: string) => setLines((cur) => cur.filter((l) => l.key !== key));

  function clearSale() {
    clearCode();
    setLines([]);
    setCustomerId(null);
    setTaxExempt(false);
    setExemptionReason('');
    setDiscValue('');
    setDiscType('pct');
    sale.reset();
  }

  const sale = useMutation({
    mutationFn: (payment: Payment) =>
      rpc.completeSale({
        location_id: locationId as number,
        lines: lines.map((l) => ({
          item_id: l.item.id,
          qty: l.qty,
          condition: l.condition,
          ...(l.discountPct > 0 ? { discount_pct: l.discountPct } : {}),
        })),
        order_discount: orderDiscount,
        payment,
        customer_id: customerId,
        tax_exemption_reason: taxExempt ? exemptionReason.trim() : undefined,
      }),
    onError: () => { void qc.invalidateQueries({ queryKey: queryKeys.inventory.all }); },
    onSuccess: (res) => {
      invalidateSelling(qc);
      toast.success('Sale completed', `${res.receipt_no} for ${formatMoney(res.total)}`);
      clearSale();
      setPaymentLocation(null);
      navigate(`/pos/receipt/${res.sale_id}`);
    },
  });

  const saleError = sale.isError ? rpcErrorMessage(sale.error) : null;
  const errorAlert = saleError ? (
    <Alert tone="danger" title="Could not complete the sale">
      {splitMessage(saleError).length > 1 ? (
        <ul className="sell-list">
          {splitMessage(saleError).map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      ) : (
        saleError
      )}
      <div className="text-body-sm">Lower the quantity or remove the item, then charge again.</div>
    </Alert>
  ) : null;

  const unitCount = lines.reduce((s, l) => s + l.qty, 0);

  if (locationLoading || itemsQ.isLoading) {
    return (
      <>
        <PageHeader title="Point of sale" breadcrumb={[{ label: 'Sell' }, { label: 'Point of sale' }]} />
        <div className="pos">
          <div className="pos-grid">
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} variant="block" />
            ))}
          </div>
          <Skeleton variant="block" />
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Point of sale"
        breadcrumb={[{ label: 'Sell' }, { label: 'Point of sale' }]}
        subtitle={location ? `Ringing up at ${location.name}. Scan an item or tap a tile.` : undefined}
        actions={
          <Button icon="undo" onClick={() => navigate('/returns')}>
            Start a return
          </Button>
        }
      />
      <div className="gz-sr-only" role="status" aria-live="polite">
        {announce}
      </div>

      {!isShop && (
        <Alert tone="warning" title="Choose a shop to sell">
          {location?.name ?? 'This location'} is a kitchen, and sales are rung up at shops. Switch to a shop in the location menu at the top of the page.
        </Alert>
      )}
      {itemsQ.isError && (
        <Alert tone="danger" title="Could not load the items" action={<Button size="sm" onClick={() => void itemsQ.refetch()}>Try again</Button>}>
          {rpcErrorMessage(itemsQ.error)}
        </Alert>
      )}

      <div className="pos" style={{ marginTop: isShop ? 0 : 'var(--space-4)' }}>
        <section className="pos-main" aria-label="Items">
          <div className="pos-find">
            <TextField
              label="Search or scan"
              icon="search"
              placeholder="Name, SKU or barcode"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              data-scan-target
              autoComplete="off"
              disabled={!isShop}
            />
            <Button
              size="lg"
              icon="camera"
              disabled={!isShop}
              onClick={() => {
                setCameraLoaded(true);
                setCameraOpen(true);
              }}
            >
              Scan with camera
            </Button>
          </div>
          <div className="pos-cats">
            <Tabs aria-label="Category" items={categories} value={category} onChange={setCategory} />
          </div>

          {shown.length === 0 ? (
            <EmptyState
              icon="search"
              title={items.length === 0 ? 'No items to sell yet' : 'No items match that'}
              description={items.length === 0 ? 'Mark items as sellable in Items, then they show up here.' : 'Try a different word or category.'}
              action={
                items.length > 0 ? (
                  <Button
                    onClick={() => {
                      setSearch('');
                      setCategory('all');
                    }}
                  >
                    Show all items
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="pos-grid">
              {shown.map((item) => {
                const fresh = unitsInStock(avail, item.id, 'fresh', 'unreserved');
                const dayOld = unitsInStock(avail, item.id, 'day_old', 'unreserved');
                const out = availQ.isSuccess && fresh < 1 && dayOld < 1;
                const inCart = lines.filter((l) => l.item.id === item.id).reduce((s, l) => s + l.qty, 0);
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="pos-tile"
                    disabled={!isShop || !availQ.isSuccess || out}
                    onClick={() => addItem(item)}
                    aria-label={`Add ${item.name}, ${formatMoney(item.list_price)}${out ? ', sold out' : ''}`}
                  >
                    <span className="pos-tile__name text-body-strong">{item.name}</span>
                    <span className="pos-tile__meta gz-mono text-caption">{item.sku}</span>
                    <span className="pos-tile__foot">
                      <span className="pos-tile__price text-h3">{formatMoney(item.list_price)}</span>
                      {inCart > 0 ? (
                        <Badge tone="accent" dot={false}>
                          {formatNumber(inCart)} in cart
                        </Badge>
                      ) : !availQ.isSuccess ? null : out ? (
                        <Badge tone="danger">Sold out</Badge>
                      ) : (
                        <span className={fresh >= 1 && fresh <= 6 ? 'pos-tile__stock is-low text-caption' : 'pos-tile__stock gz-muted text-caption'}>
                          {formatNumber(fresh >= 1 ? fresh : dayOld)}
                          {fresh >= 1 ? ' left' : ' day-old'}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <aside className="pos-cart" aria-label="Current sale">
          <Card
            title="Current sale"
            subtitle={unitCount > 0 ? `${formatNumber(unitCount)} ${unitCount === 1 ? 'item' : 'items'}` : undefined}
            actions={
              lines.length > 0 ? (
                <Button size="sm" variant="ghost" icon="trash" onClick={clearSale}>
                  Clear
                </Button>
              ) : undefined
            }
          >
            <CustomerPicker value={customerId} onChange={setCustomerId} />
            {availQ.isError && (
              <Alert tone="danger" title="Could not check stock" action={<Button onClick={() => void availQ.refetch()}>Try again</Button>}>
                Reload stock before taking payment.
              </Alert>
            )}

            {lines.length === 0 ? (
              <p className="pos-empty text-body">Nothing in the sale yet. Tap an item or scan a barcode to start.</p>
            ) : (
              <ul className="pos-lines">
                {lines.map((l, idx) => {
                  const unit = unitPriceFor(l.item.list_price, l.condition, markdown);
                  const stock = unitsInStock(avail, l.item.id, l.condition, 'unreserved');
                  const amounts = totals.lines[idx];
                  return (
                    <li key={l.key} className="pos-line">
                      <div className="pos-line__top">
                        <div>
                          <div className="pos-line__name">{l.item.name}</div>
                          <div className="pos-line__price text-body-sm">
                            {formatMoney(unit)} each{l.condition === 'day_old' ? `, day-old (${formatPct(markdown, 0)} off)` : ''}
                          </div>
                        </div>
                        <div className="gz-row" style={{ flexWrap: 'nowrap', gap: 'var(--space-1)' }}>
                          <div className="pos-line__total">{formatMoney(amounts?.net ?? 0)}</div>
                          <Button size="sm" variant="ghost" icon="x" aria-label={`Remove ${l.item.name}`} onClick={() => remove(l.key)} />
                        </div>
                      </div>
                      <div className="pos-line__ctrl">
                        <QtyStepper size="lg" label={`Quantity of ${l.item.name}`} value={l.qty} onChange={(n) => patch(l.key, { qty: n })} />
                        <TextField
                          className="pos-line__disc"
                          label="Manual Discount Override (%)"
                          disabled={Boolean(appliedCode)}
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={100}
                          step="any"
                          value={l.discountPct === 0 ? '' : String(l.discountPct)}
                          placeholder="0"
                          onChange={(e) => patch(l.key, { discountPct: Math.min(100, Math.max(0, toNumber(e.target.value))) })}
                        />
                      </div>
                      {l.item.item_type === 'finished' && (
                        <Tabs
                          aria-label={`Freshness of ${l.item.name}`}
                          items={[
                            { value: 'fresh', label: 'Fresh' },
                            { value: 'day_old', label: 'Day-old' },
                          ]}
                          value={l.condition}
                          onChange={(v) => setCondition(l.key, v as StockCondition)}
                        />
                      )}
                      {shortLines.has(l.key) && (
                        <span className="pos-warn text-body-sm">
                          <Icon name="alert" size={16} />
                          {l.qty > stock
                            ? `Only ${formatNumber(stock)} ${l.condition === 'day_old' ? 'day-old units' : 'units'} available here`
                            : 'Shares stock with another item in this sale'}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="pos-code">
              <div className="pos-code__entry">
                <TextField
                  label="Discount Code"
                  value={codeInput}
                  autoComplete="off"
                  spellCheck={false}
                  error={codeError}
                  hint={codeInput.trim() && !appliedCode ? 'Apply the code before taking payment, or clear this field.' : undefined}
                  onChange={(e) => {
                    codeRequest.current += 1;
                    setCodeBusy(false);
                    setCodeInput(e.target.value);
                    setAppliedCode(null);
                    setCodeError('');
                  }}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyCode(); } }}
                />
                <Button onClick={() => void applyCode()} disabled={codeBusy || !codeInput.trim()}>{codeBusy ? 'Checking' : 'Apply code'}</Button>
              </div>
              {appliedCode && <Alert tone="success" title={`${appliedCode.name}: ${appliedCode.percent}% off`} action={<Button size="sm" onClick={clearCode}>Remove code</Button>} />}
              <p className="text-body-sm gz-muted">Use a discount code or a manual override. They cannot be combined.</p>
            </div>

            <fieldset className="pos-override" disabled={Boolean(appliedCode)}>
              <legend className="text-body-strong">Manual Discount Override</legend>
              <div className="pos-disc">
                <Select
                  label="Discount Type"
                  disabled={Boolean(appliedCode)}
                  value={discType}
                  onChange={(e) => setDiscType(e.target.value as 'pct' | 'amount')}
                  options={[
                    { value: 'pct', label: 'Percent (%)' },
                    { value: 'amount', label: 'Amount ($)' },
                  ]}
                />
                <TextField
                  label={discType === 'pct' ? 'Percent Off' : 'Dollars Off'}
                  disabled={Boolean(appliedCode)}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  placeholder="0"
                  value={discValue}
                  onChange={(e) => setDiscValue(e.target.value)}
                />
              </div>
            </fieldset>

            <Checkbox label="Sales tax exempt" checked={taxExempt} onChange={(e) => {
              setTaxExempt(e.target.checked);
              if (!e.target.checked) setExemptionReason('');
            }} />
            {taxExempt && (
              <TextField label="Exemption reason or reference" value={exemptionReason} required maxLength={250}
                onChange={(e) => setExemptionReason(e.target.value)} />
            )}

            <dl className="pos-totals">
              <div>
                <dt>Subtotal</dt>
                <dd>{formatMoney(totals.subtotal)}</dd>
              </div>
              {totals.discountTotal > 0 && (
                <div>
                  <dt>Discounts</dt>
                  <dd>{formatMoney(-totals.discountTotal)}</dd>
                </div>
              )}
              <div>
                <dt>{taxExempt ? 'Tax exempt' : `Tax (${formatPct(taxRate, 2)})`}</dt>
                <dd>{formatMoney(totals.tax)}</dd>
              </div>
              <div className="is-total">
                <dt>Total</dt>
                <dd className="text-h1">{formatMoney(totals.total)}</dd>
              </div>
            </dl>

            {errorAlert && !payOpen && errorAlert}
            <Button
              variant="primary"
              size="lg"
              className="pos-charge"
              disabled={!isShop || !stockReady || lines.length === 0 || (taxExempt && !exemptionReason.trim()) || Boolean(codeInput.trim() && !appliedCode)}
              onClick={() => {
                sale.reset();
                setPaymentLocation(locationId);
              }}
            >
              {lines.length === 0 ? 'Charge' : `Charge ${formatMoney(totals.total)}`}
            </Button>
          </Card>
        </aside>
      </div>

      <PaymentDialog
        open={payOpen}
        onClose={() => setPaymentLocation(null)}
        title="Take payment"
        total={totals.total}
        busy={sale.isPending}
        blocked={!stockReady}
        error={errorAlert ?? (!stockReady && <Alert tone="warning" title="Stock availability changed">Go back to review the cart before taking payment.</Alert>)}
        confirmLabel="Complete sale"
        onConfirm={(payment) => sale.mutate(payment)}
      />

      {cameraLoaded && (
        <Suspense fallback={null}>
          <CameraScanner
            open={cameraOpen}
            onClose={() => setCameraOpen(false)}
            onScan={(code) => handleScan(code)}
            title="Scan an item"
            continuous={false}
          />
        </Suspense>
      )}
    </>
  );
}

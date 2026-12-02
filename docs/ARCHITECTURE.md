Warning: truncated output (original token count: 11903)
Total output lines: 574

# Glazed ERP architecture (build contract)

> The approved architecture for the build, produced by a planning subagent on 2026-11-09 and approved by the user. Every agent building features follows it. If the code has to differ, update this file in the same change.
> Decisions made after this spec (they override it): 4 locations (Provo, Orem, Lehi shops + Central Kitchen Lindon); wow factors = forecast/bake plan, freshness & waste, auto-replenish; generic role logins; tax 7.25%; approved design tokens z-index/motion/breakpoints/chart + Dialog/ChartCard.


I read README.md, PROGRESS.md, DESIGN_SYSTEM.md, components/index.d.ts, tokens.json, and also scripts/check-design.sh. These project rules change the plan:

- **Design lint scope.** `check-design.sh` lints every `.ts/.tsx/.css/.html` file except files under `scripts/` and `design-system/`. So:
  - The seed generator should live in `scripts/seed/`.
  - Chart colors must be `var(--pink-500)` and the like. SVG `fill` accepts CSS variables.
  - The barcode and label colors must not be written as hex in our code.
  - `.sql` files are not linted.
- **Missing components.** The design system has no Dialog/Modal, Drawer, Chart, z-index or breakpoint tokens. Build Dialog and ChartCard from tokens (`radius-xl`, `shadow-lg`, `overlay`), tell the user, and ask before adding a z-index token.
- **Parallel agents and PROGRESS.md.** Hooks block edits until each agent has read README, PROGRESS and DESIGN_SYSTEM. Each session also has to add a PROGRESS.md entry, so parallel agents will collide on PROGRESS.md. Run each workstream in its own git worktree or branch. The lead merges them in order and consolidates the changelog (at most 10 entries, archive the overflow).

---

## 1. Postgres schema

**Conventions**
- Primary keys are `bigint generated always as identity`. Profiles are the exception and use the auth uuid.
- Money is `numeric(12,2)`. Unit costs are `numeric(14,4)`. Quantities are `numeric(12,3)`, in the item's base unit.
- Every operational table has `created_at` and `created_by uuid`.
- `business_date` is calculated as `(now() at time zone 'America/Denver')::date`.

**Reference data**
- `locations(id, code PRV|ORM|LEH|KIT, name, kind shop|kitchen, address, size_factor, tax_rate, open_time, close_time, closed_weekdays int[])`. The Provo shop is closed Sundays, which gives a realistic weekday pattern.
- `items`:
  - Identity: `id, sku (unique, mono), name, category, barcode (unique), item_type raw|packaging|finished|resale|kit`.
  - Flags: `is_sellable, is_purchasable, is_manufactured`.
  - Units and price: `uom (each|lb|gal)`, `list_price`.
  - Planning: `reorder_point` (stored and editable), `safety_stock_override`, `preferred_supplier_id`, `lead_time_days`.
  - Freshness: `shelf_life_days`.
  - Seasonality: `season_start_md`, `season_end_md`.
  - Other: `pack_size`, `is_active`.
- `item_suppliers(item_id, supplier_id, supplier_sku, unit_cost, quoted_lead_time_days, pack_size, is_preferred)`
- `bom_lines(parent_item_id, component_item_id, qty_per)`. These are single-level. Ordinary kits are assembled when sold; manufactured kits are produced into inventory and sold from stock. Manufactured items use production orders.
- `suppliers(id, code, name, contact_name, email, phone, address, terms_label 'Net 30', terms_days, quoted_lead_time_days, notes, is_active)`
- `customers(id, auth_user_id null, name, kind walk_in|retail|business, email, phone, home_location_id)`
- `profiles(user_id uuid PK, full_name, role app_role, home_location_id, customer_id)`
- `reason_codes(code PK, category adjustment|waste|scrap|rework|return, label)`. Codes:
  - Adjustment: COUNT, DAMAGE.
  - Waste: EXPIRED, DROPPED, BURNT, OVERPROD.
  - Scrap and rework: UNDERPROOF, MISSHAPEN, FILL_LEAK, GLAZE_DEFECT.
  - Returns: QUALITY_STALE, FOREIGN_OBJ, WRONG_ITEM, CHANGED_MIND.
- `promotions(id, name, starts_on, ends_on, location_id null, item_id null, discount_pct, expected_lift)`
- `app_settings`, a single row (id=1):
  - EOQ costs: `ordering_cost_per_po` (45.00) and `holding_cost_rate_annual` (0.25).
  - Planning: `service_level_z` (1.65), `usage_window_days` (90), `review_period_days` (7), `use_actual_lead_time` (false), `bake_buffer_pct` (0.08).
  - Freshness: `day_old_markdown_pct` (0.50).
  - Scorecard: `score_w_ontime/.40`, `score_w_fill/.35`, `score_w_lead/.25`, `keep_threshold` (90), `watch_threshold` (75).
  - Other: `timezone`.
- `doc_sequences(prefix PK, next_no)`. Document numbers are `ORD-00481`, `RCPT-`, `RET-`, `PO-`, `MO-`, `TRF-`, `ADJ-`, `BAKE-`.

**Inventory: ledger plus balances**
- `inventory_transactions` is the source of truth:
  - Key fields: `id, txn_at, business_date, item_id, location_id, condition fresh|day_old, qty_delta (signed), unit_cost, value_delta (rounded to cents)`.
  - `txn_type` values: opening, receipt_po, sale, sale_return, return_scrap, transfer_out, transfer_in, adjust_count, adjust_damage, waste, dayold_out, dayold_in, prod_issue, prod_receipt.
  - Links: `reason_code, ref_type, ref_id, ref_line_id, journal_entry_id, user_id, note`.
- `inventory_balances(item_id, location_id, condition, qty_on_hand)` with PK (item, location, condition) and `check (qty_on_hand >= 0)`. It is maintained only by `_post_inventory`.
- `item_costs(item_id PK, qty_total, value_total, avg_cost generated as value_total/nullif(qty_total,0))`. This holds a company-wide weighted average cost. Transfers and day-old reclassification don't change cost.

**Weighted-average cost rule (inside `_post_inventory`)**
1. Lock the `item_costs` row `FOR UPDATE`.
2. Inbound (receipt, production receipt, opening, restock return): `value_delta = round(qty * given_cost, 2)`.
3. Outbound: `value_delta = -round(qty * avg_cost, 2)`. If the movement takes the last unit company-wide, `value_delta = -value_total` so no rounding residue is left.
4. Update `qty_total` and `value_total`, then upsert the balance row.

Result: Î£`value_total` equals Î£ ledger `value_delta`, which equals GL account 1200 to the cent. This is the main reconciliation assertion.

**Freshness**
- Finished donuts carry a condition: fresh or day_old.
- `close_business_day` turns yesterday's day_old stock into waste (EXPIRED) and today's fresh stock into day_old.
- The POS charges day_old lines at `list_price*(1-markdown)`.
- `day_closes(location_id, business_date)` makes the close idempotent.

**Documents**
- Sales:
  - `sales(id, receipt_no, location_id, business_date, sold_at, cashier_id, customer_id, channel pos|sales_order|exchange|history_batch, ticket_count, subtotal, discount_total, tax_total, total, payment_method, tendered, change_due, sales_order_id, exchange_return_id)`
  - `sale_lines(id, sale_id, item_id, condition, qty, unit_price, discount_amt, line_net, unit_cost, cogs_total, qty_returned)`. Ordinary kit lines store the cost of their exploded components; manufactured kit lines store finished-stock cost.
- Returns:
  - `returns(id, return_no, sale_id, location_id, kind return|exchange, refund_total, net_due, exchange_sale_id, processed_by, returned_at)`
  - `return_lines(return_id, sale_line_id, item_id, qty, disposition restock|quality_failure, reason_code, refund_amt, cost_amt)`
- Sales orders:
  - `sales_orders(id, so_number ORD-, customer_id, location_id, channel counter|phone|catering|online, status placed|fulfilled|closed|cancelled, requested_for timestamptz, fulfilled_at, closed_at, cancelled_reason, sale_id, notes)`
  - `so_lines(so_id, item_id, qty, unit_price, qty_fulfilled)`
- Transfers:
  - `transfers(id, trf_no, from_location_id, to_location_id, status planned|completed|cancelled, bake_plan_id, completed_at)`
  - `transfer_lines(transfer_id, item_id, qty)`
- Adjustments:
  - `inventory_adjustments(id, adj_no, location_id, kind cycle_count|damage|waste|day_close, note, posted_at)`
  - `adjustment_lines(adj_id, item_id, condition, system_qty, counted_qty, qty_delta, reason_code, value_delta)`
- Production:
  - `production_orders(id, mo_number, item_id, location_id, status planned|in_progress|completed|cancelled, qty_planned, qty_started, qty_good, qty_scrapped, qty_reworked, due_date, started_at, finished_at, unit_cost, issued_value, bake_plan_id)`
  - `production_defects(mo_id, kind scrap|rework, qty, reason_code)`
- Purchasing:
  - `purchase_orders(id, po_number, supplier_id, ship_to_location_id, status draft|sent|received|closed|cancelled, source manual|auto_replenish|sim, sent_on, expected_on, quoted_lead_days, total, notes)`. A partial receipt keeps the status at `sent` and the UI shows a "Partially received" badge.
  - `po_lines(po_id, item_id, qty_ordered, unit_cost, qty_received, qty_cancelled, expected_on)`
  - `po_receipts(id, po_id, location_id, received_on, received_by)`
  - `po_receipt_lines(receipt_id, po_line_id, qty)`
- Accounts payable:
  - `ap_bills(id, supplier_id, po_id, receipt_id, bill_date, due_date = bill_date + terms_days, amount, amount_paid, status open|paid)`
  - `ap_payments(id, bill_id, paid_on, amount, method)`
- Forecasting:
  - `forecast_runs(id, as_of, created_at)`
  - `demand_forecasts(run_id, item_id, location_id, forecast_date, qty, base, weekday_idx, trend_factor, season_factor, promo_lift)`
  - `bake_plans(id, plan_no, plan_date, status draft|released, buffer_pct)`
  - `bake_plan_lines(plan_id, item_id, location_id, forecast_qty, so_qty, planned_qty, override_qty)`
- `app_events(id, topic, entity, entity_id, location_id, customer_id, actor_id, summary, at)`. This is the realtime feed and also the activity log.

**GL-lite**
- `gl_accounts(code PK, name, type, statement)`
- `journal_entries(id, entry_date, source_type, source_id, memo)`
- `journal_lines(entry_id, account_code, location_id, debit, credit)`
- Accounts:
  - 1000 Cash, 1200 Inventory, 1300 WIP
  - 2000 Accounts payable, 2100 Sales tax payable
  - 3000 Owner equity
  - 4000 Sales, 4100 Sales returns (contra), 4200 Discounts (contra)
  - 5000 COGS, 5100 Waste and spoilage, 5150 Quality returns, 5200 Production scrap, 5300 Inventory adjustments
  - 6000 Labor, 6100 Rent and utilities
- A constraint trigger checks that Î£debit = Î£credit for each entry.

---

## 2. RPC functions

**Shared rules for all public RPCs**
- `SECURITY DEFINER`, `set search_path = public`, and one transaction per call.
- Each starts with `perform _require_role(...)` and finishes with `_emit_event`.
- Each accepts an optional `p_at timestamptz` that is honored only when `_is_system()` is true (`session_user='postgres' or auth.role()='service_role'`). Use `session_user`, not `current_user`, because `current_user` inside a definer function is always the owner. This override is how the seed replays history through the same code the UI uses.
- Items are locked in sorted `item_id` order to avoid deadlocks.
- Prices are always read on the server. The client price is never trusted.

**Internal helpers** (EXECUTE revoked from public, anon and authenticated)

`_post_inventory(item, loc, cond, qty_delta, txn_type, unit_cost?, ref_type, ref_id, ref_line_id, reason, at, journal_id) â†’ numeric cost`, `_post_journal(date, source_type, source_id, memo, lines jsonb) â†’ id`, `_post_sale(...)` (shared by POS, sales orders and exchanges), `_next_doc_no(prefix)`, `_emit_event(...)`, `_require_role(roles[])`, `_is_system()`, `_now(p_at)`.

**Public RPCs: what each one writes**

| RPC | Inventory ledger | Cost | GL |
|---|---|---|---|
| `complete_sale(p_location_id, p_lines[{item_id,qty,condition,discount_pct?}], p_order_discount{type,value}?, p_payment{method,tendered}, p_customer_id?)` â†’ `{sale_id, receipt_no, total, change_due}` | `sale` out per line. Ordinary kits explode to components; manufactured kits issue finished stock. | WAC out; `sale_lines.unit_cost` stored | Dr Cash / Cr Sales, Cr Tax; Dr COGS / Cr Inventory |
| `process_return(p_sale_id, p_lines[{sale_line_id,qty,disposition,reason_code}], p_exchange_lines?, p_refund_method)` â†’ `{return_id, return_no, refund_total, exchange_sale_id, net_due}` | `sale_return` in at the original `unit_cost`. A quality failure is also posted as `return_scrap` out with its reason. | Restock updates WAC | Dr Sales returns, Dr Tax / Cr Cash; Dr Inventory / Cr COGS; quality failure: Dr 5150 / Cr Inventory. An exchange also calls `_post_sale`, so cash is netted. |
| `create_sales_order(p_customer_id, p_location_id, p_requested_for, p_lines, p_channel, p_notes)` â†’ so_id | none (stock is allocated through a view) | â€“ | â€“ |
| `place_pickup_order(p_location_id, p_pickup_at, p_lines)` (customer) | none | â€“ | â€“ |
| `fulfill_sales_order(p_so_id, p_payment)` | via `_post_sale`. Fails with a shortage list if stock is missing. | WAC | same as a sale |
| `close_sales_order`, `cancel_sales_order(p_so_id, p_reason)` | â€“ | â€“ | â€“ |
| `create_transfer(p_from, p_to, p_lines, p_complete=true)`, `complete_transfer(p_id)` | out and in at avg cost | none | none |
| `post_adjustment(p_location, p_kind, p_lines[{item_id,condition,counted_qty \| qty_delta,reason_code}])` | adjust_count or adjust_damage | WAC | Dr/Cr 5300 â†” 1200 |
| `log_waste(p_location, p_lines[{item_id,condition,qty,reason_code}])` | waste | WAC | Dr 5100 / Cr 1200 |
| `close_business_day(p_location, p_date)` | dayold_out/in reclass; day-old waste with reason EXPIRED | â€“ | Dr 5100 for the waste |
| `create_purchase_order(p_supplier, p_ship_to, p_lines)` â†’ draft; `send_purchase_order(p_po_id)` sets sent_on and expected_on (sent date + quoted lead time) | â€“ | â€“ | â€“ |
| `receive_purchase_order(p_po_id, p_location_id, p_received_on, p_lines[{po_line_id,qty}])` | receipt_po in | WAC is recalculated at the PO unit cost | Dr 1200 / Cr 2000; creates `ap_bills` with the due date from the supplier's terms. Status becomes received when every line is complete. |
| `close_purchase_order(p_po_id)` | â€“ (whatever is still open becomes `qty_cancelled`, which lowers fill rate) | â€“ | â€“ |
| `record_ap_payment(p_bill_id, p_amount, p_paid_on, p_method)` | â€“ | â€“ | Dr 2000 / Cr 1000 |
| `auto_replenish(p_use_rop=true, p_use_mrp=true, p_horizon_days=7)` â†’ `[{po_id, supplier, lines, total}]` | â€“ | â€“ | Creates draft POs grouped by preferred supplier. Skips items that already have an open draft. |
| `apply_computed_reorder_points(p_item_ids?)` | â€“ | â€“ | Copies the calculated ROP into `items.reorder_point` |
| `create_production_order(p_item, p_qty_planned, p_due_date, p_location_id)` | â€“ | â€“ | Active manufactured item with a BOM; location is an active shop or kitchen. |
| `start_production_order(p_mo_id, p_qty_started)` | prod_issue: qty_started Ã— BOM. Fails with a shortage list. | WAC out | Dr 1300 WIP / Cr 1200 |
| `complete_production_order(p_mo_id, p_qty_good, p_defects[{kind,qty,reason_code}])` (good + scrap = started; rework is counted within good) | prod_receipt: good units at the rolled-up unit cost (`issued_value / qty_started`) | WAC in | Dr 1200 (good) and Dr 5200 (scrap) / Cr 1300 |
| `generate_forecast(p_as_of, p_start, p_days)` â†’ run_id | â€“ | â€“ | â€“ |
| `build_bake_plan(p_plan_date, p_buffer_pct?)` â†’ plan_id. Planned qty = forecast Ã— (1 + buffer) + confirmed sales-order qty for that date, rounded up to whole dozens. | â€“ | â€“ | â€“ |
| `release_bake_plan(p_plan_id)`: **one click** creates one production order per item at the kitchen plus a planned transfer from the kitchen to each shop | â€“ | â€“ | â€“ |
| `record_expense(p_date, p_account, p_amount, p_memo)` | â€“ | â€“ | Dr 6xxx / Cr 1000 |

**Backorders and estimated availability**
- `v_item_availability(item, location)` shows:
  - on_hand (fresh and day_old)
  - allocated: open `placed` sales-order qty at that location
  - available = on_hand âˆ’ allocated
  - backordered = max(0, allocated âˆ’ on_hand)
  - on_order: remaining qty on open POs
  - est_available_date
- How `est_available_date` is chosen:
  - If available > 0, it's today.
  - For a manufactured item, it's the earliest due date of an open production order, or tomorrow.
  - For a purchased item, it's the earliest open PO line `expected_on` whose cumulative remaining qty covers the shortage. If no PO covers it, it's today + the quoted lead time (+1 day if the item must be transferred to a shop).
- PO-level backorders: a partially received PO line has remaining qty = ordered âˆ’ received âˆ’ cancelled and keeps its expected date.

---

## 3. Views and SQL

- **Usage from sales history** (`v_item_daily_usage`):
  - Uses `generate_series` over the usage window, so days with no sales count as zero.
  - Each item's usage is its direct net sales, minus restocked returns, plus Î£(parent qty sold Ã— `bom.qty_per`) for every parent item that contains it.
- **`v_reorder_analysis`** (purchasable items, company-wide):
  - dÌ„ and Ïƒ_d come from daily usage.
  - L is the quoted lead time, or the actual average when `use_actual_lead_time` is on. Ïƒ_L comes from receipts.
  - SS = zÂ·âˆš(LÂ·Ïƒ_dÂ² + dÌ„Â²Â·Ïƒ_LÂ²)
  - ROP = dÌ„Â·L + SS
  - D = 365Â·dÌ„
  - EOQ = âˆš(2Â·DÂ·S / (H_rateÂ·avg_cost)), rounded up to the pack size.
  - IP = on_hand + on_order âˆ’ backordered.
  - The suggested qty applies when IP â‰¤ ROP: ceil_pack(ROP + EOQ âˆ’ IP).
  - stockout_date = today + IP/dÌ„
  - order_by = stockout_date âˆ’ L, flagged "Order now" or "Late".
  - It shows the stored ROP next to the calculated ROP.
- **`v_periodic_review`**: S = dÌ„(L+R) + zÂ·Ïƒ_dÂ·âˆš(L+R) and order = max(0, S âˆ’ IP). R is the review period.
- **`v_supplier_scorecard`** (from closed or received POs over the last 180 days):
  - on_time_rate: the share of POs whose last receipt was on or before expected_on.
  - avg_actual_lead and avg_quoted_lead (first receipt minus sent_on).
  - fill_rate = Î£received / Î£ordered.
  - lead_score = clamp(1 âˆ’ max(0, actual âˆ’ quoted)/quoted, 0, 1).
  - score = 100Â·(w1Â·on_time + w2Â·fill + w3Â·lead_score).
  - rating: keep at 90 or above, watch at 75 or above, otherwise replace.
  - Payments: amount_owed, next_due_date, overdue_amount and pct_paid_on_time from the AP tables. These are shown but not scored.
- **`mrp_weekly(p_start=today, p_weeks=4, p_include_forecast=false)`**: a recursive SQL calculation over purchasable items and weeks.
  - Gross demand includes outstanding placed sales and optional forecast, exploded through single-level BOMs. Manufactured-kit sales and forecasts do not explode their BOM: planned manufactured-kit production orders create component demand at their due dates. Started orders have already issued components.
  - Company-wide stock and remaining sent-PO receipts are netted in date order. The planned order covers the peak shortage within each week, rounded to supplier packs; surplus carries forward. The order-by date is the first shortage date minus lead time.
- **`production_report(p_from, p_to)`**: lists orders of all statuses created in the inclusive Denver date range, with location, quantities and timestamps. Per-item metrics use only completed orders: yield = good/started, scrap rate = scrap/started, first-pass yield = (good âˆ’ reworked)/started, schedule attainment = good/planned, and cost per good unit = issued value/good. Quantities and costs remain grouped by item to avoid combining unlike units.
- **`pnl(p_from, p_to, p_location?)`** reads only from `journal_lines`:
  - Gross sales âˆ’ returns âˆ’ discounts = net sales.
  - Then purchased COGS, direct production labor, packaging, waste, quality returns, scrap and ad…1903 tokens truncated…stock at the markdown price.
4. **Returns.** About 0.3% of lines: 60% quality failure (reason codes) and 40% exchanges.
5. **`close_business_day`** for each shop, plus occasional `log_waste` (DROPPED, BURNT).
6. **Purchasing.**
   - A continuous ROP check, plus a periodic review every Monday.
   - Purchase qty is the EOQ rounded up to the pack size. POs are sent the same day.
   - Receipts arrive at actual lead time = quoted + the supplier's delay distribution. Partial shipments create a backorder and a later second receipt.
   - Suppliers also raise prices at times (flour +8% in September, butter fluctuates) so weighted-average cost changes visibly.
7. **AP.** Bills are created at receipt and paid on the due date Â±2 days. One supplier is usually paid late. The last 30 days stay open, so there is an amount owed and one overdue bill.
8. **Weekly cycle counts** on 3 items with small differences, plus occasional damage.
9. **Historical catering and pickup sales orders** (about 4 per week), each placed, then fulfilled and closed. About 5% are cancelled.
10. **Monthly expenses**: labor and rent.

**Future data**
- About 14 confirmed (`placed`) catering and pickup sales orders over the next 4 weeks, sized so the MRP grid shows shortages, with a large Thanksgiving week. Examples:
  - BYU Student Life: 30 dozen Original glazed + 10 dozen Maple bar for finals week.
  - A Lehi coworking space holiday party: 20 dozen assorted.
- 3 open POs: Sweet Peak is overdue and Beehive is due next week. These are the MRP's scheduled receipts.
- A planned "Thanksgiving dozen" promotion that the forecast picks up.
- A draft bake plan for tomorrow.
- 2 open customer pickup orders.
- After the history loop: `generate_forecast` for each of the last 56 days, to feed forecast accuracy.

**Item catalog (35 items, barcode `GZ1xxxxx`, Code 128)**

| SKU | Item | Type/uom | Cost | Price | Supplier (quoted lead time) |
|---|---|---|---|---|---|
| DN-GLZ | Original glazed | finished/each | rolled up â‰ˆ0.29 | 1.79 | Kitchen (1 d) |
| DN-CHF | Chocolate frosted | finished | â‰ˆ0.33 | 1.99 | Kitchen |
| DN-MPL | Maple bar | finished | â‰ˆ0.42 | 2.49 | Kitchen |
| DN-RSP | Raspberry filled | finished | â‰ˆ0.48 | 2.49 | Kitchen |
| DN-BCR | Boston cream | finished | â‰ˆ0.50 | 2.59 | Kitchen |
| DN-FRT | Apple fritter | finished | â‰ˆ0.62 | 3.49 | Kitchen |
| DN-PSC | Pumpkin spice cake (Sepâ€“Nov) | finished | â‰ˆ0.36 | 2.29 | Kitchen |
| KT-GFT | Coffee gift kit | kit | â‰ˆ12.50 | 29.99 | assembled at sale |
| BV-DRP | Drip coffee 16 oz | kit | â‰ˆ0.45 | 2.49 | assembled at sale |
| BV-CBR | Cold brew bottle | resale | 1.10 | 3.99 | Bonneville (7) |
| BV-CML | Chocolate milk pint | resale | 0.85 | 2.49 | Cache Valley (2) |
| RS-BNS | House blend beans 12 oz | resale | 6.20 | 14.99 | Bonneville (7) |
| RS-MUG | Glazed mug | resale | 4.50 | 12.99 | Bonneville (7) |
| RM-FLR | Bread flour (lb) | raw | 0.42 | â€“ | Wasatch Mill (3) |
| RM-SUG | Granulated sugar (lb) | raw | 0.55 | â€“ | Wasatch Mill (3) |
| RM-PSG | Powdered sugar (lb) | raw | 0.78 | â€“ | Wasatch Mill (3) |
| RM-YST | Instant yeast (lb) | raw | 4.20 | â€“ | Intermountain (5) |
| RM-OIL | Frying oil (lb) | raw | 1.15 | â€“ | Intermountain (5) |
| RM-CIN | Cinnamon (lb) | raw | 6.50 | â€“ | Intermountain (5) |
| RM-PSS | Pumpkin pie spice (lb) | raw | 9.80 | â€“ | Intermountain (5) |
| RM-VAN | Vanilla glaze base (lb) | raw | 2.40 | â€“ | Intermountain (5) |
| RM-EGG | Liquid eggs (lb) | raw | 2.10 | â€“ | Cache Valley (2) |
| RM-MLK | Whole milk (gal) | raw | 3.80 | â€“ | Cache Valley (2) |
| RM-BTR | Butter (lb) | raw | 3.60 | â€“ | Cache Valley (2) |
| RM-CHC | Chocolate icing base (lb) | raw | 3.20 | â€“ | Sweet Peak (10) |
| RM-MPL | Maple glaze base (lb) | raw | 3.40 | â€“ | Sweet Peak (10) |
| RM-RSP | Raspberry filling (lb) | raw | 3.90 | â€“ | Sweet Peak (10) |
| RM-CRM | Bavarian cream (lb) | raw | 3.50 | â€“ | Sweet Peak (10) |
| RM-PMP | Pumpkin puree (lb) | raw | 1.60 | â€“ | Sweet Peak (10) |
| RM-APL | Diced apples (lb) | raw | 1.80 | â€“ | Harvest Valley (3) |
| RM-CBN | Bulk coffee beans (lb) | raw | 7.50 | â€“ | Bonneville (7) |
| PK-BAG | Donut bag | packaging | 0.06 | â€“ | Beehive (14) |
| PK-BOX | Dozen box | packaging | 0.42 | â€“ | Beehive (14) |
| PK-CUP / PK-LID | Hot cup / lid | packaging | 0.11 / 0.04 | â€“ | Beehive (14) |
| PK-GBX | Gift box | packaging | 1.80 | â€“ | Beehive (14) |

**BOMs (per 1 donut or 1 kit; 9 parent items)**
- **Base dough** (used in Original glazed): flour .090, sugar .012, yeast .002, eggs .010, milk .004 gal, butter .008, oil .030, vanilla glaze .040, bag .30, box .06.
- **Chocolate frosted** = base dough with vanilla glaze .015 + chocolate icing .035.
- **Maple bar** = base dough Ã—1.3 + maple glaze .045 (no vanilla glaze).
- **Raspberry filled** = base dough + raspberry filling .060 + powdered sugar .015 (no glaze).
- **Boston cream** = base dough + Bavarian cream .070 + chocolate icing .030.
- **Apple fritter**: flour .14, sugar .02, yeast .003, eggs .015, milk .006, butter .012, oil .05, apples .08, cinnamon .002, vanilla glaze .05, bag .3, box .06.
- **Pumpkin spice cake**: flour .08, sugar .025, eggs .02, milk .004, butter .01, oil .03, pumpkin puree .04, pumpkin spice .003, vanilla glaze .03, bag .3, box .06.
- **Coffee gift kit**: beans bag 1, mug 1, gift box 1.
- **Drip coffee**: bulk beans .04 lb, cup 1, lid 1.

**Suppliers: terms, reliability and expected rating**

| Supplier | Terms | Actual vs quoted lead time, on-time, fill | Rating |
|---|---|---|---|
| Wasatch Mill & Grain | Net 30 | +0.1 d, 97% on-time, 99% fill | keep |
| Intermountain Foodservice | Net 30 | +1.0 d, 85%, 95% | watch |
| Cache Valley Dairy | Net 15 | +0 d, 98%, 99% | keep |
| Sweet Peak Confections | Net 45 | +3.2 d, 58%, 87% | replace |
| Beehive Packaging Co. | Net 30 | +1.5 d, 78%, 93% | watch |
| Bonneville Coffee Roasters | Net 30 | +0.3 d, 94%, 98% | keep |
| Harvest Valley Produce | Net 15 | +0.5 d, 90%, 96% | keep |

**Customers (13)**
- Walk-in customer.
- Businesses: BYU Student Life Office, Orem Fire Station 2, Silicon Slopes Cowork (Lehi), Provo High PTA, Timpanogos Dental, Utah Valley Realty Group.
- Individuals: Ava Thompson, Liam Nguyen, Sofia Martinez, Noah Peterson, Emma Jensen, Ethan Clark.

---

## 6. Frontend

**Staff app** (`SidebarNav` with the donut mark; nav items filtered by role)
- **Sell**
  - `/pos`: scan to add, fresh or day-old, discounts, tender
  - `/pos/receipt/:id`: prints, with a Code 128 receipt number that can be scanned to start a return
  - `/sales`
  - `/orders`: tabs by status, with `/orders/new` and `/orders/:id`
  - `/returns`: scan a receipt, then return or exchange
- **Make**
  - `/forecast`: tabs for Forecast, Bake plan and Accuracy
  - `/production` and `/production/:id`
  - `/production/report`
  - `/freshness`: day close, waste log and waste dashboard
- **Stock**
  - `/inventory`: item Ã— location grid, backordered qty, est. date available
  - `/inventory/:itemId`: ledger and cost history
  - `/inventory/transfers`
  - `/inventory/adjust`: scan to count or adjust
  - `/inventory/receive`: scan to receive against a PO
  - `/inventory/labels`
- **Buy**
  - `/purchasing` and `/purchasing/:id`
  - `/purchasing/:id/print`
  - `/purchasing/replenish`: one-click replenishment, with ROP/EOQ and MRP sources
  - `/purchasing/review`: periodic review
  - `/suppliers` and `/suppliers/:id`
  - `/suppliers/scorecard`
  - `/mrp`
- **Insights**
  - `/` dashboard
  - `/reports`
  - `/finance`: P&L, valuation, turnover, AP, journal
- **Setup**
  - `/items`: master data, BOM, barcode
  - `/customers`
  - `/settings`
  - `/about`

**Customer portal** (`/shop`, a separate light layout):
- `/shop`: catalog with availability by shop
- `/shop/cart`: choose a pickup time
- `/shop/orders`: live status
- `/shop/login` and `/shop/signup`

**Shared libraries**
- `src/lib/supabase.ts`, `queryClient.ts`, and `queryKeys.ts` (all keys defined up front).
- `src/lib/format.ts` (en-US Intl):
  - `formatMoney` â†’ $342.75
  - `formatDate` â†’ Nov 9, 2026
  - `formatTime` â†’ 9:00 AM
  - `formatQty(q, uom)` â†’ "14 dozen" when the item is a donut and q is divisible by 12
  - `formatPct`
  - `docNo`, rendered in mono
  - business-date helpers in the America/Denver time zone
- `src/hooks/useBarcodeScanner({onScan, minLength=6})`:
  - Handles keyboard-wedge scanners: keystrokes arriving less than 40 ms apart and ending in Enter.
  - Ignores normal typing in fields unless the field has `data-scan-target`.
- `CameraScanner`: `@zxing/browser`, which handles Code 128 on iOS Safari.
- `BarcodeLabel`: JsBarcode SVG inside a container forced to `data-theme="light"`.
- `useRealtimeInvalidation`, `usePresence`, `useRole`, and `<RequireRole>`.
- Charts use Recharts inside a token-styled `ChartCard`.
- `Dialog`, built from tokens.
- Print CSS that hides the app shell.
- GitHub Pages publishes Vite `dist/` through `.github/workflows/pages.yml` on pushes to main. Vite/router/full-page links use the repository prefix. The custom `404.html` loads the SPA for direct nested routes; no server rewrites are required.
- Env: `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. The service-role key is local-only for the seed.

---

## 7. Workstreams

**Phase 0 (lead, done first, about 1â€“2 h): agree the contracts**
- `src/types/domain.ts`: enums for roles, item types, conditions, txn types, statuses, dispositions and reason categories, plus the parameter and return types for every RPC in Â§2.
- `supabase/CONTRACT.md`: RPC signatures, the `app_events` topic list (`sale.completed`, `return.processed`, `so.*`, `po.*`, `mo.*`, `transfer.*`, `inventory.adjusted`, `waste.logged`, `day.closed`, `bakeplan.released`, `settings.updated`) and view column lists.
- `src/lib/queryKeys.ts`, the route table and the nav config.
- Migration number blocks per stream: B 0001â€“0099, D 0100s, E 0200s, F 0300s, G 0400s, as `YYYYMMDDHHMMSS` prefixes per block.

| Stream | Owns | Depends on |
|---|---|---|
| **A** Scaffold and shell | Vite/TS/router/Query setup, `src/components/*` (12 ports plus the noted accessibility fixes, Dialog, ChartCard), app shell, top bar with location switcher and theme toggle, login with demo buttons, `src/lib/*`, `src/hooks/*` (scanner, realtime, role), BarcodeLabel, print CSS, placeholder pages in every `src/features/<x>/index.tsx`, `/about`, GitHub Pages workflow, README Â§4 | Phase 0 |
| **B** Database | All core migrations (schema, posting helpers, every RPC in Â§2, views and functions in Â§3, RLS, grants, realtime publication), `src/lib/rpc.ts` typed wrappers, `src/types/db.ts` (`supabase gen types --linked`), `scripts/verify/assertions.sql` | Phase 0 |
| **C** Seed | `scripts/seed/*`: simulator, catalog, runner, auth users, `npm run seed` / `seed:check` / `demo:prep` | Contract (writes simulator code in parallel); runs after B is pushed |
| **D** Selling | `features/pos`, `returns`, `orders`, `portal` (`/shop`), `labels` | A and B |
| **E** Stock and buying | `features/inventory` (on-hand, transfers, adjust, receive), `purchasing` (including print and replenish/review), `suppliers` (scorecard), `mrp`, `items` (BOM editor) | A and B |
| **F** Make | `features/forecast` (bake plan, accuracy), `production` (+ report), `freshness` (day close, waste dashboard) | A and B |
| **G** Insights | `features/dashboard` (KPIs, activity feed, presence), `reports`, `finance`, `settings`, `customers` | A and B |

**Order**
1. Phase 0.
2. A, B and C in parallel.
3. B pushes migrations and generates types, then C seeds the hosted DB.
4. D, E, F and G in parallel. Each replaces only its own feature folder. If a stream needs a new view, it adds a migration in its own block.
5. Integration: the lead merges branches in order (A, B, C, then Dâ€“G) and consolidates PROGRESS.md.
6. Verification and the demo run-through.

---

## 8. Risks and verification

**Risks**
- **Free Supabase projects pause after 7 days of inactivity.** Open the app daily, or upgrade during demo week.
- **The seed must be fresh before the demo.** Reseed the night before so history ends yesterday, and run `demo:prep` that morning (release the bake plan, complete production). The "Start day" button on the bake plan screen is the backup.
- **Business dates must use America/Denver everywhere.** UTC rollover at 5 PM local would otherwise shift the business date.
- **The public demo URL allows writes.** Keep `npm run seed` able to reset everything, and keep a database backup taken right after seeding.
- **Camera scanning needs HTTPS.** GitHub Pages provides it. For phone testing in dev, use `@vitejs/plugin-basic-ssl` with `--host`. iOS has no `BarcodeDetector`, so ZXing is required.
- **Labels must scan.** Print at 100% scale, black on white, with quiet zones. Test the USB scanner's Enter suffix.
- **RLS and grant mistakes are the biggest security risk.** Supabase grants EXECUTE on functions to anon and authenticated by default. Revoke it on every `_` helper and on all functions for anon. Every definer function needs `search_path` set. Check with `supabase db lint` and the Security Advisor.
- **`_is_system()` must use `session_user`.** Verify which session user the pooler reports before relying on `p_at`.
- **Concurrency.** Row locks in item order and the non-negative check constraint make two cashiers selling the last donut fail cleanly with a "only N left" message.
- **Seed size and timeouts.** Use hourly batches, run one transaction per simulated day with `statement_timeout = 0`, and connect directly or through the session pooler. Never paste the seed into the SQL editor.
- **Realtime may drop.** Show a reconnect indicator, and keep the 30 s refetch fallback.
- **Generated types drift.** Regenerate them after every migration.

**Verification**

1. **SQL assertions** (`scripts/verify/run.ts` runs `assertions.sql` against the hosted DB; it passes when no rows come back):
   - balances equal ledger sums
   - Î£`item_costs.value_total` equals Î£`value_delta`, which equals GL 1200
   - every journal entry balances
   - no negative balances
   - GL 2000 equals open AP
   - GL 4000 equals Î£ sales line net
   - net GL COGS equals Î£ sale COGS âˆ’ restocked returns
   - WIP is 0 once production orders are complete
   - minimum data counts: â‰¥25 items, each with barcode, cost, price, ROP and lead time; â‰¥5 BOM parents; â‰¥6 suppliers; â‰¥10 customers; history spanning at least 183 days
   - at least one keep, one watch and one replace rating
   - at least one MRP planned order in the next 4 weeks
   - RLS is enabled on every public table
   - anon can't execute any function
2. **RPC and RLS tests** in `BEGIN â€¦ ROLLBACK`:
   - Run each RPC with `set local role authenticated` and `request.jwt.claims` set to each role.
   - Cashiers can't create POs, and customers can't see costs or other customers' orders.
   - Use pgTAP with `supabase test db --linked` if the CLI supports it; otherwise use the Node runner.
3. **Browser checks against the GitHub Pages site**, with two contexts (manager and cashier) to check realtime. Scans are simulated by typing quickly and pressing Enter.

**Demo script (one per requirement)**
1. **POS:** sell three lines with a discount, then show the receipt. Valuation drops and the P&L rises live in the manager window.
2. **Inventory:** transfer stock, do a count adjustment (COUNT) and a damage adjustment, then show the backorder and est. date available on an item.
3. **Barcodes:** print labels, scan with the USB scanner in the POS, then with the phone camera on the receive screen.
4. **Sales orders:** create one, then fulfill and close it, and cancel another.
5. **Returns:** scan a receipt, restock one item and record a quality failure on another, run an exchange, and show the P&L returns and COGS lines change.
6. **Production:** start an order (components drop), complete it with scrap and rework, and show the metrics and the date-range report.
7. **Purchasing:**
   - Edit a supplier.
   - Run auto-replenish, open the printable PO and mark it sent; check the expected date.
   - Receive part of it (the backorder remains), then close it.
   - Change the ordering cost and watch EOQ change. Change a lead time and watch ROP change.
   - Show the periodic review and the scorecard (keep, watch, replace, and amount owed).
8. **MRP:** add a confirmed sales order and watch the weekly grid and order-by dates update.
9. **Finance:** P&L, valuation and turnover update after the steps above.
10. **Reports:** sales by day and week, top sellers, low stock with order-by dates, inventory by location, supplier performance.
11. **Customer portal:** log in as Ava, check availability, place a pickup order, and see it appear live for the cashier.
12. **Multiple users:** two staff browsers side by side, showing presence and the live activity feed.
13. **Wow features:** forecast to bake plan to one-click release (production orders plus transfers), with accuracy (WAPE); then day close, the day-old markdown and the waste dashboard.

### Critical Files for Implementation
- /Users/masonbriggs/ERP Project (GSCM401)/supabase/migrations/ (core schema, `_post_inventory`/`_post_journal`, RPCs, views, RLS; to be created)
- /Users/masonbriggs/ERP Project (GSCM401)/src/types/domain.ts and /Users/masonbriggs/ERP Project (GSCM401)/supabase/CONTRACT.md (the shared contract; to be created)
- /Users/masonbriggs/ERP Project (GSCM401)/scripts/seed/ (simulator and runner; to be created)
- /Users/masonbriggs/ERP Project (GSCM401)/design-system/components/index.d.ts and /Users/masonbriggs/ERP Project (GSCM401)/design-system/DESIGN_SYSTEM.md (component props and UI rules to port)
- /Users/masonbriggs/ERP Project (GSCM401)/scripts/check-design.sh (lint scope that decides where the seed code and chart colors can live)

## 9. Independent businesses (2026-11-19 amendment)

This amendment supersedes installation-wide account, business and public-channel assumptions above. The implemented tenancy interfaces and security boundaries are defined in `supabase/CONTRACT.md` Â§11.

- One global Auth identity may have separate roles in multiple businesses. Public `/create-business` creates an isolated business, owner membership and first shop atomically without a setup code or email verification. Registration is gated in trusted platform settings and stays disabled in the demo.
- Operational rows carry immutable `business_id`; restrictive RLS, composite foreign keys, scoped natural keys and non-bypass transactional functions enforce membership and selected-business isolation. A request header selects context but grants no access. People operations verify both caller and selected-business membership server-side; credentials remain global.
- `/b/<slug>/shop` identifies each public shop; legacy `/shop` selects the original business. Business changes reload the document, and real/demo/business storage namespaces keep carts and locations separate.
- Realtime uses private membership-authorized business events/presence and identity-private access invalidations. Hosted projects require private-only channels. Public operational broadcasts and cross-business presence are denied.
- Existing records were migrated without changing their contents or Auth credentials. Demo resets delete only the selected disposable business; legacy global cleanup/bootstrap tools refuse the tenant schema. Retain private backups and run rollback SQL isolation tests before future tenancy changes.


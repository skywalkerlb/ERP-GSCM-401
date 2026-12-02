import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

// Focused MRP interaction tests. Every backend response is local and mocked;
// database calculations and authorization belong to the rollback SQL suites.
const root = fileURLToPath(new URL('../../', import.meta.url));
const port = process.env.ERP_BROWSER_PORT || '4176';
const base = '/ERP-GSCM-401/';
const origin = `http://127.0.0.1:${port}`;
const app = origin + base.slice(0, -1);
const api = 'http://127.0.0.1:54321';
const screenshotDirectory = process.env.ERP_BROWSER_SCREENSHOT_DIR || join(tmpdir(), 'glazed-mrp-browser');
const business = { business_id: '00000000-0000-4000-8000-000000000001', name: 'Glazed Team 8', slug: 'glazed' };
const user = { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated', email: 'mrp@example.invalid', app_metadata: {}, user_metadata: {} };
const location = { id: 2, name: 'Orem', code: 'ORM', kind: 'shop', is_active: true, tax_rate: 0.0725, closed_weekdays: [] };
const kitchen = { ...location, id: 3, name: 'Central kitchen', code: 'KIT', kind: 'kitchen' };
const parent = { id: 1, sku: 'DONUT', name: 'Donut', item_type: 'finished', is_active: true, is_sellable: true, is_manufactured: true, is_purchasable: false, list_price: 2, uom: 'each', pack_size: 1 };
const component = { ...parent, id: 6, sku: 'FLOUR', name: 'Bread flour', item_type: 'raw', is_sellable: false, is_manufactured: false, is_purchasable: true, preferred_supplier_id: 1, lead_time_days: 3, uom: 'lb', pack_size: 4 };
const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', port, '--strictPort'], {
  cwd: root, stdio: 'ignore', env: {
    ...process.env, VITE_APP_BASE_PATH: base, VITE_SUPABASE_URL: api, VITE_SUPABASE_ANON_KEY: 'mrp-browser-test',
    VITE_DEMO_SUPABASE_URL: '', VITE_DEMO_SUPABASE_ANON_KEY: '', VITE_DEMO_PASSWORD: '',
  },
});
let browser;
try {
  await mkdir(screenshotDirectory, { recursive: true });
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (server.exitCode !== null) throw new Error(`MRP test server exited; port ${port} must be free.`);
    try { ready = (await fetch(app + '/')).ok; } catch { /* Wait for local Vite. */ }
    if (ready) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.ok(ready, 'Local MRP test server must start');
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox'], executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined) });
  for (const theme of ['light', 'dark']) await verifySalesOrderLifecycle(browser, theme);
  for (const theme of ['light', 'dark']) {
    for (const scenario of ['no-demand', 'covered', 'no-components', 'shortage-shop', 'shortage-central', 'no-kitchen', 'no-shop', 'settings-error']) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
      try {
        await context.addInitScript(({ user, business, theme }) => {
          localStorage.setItem('glazed-auth-v1', JSON.stringify({ access_token: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMTExMTExMS0xMTExLTQxMTEtODExMS0xMTExMTExMTExMTEifQ.test', refresh_token: 'test', expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user }));
          sessionStorage.setItem('glazed-business-v1', JSON.stringify(business));
          localStorage.setItem('glazed.theme', theme);
        }, { user, business, theme });
        const page = await context.newPage();
        page.setDefaultTimeout(15000);
        const errors = [], writes = [];
        let settingsError = scenario === 'settings-error';
        let settingsReads = 0;
        const central = scenario === 'shortage-central' || scenario === 'no-kitchen';
        const noDemand = scenario === 'no-demand' || scenario === 'settings-error';
        const hasRows = !noDemand && scenario !== 'no-components';
        page.on('pageerror', (error) => errors.push(error.message));
        await page.route(api + '/**', async (route) => {
          const request = route.request();
          const url = new URL(request.url());
          const name = url.pathname.split('/').pop();
          if (request.method() === 'OPTIONS') return route.fulfill({ status: 200, headers });
          let result = [];
          if (name === 'user') result = user;
          else if (name === 'list_business_memberships') result = [{ ...business, role: 'owner', home_location_id: 2 }];
          else if (name === 'profiles') result = { ...business, user_id: user.id, role: 'owner', full_name: 'MRP tester', home_location_id: 2 };
          else if (name === 'locations') result = scenario === 'no-shop' ? [] : central && scenario !== 'no-kitchen' ? [location, kitchen] : [location];
          else if (name === 'app_settings') {
            settingsReads++;
            if (settingsError) return route.fulfill({ status: 400, headers, json: { code: 'TEST_SETTINGS', message: 'Receiving settings temporarily unavailable' } });
            const settings = { id: 1, business_name: business.name, produce_at_shops: !central, default_tax_rate: 0.0725 };
            result = request.headers().accept?.includes('vnd.pgrst.object') ? settings : [settings];
          } else if (name === 'items') result = [parent, component];
          else if (name === 'bom_lines') result = [{ id: 1, parent_item_id: 1, component_item_id: 6, qty_per: 2 }];
          else if (name === 'item_costs') result = [{ item_id: 6, avg_cost: 1 }];
          else if (name === 'item_suppliers') result = [{ item_id: 6, supplier_id: 1, unit_cost: 1, pack_size: 4, is_preferred: true }];
          else if (name === 'suppliers') result = [{ id: 1, name: 'Flour supplier', code: 'FLR', is_active: true }];
          else if (name === 'sales_orders') result = noDemand ? [] : [{ id: 1, so_number: 'ORD-00001', location_id: 2, status: 'placed', requested_for: new Date().toISOString() }];
          else if (name === 'so_lines') result = noDemand ? [] : [{ id: 1, so_id: 1, item_id: 1, qty: 6, qty_fulfilled: 0 }];
          else if (name === 'mrp_weekly') {
            const { p_start: start } = request.postDataJSON();
            const date = (days) => new Date(Date.parse(start + 'T12:00:00Z') + days * 86400000).toISOString().slice(0, 10);
            result = hasRows ? Array.from({ length: 4 }, (_, index) => ({
              item_id: 6, sku: 'FLOUR', item_name: 'Bread flour', uom: 'lb', supplier_id: 1, supplier_name: 'Flour supplier', lead_time_days: 3, pack_size: 4,
              week_no: index + 1, week_start: date(index * 7), week_end: date(index * 7 + 6), gross_req: index ? 0 : 12,
              beginning_on_hand: scenario === 'covered' ? 20 : index ? 1 : 5, scheduled_receipts: 0,
              net_req: index || scenario === 'covered' ? 0 : 7, planned_order_qty: index || scenario === 'covered' ? 0 : 8,
              projected_on_hand: scenario === 'covered' ? 8 : 1, requirement_date: index ? null : date(2), order_by_date: index ? null : date(-1), is_expedite: !index,
            })) : [];
          } else if (name === 'auto_replenish' || name === 'auto_replenish_at_location') {
            writes.push({ name, body: request.postDataJSON(), business: request.headers()['x-business-id'] });
            result = [{ po_id: 81, po_number: 'PO-00081', supplier: 'Flour supplier', total: 8, lines: [] }];
          }
          return route.fulfill({ status: 200, headers, json: result });
        });
        await page.goto(app + '/mrp');
        await page.getByRole('heading', { name: 'Material planning', exact: true }).waitFor();
        const create = page.getByRole('button', { name: 'Create POs for planned orders', exact: true });
        const planned = page.getByRole('table', { name: 'Planned orders', exact: true });
        assert.equal(await page.locator('html').getAttribute('data-theme'), theme);
        async function captureState(state) {
          await page.screenshot({ path: join(screenshotDirectory, `mrp-${state}-${theme}.png`), fullPage: true, animations: 'disabled' });
          await page.setViewportSize({ width: 390, height: 844 });
          await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          assert.equal(await page.locator('body').evaluate((body) => body.scrollWidth > window.innerWidth), false, `${state}/${theme}: no horizontal overflow at 390px`);
          for (const action of [create, page.getByRole('button', { name: 'New Sales Order', exact: true })]) {
            assert.ok(await action.isVisible(), `${state}: header action remains visible on mobile`);
            const box = await action.boundingBox();
            assert.ok(box && box.x >= 0 && box.x + box.width <= 390, `${state}: header action fits mobile width`);
          }
          if (state === 'no-demand') {
            // An intrinsic-width empty table can clip its contents without causing
            // document overflow, so check the actual message and action bounds.
            for (const content of [
              page.getByRole('heading', { name: 'No Confirmed Demand Yet', exact: true }),
              page.getByRole('button', { name: 'Review Sales Orders', exact: true }),
            ]) {
              const box = await content.boundingBox();
              assert.ok(box && box.x >= 0 && box.x + box.width <= 390, `${state}/${theme}: empty-state message/action must fit mobile width without scrolling`);
            }
          }
          await page.screenshot({ path: join(screenshotDirectory, `mrp-${state}-mobile-${theme}.png`), fullPage: true, animations: 'disabled' });
          await page.setViewportSize({ width: 1440, height: 1000 });
        }
        if (scenario === 'settings-error') {
          await page.getByText('Receiving settings temporarily unavailable', { exact: true }).waitFor();
          assert.ok(await create.isDisabled());
          assert.equal(await page.getByText('No Confirmed Demand Yet', { exact: true }).count(), 0);
          assert.match(await page.locator('#mrp-create-po-help').innerText(), /receiving settings load successfully/i);
          const beforeRetry = settingsReads;
          settingsError = false;
          await page.getByRole('button', { name: 'Try again', exact: true }).click();
          await page.getByText('No Confirmed Demand Yet', { exact: true }).waitFor();
          assert.ok(settingsReads > beforeRetry, 'Retry must reload failed receiving settings');
        } else if (scenario === 'no-demand') {
          await page.getByText('No Confirmed Demand Yet', { exact: true }).waitFor();
          assert.ok(await create.isDisabled());
          assert.match(await page.locator('#mrp-create-po-help').innerText(), /Add a confirmed sales order first/);
          await captureState('no-demand');
          await page.getByRole('button', { name: 'New Sales Order', exact: true }).click();
          await page.waitForURL(app + '/orders/new');
          await page.goto(app + '/mrp');
          await page.getByRole('link', { name: 'Manual Purchase Order', exact: true }).click();
          await page.waitForURL(app + '/purchasing/new');
        } else if (scenario === 'covered') {
          await page.getByText('No Material Shortages', { exact: true }).waitFor();
          assert.ok(await create.isDisabled());
          await page.getByRole('table', { name: 'Weekly plan for Bread flour' }).waitFor();
        } else if (scenario === 'no-components') {
          await page.getByText('No Purchasable Component Demand', { exact: true }).waitFor();
          assert.ok(await create.isDisabled());
          await page.getByRole('button', { name: 'Review Items and Recipes', exact: true }).click();
          await page.waitForURL(app + '/items');
        } else if (scenario === 'no-shop' || scenario === 'no-kitchen') {
          await planned.getByRole('row').nth(1).waitFor();
          await page.locator('#mrp-create-po-help').filter({ hasText: scenario === 'no-shop' ? /active receiving shop/i : /active kitchen/i }).waitFor();
          assert.ok(await create.isDisabled());
          assert.match(await page.locator('#mrp-create-po-help').innerText(), scenario === 'no-shop' ? /active receiving shop/i : /active kitchen/i);
          assert.ok(await planned.getByRole('button', { name: 'Create PO', exact: true }).isDisabled());
        } else {
          await planned.getByRole('button', { name: 'Create PO', exact: true }).waitFor();
          await page.waitForFunction(() => !document.querySelector('button[aria-describedby="mrp-create-po-help"]').disabled);
          if (scenario === 'shortage-shop') await captureState('shortage');
          await page.getByLabel('Include the forecast', { exact: true }).check();
          assert.ok(await create.isDisabled());
          await page.locator('#mrp-create-po-help').filter({ hasText: /Turn off Include the forecast/ }).waitFor();
          assert.ok(await planned.getByRole('button', { name: 'Create PO', exact: true }).isDisabled());
          await page.getByLabel('Include the forecast', { exact: true }).uncheck();
          await page.waitForFunction(() => !document.querySelector('button[aria-describedby="mrp-create-po-help"]').disabled);
          await page.getByLabel('Create orders due within', { exact: true }).selectOption('14');
          await create.click();
          await page.getByRole('link', { name: 'PO-00081', exact: true }).waitFor();
          assert.deepEqual(writes, [{ name: central ? 'auto_replenish' : 'auto_replenish_at_location', body: {
            p_use_rop: false, p_use_mrp: true, p_horizon_days: 14, ...(central ? {} : { p_location_id: 2 }),
          }, business: business.business_id }]);
        }
        assert.deepEqual(errors, [], `${scenario}/${theme}: no page errors`);
        if (!scenario.startsWith('shortage-')) assert.deepEqual(writes, [], `${scenario}: blocked states must not submit purchases`);
        console.log(`PASS: MRP ${scenario}, ${theme}, Pages prefix`);
      } finally { await context.close(); }
    }
  }
} finally {
  await browser?.close();
  server.kill();
}

async function verifySalesOrderLifecycle(browser, theme) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  try {
    // Realtime and cache expiry must not accidentally repair a missing local
    // invalidation. Keep the same document alive through all route transitions.
    await context.routeWebSocket('**/*', (socket) => socket.close());
    await context.addInitScript(({ user, business, theme }) => {
      localStorage.setItem('glazed-auth-v1', JSON.stringify({ access_token: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMTExMTExMS0xMTExLTQxMTEtODExMS0xMTExMTExMTExMTEifQ.test', refresh_token: 'test', expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user }));
      sessionStorage.setItem('glazed-business-v1', JSON.stringify(business));
      localStorage.setItem('glazed.theme', theme);
    }, { user, business, theme });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const errors = [], mutations = [], orders = [];
    let mrpReads = 0;
    let finishedStock = 30;
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route(api + '/**', async (route) => {
      const request = route.request(), url = new URL(request.url());
      const name = url.pathname.split('/').pop();
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 200, headers });
      let result = [];
      const open = orders.filter((order) => order.status === 'placed');
      if (name === 'user') result = user;
      else if (name === 'list_business_memberships') result = [{ ...business, role: 'owner', home_location_id: 2 }];
      else if (name === 'profiles') result = { ...business, user_id: user.id, role: 'owner', full_name: 'MRP lifecycle tester', home_location_id: 2 };
      else if (name === 'locations') result = [location];
      else if (name === 'app_settings') {
        const settings = { id: 1, business_name: business.name, produce_at_shops: true, default_tax_rate: 0.0725, day_old_markdown_pct: 0.5 };
        result = request.headers().accept?.includes('vnd.pgrst.object') ? settings : [settings];
      } else if (name === 'items') result = url.searchParams.get('is_sellable') === 'eq.true' ? [parent] : [parent, component];
      else if (name === 'customers') result = [{ id: 1, name: 'Lifecycle customer', kind: 'retail', email: null, phone: null, is_active: true }];
      else if (name === 'item_costs') result = [{ item_id: 6, avg_cost: 1 }];
      else if (name === 'item_suppliers') result = [{ item_id: 6, supplier_id: 1, unit_cost: 1, pack_size: 4, is_preferred: true }];
      else if (name === 'bom_lines') result = [{ id: 1, parent_item_id: 1, component_item_id: 6, qty_per: 2 }];
      else if (name === 'get_checkout_stock') result = [{
        item_id: 1, stock_item_id: 1, condition: 'fresh', qty_per: 1, on_hand: finishedStock,
        unreserved: finishedStock - open.reduce((sum, order) => sum + order.so_lines[0].qty, 0),
      }];
      else if (name === 'v_item_availability') result = [{ item_id: 1, location_id: 2, on_hand: finishedStock, on_hand_fresh: finishedStock, on_hand_day_old: 0, available: finishedStock - open.reduce((sum, order) => sum + order.so_lines[0].qty, 0), backordered: 0 }];
      else if (name === 'sales_orders') {
        const id = url.searchParams.get('id');
        result = id ? orders.find((order) => order.id === Number(id.replace('eq.', ''))) ?? null
          : url.searchParams.get('status') === 'eq.placed' ? open : orders;
      } else if (name === 'so_lines') {
        const ids = url.searchParams.get('so_id') || '';
        result = orders.filter((order) => ids.includes(String(order.id))).flatMap((order) => order.so_lines);
      } else if (name === 'mrp_weekly') {
        mrpReads++;
        const { p_start: start } = request.postDataJSON();
        const date = (days) => new Date(Date.parse(start + 'T12:00:00Z') + days * 86400000).toISOString().slice(0, 10);
        const gross = open.reduce((sum, order) => sum + order.so_lines.reduce((qty, line) => qty + (line.qty - line.qty_fulfilled) * 2, 0), 0);
        result = gross ? Array.from({ length: 4 }, (_, index) => ({ item_id: 6, sku: 'FLOUR', item_name: 'Bread flour', uom: 'lb', supplier_id: 1, supplier_name: 'Flour supplier', lead_time_days: 3, pack_size: 4,
          week_no: index + 1, week_start: date(index * 7), week_end: date(index * 7 + 6), beginning_on_hand: index ? 1 : 5,
          gross_req: index ? 0 : gross, scheduled_receipts: 0, net_req: index ? 0 : Math.max(0, gross - 5), planned_order_qty: index ? 0 : Math.ceil(Math.max(0, gross - 5) / 4) * 4,
          projected_on_hand: 1, requirement_date: index ? null : date(0), order_by_date: index ? null : date(-3), is_expedite: !index,
        })) : [];
      } else if (name === 'create_sales_order') {
        const args = request.postDataJSON();
        mutations.push({ name, args });
        assert.equal(request.headers()['x-business-id'], business.business_id);
        assert.deepEqual(args.p_lines, [{ item_id: 1, qty: 6 }]);
        const id = orders.length + 1;
        orders.push({ id, so_number: `ORD-0000${id}`, status: 'placed', location_id: 2, customer_id: 1, channel: args.p_channel, requested_for: args.p_requested_for, created_at: new Date().toISOString(), fulfilled_at: null, closed_at: null,
          customers: { name: 'Lifecycle customer', kind: 'retail' }, locations: location,
          so_lines: [{ id, so_id: id, item_id: 1, qty: 6, qty_fulfilled: 0, unit_price: 2, items: parent }],
        });
        result = id;
      } else if (name === 'fulfill_sales_order' || name === 'cancel_sales_order') {
        const args = request.postDataJSON();
        mutations.push({ name, args });
        const order = orders.find((order) => order.id === args.p_so_id);
        assert.ok(order && order.status === 'placed');
        order.status = name === 'fulfill_sales_order' ? 'fulfilled' : 'cancelled';
        if (name === 'fulfill_sales_order') {
          assert.deepEqual(args.p_payment, { method: 'card' });
          order.so_lines[0].qty_fulfilled = 6;
          order.fulfilled_at = new Date().toISOString();
          order.sale_id = 10;
          finishedStock -= 6;
          // The server committed, but the response was lost. The client must re-read status
          // before accepting another payment and refresh demand even without Realtime.
          if (theme === 'dark') return route.abort('connectionreset');
          result = { sale_id: 10, receipt_no: 'RCPT-00010', total: 12.87 };
        } else result = null;
      }
      return route.fulfill({ status: 200, headers, json: result });
    });

    await page.goto(app + '/orders');
    await page.getByRole('heading', { name: 'Orders', exact: true }).waitFor();
    await page.evaluate(async (base) => {
      const { queryClient } = await import(base + '/src/lib/queryClient.ts');
      queryClient.setQueryDefaults(['mrp'], { staleTime: Infinity, refetchInterval: false, refetchOnWindowFocus: false });
      window.__mrpLifecycleDocument = 'same-document';
    }, app);
    const goToMrp = async () => {
      await page.getByRole('link', { name: 'Material planning', exact: true }).click();
      await page.getByRole('heading', { name: 'Material planning', exact: true }).waitFor();
      assert.equal(await page.evaluate(() => window.__mrpLifecycleDocument), 'same-document', 'MRP lifecycle must preserve the client-side cache');
    };
    await goToMrp();
    await page.getByRole('heading', { name: 'No Confirmed Demand Yet', exact: true }).waitFor();
    const initialReads = mrpReads;

    async function placeOrder(id) {
      await page.getByRole('button', { name: 'New Sales Order', exact: true }).click();
      await page.getByLabel('Customer', { exact: true }).selectOption('1');
      await page.getByLabel('Add an item', { exact: true }).selectOption('1');
      await page.getByRole('button', { name: 'Add item', exact: true }).click();
      await page.getByRole('spinbutton', { name: 'Quantity of Donut', exact: true }).fill('6');
      await page.getByRole('button', { name: 'Place order', exact: true }).click();
      await page.waitForURL(app + `/orders/${id}`);
      await page.getByRole('heading', { name: `ORD-0000${id}`, exact: true }).waitFor();
      await goToMrp();
      await page.getByRole('table', { name: 'Weekly plan for Bread flour', exact: true }).waitFor();
      assert.ok(mrpReads > initialReads, 'Creating an order must invalidate the cached empty MRP query');
      const grid = page.getByRole('table', { name: 'Weekly plan for Bread flour', exact: true });
      const gross = grid.getByRole('row').filter({ hasText: 'Gross requirements' });
      assert.match(await gross.innerText(), /12/, 'Six donuts at two pounds per donut must show twelve pounds gross');
      assert.ok(await page.getByRole('button', { name: 'Create POs for planned orders', exact: true }).isEnabled());
      await page.getByRole('button', { name: 'What drives this', exact: true }).click();
      const drivers = page.getByRole('dialog');
      await drivers.getByRole('link', { name: `ORD-0000${id}`, exact: true }).waitFor();
      assert.match(await drivers.innerText(), /12/, 'Demand drivers must refresh together with the weekly report');
      if (id === 2) assert.equal(await drivers.getByRole('link', { name: 'ORD-00001', exact: true }).count(), 0, 'Fulfilled order must not remain in cached demand drivers');
      await drivers.getByRole('button', { name: 'Close', exact: true }).last().click();
    }
    async function openOrder(id) {
      await page.getByRole('link', { name: 'Orders', exact: true }).click();
      await page.getByRole('link', { name: `ORD-0000${id}`, exact: true }).click();
      await page.getByRole('heading', { name: `ORD-0000${id}`, exact: true }).waitFor();
    }
    await placeOrder(1);
    await openOrder(1);
    await page.getByRole('button', { name: 'Fulfill order', exact: true }).click();
    const payment = page.getByRole('dialog');
    await payment.getByRole('tab', { name: 'Card', exact: true }).click();
    await payment.getByRole('button', { name: 'Fulfill order', exact: true }).click();
    await page.getByRole('button', { name: 'Close order', exact: true }).waitFor();
    const beforeFulfilledReturn = mrpReads;
    await goToMrp();
    await page.getByRole('heading', { name: 'No Confirmed Demand Yet', exact: true }).waitFor();
    assert.ok(mrpReads > beforeFulfilledReturn, 'Fulfillment must invalidate the cached MRP shortage');
    assert.equal(finishedStock, 24, 'Fulfillment consumes the six stocked donuts');
    assert.equal(await page.getByRole('table', { name: 'Weekly plan for Bread flour', exact: true }).count(), 0);
    await placeOrder(2);
    await openOrder(2);
    await page.getByRole('button', { name: 'Cancel order', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel order', exact: true }).click();
    await page.getByText('Cancelled', { exact: true }).first().waitFor();
    const beforeCancelledReturn = mrpReads;
    await goToMrp();
    await page.getByRole('heading', { name: 'No Confirmed Demand Yet', exact: true }).waitFor();
    assert.ok(mrpReads > beforeCancelledReturn, 'Cancellation must invalidate the cached MRP shortage');
    assert.equal(finishedStock, 24, 'Cancelling does not consume additional finished stock');
    assert.deepEqual(mutations.map(({ name }) => name), ['create_sales_order', 'fulfill_sales_order', 'create_sales_order', 'cancel_sales_order']);
    assert.deepEqual(errors, []);
    console.log(`PASS: MRP cached sales-order create/fulfill/cancel lifecycle without Realtime or expiry, ${theme}`);
  } finally { await context.close(); }
}

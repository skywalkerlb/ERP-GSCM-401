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
          assert.match(await page.locator('#mrp-create-po-help').innerText(), /Turn off Include the forecast/);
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

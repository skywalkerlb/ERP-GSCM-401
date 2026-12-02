import assert from 'node:assert/strict';
import JsBarcode from 'jsbarcode';
import { createCameraGuideDecoder } from '../../src/lib/cameraBarcode.ts';

const items = [
  { id: 116, sku: 'T8-R-MILK', name: 'Milk', barcode: 'GZ100024', item_type: 'raw', uom: 'gal' },
  { id: 126, sku: 'T8-R-SPRINKLES', name: 'Sprinkles', barcode: 'GZ100022', item_type: 'raw', uom: 'lb' },
  { id: 141, sku: 'T8-B-STRAW', name: 'Strawberry Milk 12 fl oz', barcode: 'GZ100023', item_type: 'resale', uom: 'each' },
  { id: 142, sku: 'T8-B-PLAIN', name: 'Normal Milk 12 fl oz', barcode: null, item_type: 'resale', uom: 'each' },
].map(item => ({ ...item, is_active: true, is_sellable: item.item_type === 'resale', list_price: 2.49 }));
const shop = { id: 1, name: 'Provo', code: 'PRV', kind: 'shop', is_active: true, tax_rate: 0.0725 };
const receipt = 'RCPT-00071';
const sessionToken = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMTExMTExMS0xMTExLTQxMTEtODExMS0xMTExMTExMTExMTEifQ.test';

function bars(code) {
  const fixture = {};
  JsBarcode(fixture, code, { format: 'CODE128' });
  return fixture.encodings[0].data;
}

export async function verifyCameraWorkflow(browser, appOrigin, user) {
  for (const theme of ['light', 'dark']) {
    const portrait = theme === 'dark';
    const context = await browser.newContext({ viewport: portrait ? { width: 390, height: 844 } : { width: 1440, height: 1000 } });
    const errors = [];
    let page;
    try {
      await context.addInitScript(({ user, sessionToken, theme, portrait }) => {
        localStorage.setItem('glazed.theme', theme);
        localStorage.setItem('glazed-auth-v1', JSON.stringify({
          access_token: sessionToken, refresh_token: 'test', expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user,
        }));
        const frames = { labels: [], reads: 0, tracks: [] };
        window.cameraFixture = frames;
        const drawImage = CanvasRenderingContext2D.prototype.drawImage;
        CanvasRenderingContext2D.prototype.drawImage = function (source, ...args) {
          if (source instanceof HTMLVideoElement) {
            frames.reads++;
            frames.lastCapture = this.canvas;
          }
          return drawImage.call(this, source, ...args);
        };
        navigator.mediaDevices.getUserMedia = async () => {
          const canvas = document.createElement('canvas');
          canvas.width = portrait ? 1080 : 1440;
          canvas.height = portrait ? 1440 : 1080;
          const paint = canvas.getContext('2d');
          const stream = canvas.captureStream(24);
          const track = stream.getVideoTracks()[0];
          frames.canvas = canvas;
          frames.tracks.push(track);
          const interval = setInterval(() => {
            if (track.readyState === 'ended') return clearInterval(interval);
            paint.fillStyle = '#fff';
            paint.fillRect(0, 0, canvas.width, canvas.height);
            paint.fillStyle = '#111';
            for (const { pattern, horizontal, vertical, size } of frames.labels) {
              const x = Math.round(canvas.width * horizontal - pattern.length * size / 2);
              const y = Math.round(canvas.height / 2 + vertical);
              for (let i = 0; i < pattern.length; i++) {
                if (pattern[i] === '1') paint.fillRect(x + i * size, y - 40, size, 80);
              }
            }
          }, 40);
          return stream;
        };
      }, { user, sessionToken, theme, portrait });
      page = await context.newPage();
      page.setDefaultTimeout(15000);
      page.on('pageerror', error => errors.push(error.message));
      const tenant = { business_id: '00000000-0000-4000-8000-000000000001', name: 'Glazed Team 8', slug: 'glazed', role: 'manager' };
      await page.route('http://127.0.0.1:54321/**', async route => {
        const request = route.request();
        const url = new URL(request.url());
        const endpoint = url.pathname.split('/').at(-1);
        const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
        if (request.method() === 'OPTIONS') return route.fulfill({ status: 200, headers });
        let result = [];
        if (endpoint === 'list_business_memberships') result = [tenant];
        if (endpoint === 'profiles') result = { ...tenant, user_id: user.id, full_name: 'Camera tester', home_location_id: shop.id };
        if (endpoint === 'user') result = user;
        if (endpoint === 'locations') result = [shop];
        if (endpoint === 'app_settings') result = { business_name: tenant.name, default_tax_rate: shop.tax_rate };
        if (endpoint === 'items') {
          result = items.filter(item => ['sku', 'barcode', 'is_sellable', 'is_active'].every(key =>
            !url.searchParams.has(key) || url.searchParams.get(key) === `eq.${item[key]}`));
        }
        if (endpoint === 'get_checkout_stock') result = items.filter(item => item.is_sellable).map(item => ({
          item_id: item.id, stock_item_id: item.id, condition: 'fresh', qty_per: 1, on_hand: 10, unreserved: 10,
        }));
        if (endpoint === 'v_inventory_valuation_difference') result = { valuation_vs_gl: 0 };
        if (endpoint === 'purchase_orders') result = [{ id: 1, po_number: 'PO-00001', status: 'sent', ship_to_location_id: shop.id }];
        if (endpoint === 'po_lines') result = items.map(item => ({
          id: item.id, item_id: item.id, po_id: 1, qty_ordered: 10, qty_received: 0, qty_cancelled: 0, unit_cost: 1,
        }));
        if (endpoint === 'sales' && url.searchParams.get('receipt_no') === `eq.${receipt}`) result = {
          id: 71, receipt_no: receipt, sold_at: '2026-12-02T15:00:00Z', location_id: shop.id, locations: shop,
          subtotal: 2.49, discount_total: 0, total: 2.49, tax_total: 0, payment_method: 'cash',
          sale_lines: [{ id: 1, qty: 1, qty_returned: 0, unit_price: 2.49, line_net: 2.49, items: items[3] }],
        };
        return route.fulfill({ headers, json: result });
      });

      const setFrame = async (...labels) => page.evaluate(next => { window.cameraFixture.labels = next; }, labels.map((label) => {
        const pattern = bars(label.code);
        return { pattern, horizontal: label.horizontal ?? 0.5, vertical: label.vertical ?? 0,
          size: label.size ?? Math.round((portrait ? 560 : 750) / pattern.length) };
      }));
      async function waitForReads(count) {
        const before = await page.evaluate(() => window.cameraFixture.reads);
        await page.waitForFunction((after) => window.cameraFixture.reads >= after, before + count);
      }
      async function stopped() {
        await page.waitForFunction(() => window.cameraFixture.tracks.length > 0 && window.cameraFixture.tracks.every(track => track.readyState === 'ended'));
      }
      const scanDialog = page.getByRole('dialog', { name: /Scan a barcode|Scan an item|Scan the receipt barcode/ });
      const guide = scanDialog.locator('.gz-camera__frame');
      const neighbor = (code) => {
        const frameWidth = portrait ? 1080 : 1440;
        const length = bars(code).length;
        const size = Math.floor(frameWidth * 0.19 / length);
        return { code, horizontal: (20 + length * size / 2) / frameWidth, size };
      };

      await page.goto(`${appOrigin}/inventory`);
      await page.getByRole('button', { name: 'Scan or search', exact: true }).click();
      await page.getByRole('dialog', { name: 'Scan or search' }).getByRole('button', { name: 'Scan with camera' }).click();
      await guide.waitFor();
      await setFrame(neighbor(items[0].sku));
      await waitForReads(3);
      assert.equal(await scanDialog.isVisible(), true);
      await scanDialog.screenshot({ path: `/private/tmp/glazed-camera-${theme}.png`, animations: 'disabled' });
      assert.equal(await page.locator('html').getAttribute('data-theme'), theme);
      await setFrame({ code: items[2].sku, vertical: -55 }, { code: items[3].sku, vertical: 55 });
      await waitForReads(3);
      assert.equal(await scanDialog.isVisible(), true);
      await setFrame(neighbor(items[0].sku), { code: items[3].sku });
      await page.waitForURL(`${appOrigin}/inventory/142`).catch(async error => {
        const capture = await page.evaluate(() => {
          const canvas = window.cameraFixture.lastCapture;
          const { width, height } = canvas;
          const data = Array.from(canvas.getContext('2d').getImageData(0, 0, width, height).data);
          return { width, height, data };
        });
        await page.screenshot({ path: `/private/tmp/glazed-camera-failed-${theme}.png` });
        throw new Error(`Expected inventory/142, got ${page.url()}. Crop ${capture.width}×${capture.height} decoded as ${createCameraGuideDecoder()(capture)}. Browser errors: ${errors.join(', ')}`, { cause: error });
      });
      await page.getByRole('heading', { name: items[3].name, exact: true }).waitFor();
      await stopped();

      await page.goto(`${appOrigin}/pos`);
      await page.getByRole('button', { name: 'Scan with camera' }).click();
      await guide.waitFor();
      await setFrame(neighbor(items[1].sku), { code: items[2].sku });
      const cart = page.getByRole('complementary', { name: 'Current sale' });
      await cart.getByText(items[2].name, { exact: true }).waitFor();
      assert.equal(await cart.getByText(items[1].name, { exact: true }).count(), 0);
      await stopped();

      await page.goto(`${appOrigin}/inventory/receive`);
      await page.getByLabel('Open purchase order').selectOption('1');
      await page.getByRole('button', { name: 'Use camera' }).click();
      await guide.waitFor();
      await setFrame({ code: items[3].sku });
      const normalQty = page.getByLabel(`Received quantity for ${items[3].name}`);
      const milkQty = page.getByLabel(`Received quantity for ${items[0].name}`);
      await page.waitForFunction(() => document.querySelector('[aria-label="Received quantity for Normal Milk 12 fl oz"]').value === '1');
      await waitForReads(22);
      assert.equal(await normalQty.inputValue(), '1');
      assert.equal(await milkQty.inputValue(), '');
      await setFrame();
      await waitForReads(6);
      await setFrame({ code: items[3].sku });
      await page.waitForFunction(() => document.querySelector('[aria-label="Received quantity for Normal Milk 12 fl oz"]').value === '2');
      await scanDialog.getByRole('button', { name: 'Close', exact: true }).last().click();
      await stopped();

      await page.goto(`${appOrigin}/returns`);
      await page.getByRole('heading', { name: 'Find the receipt', exact: true }).waitFor();
      await page.getByRole('button', { name: 'Scan with camera' }).click();
      await guide.waitFor();
      await setFrame({ code: items[0].sku, horizontal: 0.1, size: 1 }, { code: receipt });
      await page.waitForURL(url => url.searchParams.get('receipt') === receipt);
      await page.getByRole('row').filter({ hasText: items[3].name }).waitFor();
      await stopped();
      assert.deepEqual(errors, []);
    } catch (error) {
      const details = page ? ` at ${page.url()} (${errors.join(', ') || 'no page errors'})` : '';
      if (page) await page.screenshot({ path: `/private/tmp/glazed-camera-workflow-failed-${theme}.png` }).catch(() => {});
      throw new Error(`Camera workflow failed in ${theme} theme${details}`, { cause: error });
    } finally {
      await context.close();
    }
  }
  console.log('Camera targeting passed in both themes for item lookup, POS, receiving and returns.');
}

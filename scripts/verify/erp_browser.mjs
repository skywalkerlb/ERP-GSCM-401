import { addDays, businessDate, formatDate } from '../../src/lib/format.ts';
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { supplierScorecardWindow } from "../../src/features/suppliers/scorecard.ts";
import { verifyCameraWorkflow } from "./camera_browser.mjs";

// UI integration tests with a local mocked Supabase API. SQL suites separately
// verify real database authorization, netting and component consumption.
const root = fileURLToPath(new URL("../../", import.meta.url));
const testPort = process.env.ERP_BROWSER_PORT || "4174";
const origin = `http://127.0.0.1:${testPort}`;
const appBase = process.env.ERP_BROWSER_BASE_PATH || "/";
const appOrigin = `${origin}${appBase.replace(/\/$/, "")}`;
const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    testPort,
    "--strictPort",
  ],
  {
    cwd: root,
    stdio: "ignore",
    env: {
      ...process.env,
      VITE_APP_BASE_PATH: appBase,
      VITE_SUPABASE_URL: "http://127.0.0.1:54321",
      VITE_SUPABASE_ANON_KEY: "browser-test",
      VITE_DEMO_SUPABASE_URL: "https://demo-test.supabase.co",
      VITE_DEMO_SUPABASE_ANON_KEY: "demo-test",
      VITE_DEMO_PASSWORD: "demo-password",
    },
  },
);
let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (server.exitCode !== null)
      throw new Error("Test Vite server exited; the selected test port must be free.");
    try {
      ready = (await fetch(appOrigin + "/")).ok;
    } catch {}
    if (ready) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!ready) throw new Error("Test Vite server did not become ready.");
  browser = await chromium.launch({
    executablePath:
      process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
      (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
    headless: true,
    args: ["--no-sandbox"],
  });
  const user = {
    id: "11111111-1111-4111-8111-111111111111",
    aud: "authenticated",
    role: "authenticated",
    email: "test@example.invalid",
    app_metadata: {},
    user_metadata: {},
  };
  await verifyCameraWorkflow(browser, appOrigin, user);
  const base = {
    item_type: "finished",
    is_active: true,
    is_sellable: true,
    is_purchasable: false,
    is_manufactured: true,
    uom: "each",
    lead_time_days: 1,
    list_price: 2,
    pack_size: 1,
    preferred_supplier_id: null,
  };
  const parents = Array.from({ length: 5 }, (_, i) => ({
    ...base,
    id: i + 1,
    sku: `P${i + 1}`,
    name: `Parent ${i + 1}`,
  }));
  const component = {
    ...base,
    id: 6,
    sku: "FLOUR",
    name: "Bread flour",
    item_type: "raw",
    is_sellable: false,
    is_purchasable: true,
    is_manufactured: false,
    uom: "lb",
    lead_time_days: 3,
    pack_size: 4,
    preferred_supplier_id: 1,
  };
  const replenishArgs = { p_use_rop: true, p_use_mrp: true, p_horizon_days: 7 };
  const replenishSuggestion = {
    item_id: component.id, sku: component.sku, name: component.name, uom: component.uom,
    supplier_id: 1, supplier_name: "Supplier", qty: 4, unit_cost: 1, line_total: 4,
    firm_qty: 4, draft_qty: 0, shortage: 4, reason: "Production shortage", need_date: "2026-12-03", order_by_date: "2026-12-01",
  };
  const shops = [
    {
      id: 1,
      code: "PRV",
      name: "Provo",
      kind: "shop",
      is_active: true,
      address: "123 Main Street",
      tax_rate: 0.0725,
      open_time: "06:00",
      close_time: "20:00",
      closed_weekdays: [],
    },
    {
      id: 2,
      code: "ORM",
      name: "Orem",
      kind: "shop",
      is_active: true,
      address: "456 State Street",
      tax_rate: 0.0725,
      open_time: "06:00",
      close_time: "20:00",
      closed_weekdays: [],
    },
    {
      id: 3,
      code: "KIT",
      name: "Central kitchen",
      kind: "kitchen",
      is_active: true,
    },
  ];
  const catalog = shops
    .slice(0, 2)
    .map((shop) => ({
      location_id: shop.id,
      location_code: shop.code,
      location_name: shop.name,
      item_id: 1,
      sku: "P1",
      name: "Parent 1",
      category: "Donuts",
      list_price: 2,
      available_qty: shop.id === 1 ? 12 : 0,
      in_stock: shop.id === 1,
      est_available_date: "2026-11-18",
    }));
  const plans = Array.from({ length: 4 }, (_, i) => ({
    item_id: 6,
    sku: "FLOUR",
    item_name: "Bread flour",
    uom: "lb",
    supplier_id: 1,
    supplier_name: "Test supplier",
    lead_time_days: 3,
    pack_size: 4,
    week_no: i + 1,
    week_start: ["2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07"][i],
    week_end: ["2026-11-22", "2026-11-29", "2026-12-06", "2026-12-13"][i],
    beginning_on_hand: i ? 1 : 5,
    gross_req: i ? 0 : 12,
    scheduled_receipts: 0,
    net_req: i ? 0 : 7,
    planned_order_qty: i ? 0 : 8,
    projected_on_hand: 1,
    requirement_date: i ? null : "2026-11-18",
    order_by_date: i ? null : "2026-11-15",
    is_expedite: !i,
  }));
  for (const size of ["desktop", "mobile"]) {
    for (const theme of ["light", "dark"]) {
      const context = await browser.newContext({ viewport: size === "desktop" ? { width: 1440, height: 1000 } : { width: 390, height: 844 } });
      await context.addInitScript(theme => localStorage.setItem("glazed.theme", theme), theme);
      const page = await context.newPage();
      await page.goto(appOrigin + "/login");
      await page.getByRole("heading", { name: "Sign in to Glazed" }).waitFor();
      await page.getByRole("link", { name: "Create a business", exact: true }).waitFor();
      assert.equal(await page.getByLabel("Demo role").count(), 0);
      await page.screenshot({ animations: "disabled", path: `/private/tmp/glazed-login-${size}-${theme}.png`, fullPage: true });
      await page.getByRole("button", { name: "Try the demo", exact: true }).click();
      await page.getByLabel("Demo role").waitFor();
      await page.screenshot({ animations: "disabled", path: `/private/tmp/glazed-login-demo-${size}-${theme}.png`, fullPage: true });
      await page.getByRole("link", { name: "Create a business", exact: true }).click();
      await page.getByRole("heading", { name: "Create your business" }).waitFor();
      assert.equal(await page.getByLabel("Private setup code").count(), 0);
      await page.screenshot({ animations: "disabled", path: `/private/tmp/glazed-create-business-${size}-${theme}.png`, fullPage: true });
      assert.equal(await page.locator("body").evaluate(el => el.scrollWidth > window.innerWidth), false);
      const signupPayloads = [];
      let profileRequests = 0;
      let signupError = { error_code: "validation_failed", msg: "Unable to validate email address: invalid format" };
      let failProfile = true;
      const business = { business_id: "00000000-0000-4000-8000-000000000002", name: "Second Shop", slug: "second-shop" };
      const customerProfile = { ...business, user_id: user.id, full_name: "Browser tester", role: "customer", home_location_id: null, customer_id: 1 };
      await page.route("http://127.0.0.1:54321/**", async route => {
        const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
        const request = route.request();
        if (request.method() === "OPTIONS") return route.fulfill({ status: 200, headers });
        const endpoint = new URL(request.url()).pathname.split("/").pop();
        let result = [];
        if (endpoint === "signup") {
          const payload = request.postDataJSON();
          signupPayloads.push(payload);
          if (signupError) return route.fulfill({ status: 400, headers, json: signupError });
          result = {
            access_token: "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMTExMTExMS0xMTExLTQxMTEtODExMS0xMTExMTExMTExMTEifQ.test",
            refresh_token: "test", expires_in: 3600, token_type: "bearer", user: { ...user, email: payload.email },
          };
        } else if (endpoint === "resolve_business") result = [business];
        else if (endpoint === "list_business_memberships") result = [];
        else if (endpoint === "ensure_business_customer") {
          assert.equal(request.headers()["x-business-id"], business.business_id);
          result = customerProfile;
        } else if (endpoint === "profiles") {
          assert.equal(request.headers()["x-business-id"], business.business_id);
          profileRequests++;
          if (failProfile) return route.fulfill({ status: 403, headers, json: { code: "42501", message: "Profile temporarily unavailable" } });
          result = customerProfile;
        }
        return route.fulfill({ headers, json: result });
      });
      await page.goto(appOrigin + "/b/second-shop/shop/signup");
      await page.getByRole("heading", { name: "Create your account" }).waitFor();
      const createAccount = page.getByRole("button", { name: "Create account", exact: true });
      await page.getByLabel("Username or email").fill("jane<doe@example.com");
      await page.getByLabel("Password").fill("secret123");
      await createAccount.click();
      await page.getByText("Enter a valid email or use 3–30 letters, numbers or underscores.").waitFor();
      assert.equal(signupPayloads.length, 0);
      await page.getByLabel("Username or email").fill(" Jane.Doe+orders@Example.com ");
      await createAccount.click();
      await page.getByText("Enter a valid email address or choose a username.").waitFor();
      const [signupPayload] = signupPayloads;
      assert.equal(signupPayload.email, "jane.doe+orders@example.com");
      assert.equal(Object.hasOwn(signupPayload.data, "username"), false);
      assert.equal(Object.hasOwn(signupPayload.data, "role"), false);
      assert.equal(await page.locator("body").evaluate(el => el.scrollWidth > window.innerWidth), false);
      await page.screenshot({ animations: "disabled", path: `/private/tmp/glazed-signup-${size}-${theme}.png`, fullPage: true });
      signupError = null;
      const usernameSignup = size === "mobile";
      if (usernameSignup) await page.getByLabel("Username or email").fill(" Jane_Doe ");
      await createAccount.click();
      const retry = page.getByRole("button", { name: "Retry shop access" });
      await retry.waitFor();
      assert.equal(signupPayloads.at(-1).email, usernameSignup ? "jane_doe@users.glazed.invalid" : signupPayload.email);
      assert.equal(signupPayloads.at(-1).data.registration_intent, "business");
      assert.equal(profileRequests, 1);
      assert.equal(await page.locator("body").evaluate(el => el.scrollWidth > window.innerWidth), false);
      await page.screenshot({ animations: "disabled", path: `/private/tmp/glazed-signup-retry-${size}-${theme}.png`, fullPage: true });
      failProfile = false;
      await retry.click();
      await page.waitForURL(appOrigin + "/b/second-shop/shop");
      assert.equal(signupPayloads.length, 2);
      assert.equal(profileRequests, 2);
      await context.close();
    }
  }
  for (const role of ["manager", "customer"]) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
    });
    if (role === "manager")
      await context.addInitScript(
        ({ user }) =>
          localStorage.setItem(
            "glazed-auth-v1",
            JSON.stringify({
              access_token:
                "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMTExMTExMS0xMTExLTQxMTEtODExMS0xMTExMTExMTExMTEifQ.test",
              refresh_token: "test",
              expires_at: Math.floor(Date.now() / 1000) + 3600,
              token_type: "bearer",
              user,
            }),
          ),
        { user },
      );
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const errors = [];
    let placed = null;
    let failWaste = true;
    let postedSale = null;
    let legacyReplenishWrite = null;
    let exemptReceipt = null;
    let posUnits = 12;
    let failStockAtPayment = false;
    let freshStock = 12;
    const suppliers = [{ id: 1, code: "SUP", name: "Test Supplier", is_active: true, terms_label: "Net 30", terms_days: 30, quoted_lead_time_days: 3 }];
    let managedCodes = [
      { id: '11111111-0000-4000-8000-000000000001', code: 'EMPGlazed', name: 'Employee Discount', percent: 20, is_active: true },
      { id: '11111111-0000-4000-8000-000000000002', code: 'BLKFRI25', name: 'Black Friday', percent: 25, is_active: true },
      { id: '11111111-0000-4000-8000-000000000003', code: 'DonutDay10', name: 'National Donut Day', percent: 10, is_active: true },
    ];
    let failCatalog = false;
    let hideCatalog = false;
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("http://127.0.0.1:54321/**", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const name = url.pathname.split("/").pop();
      if (req.method() === "OPTIONS")
        return route.fulfill({
          status: 200,
          headers: {
            "access-control-allow-origin": "*",
            "access-control-allow-headers": "*",
          },
        });
      let result = [];
      if (name === "list_business_memberships") result = [{ business_id: "00000000-0000-4000-8000-000000000001", name: "Glazed", slug: "glazed", role }];
      else if (name === "resolve_business") result = [{ business_id: "00000000-0000-4000-8000-000000000001", name: "Glazed", slug: "glazed" }];
      else if (name === "ensure_business_customer") result = {};
      else if (name === "profiles")
        result = {
          user_id: user.id,
          full_name: "Browser tester",
          role,
          home_location_id: 1,
          customer_id: role === "customer" ? 1 : null,
        };
      else if (name === "user") result = user;
      else if (name === "token")
        result = {
          access_token:
            "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMTExMTExMS0xMTExLTQxMTEtODExMS0xMTExMTExMTExMTEifQ.test",
          refresh_token: "test",
          expires_in: 3600,
          token_type: "bearer",
          user,
        };
      else if (name === "locations")
        result = url.search.includes("kind=eq.shop")
          ? shops.slice(0, 2)
          : shops;
      else if (name === "suppliers") {
        const idFilter = url.searchParams.get("id");
        if (req.method() === "POST") {
          const draft = req.postDataJSON();
          assert.equal(Object.hasOwn(draft, "code"), false);
          const id = suppliers.length + 10;
          const code = `SUP-${String(suppliers.length).padStart(5, "0")}`;
          suppliers.push({ ...draft, id, code });
          result = { id };
        } else if (req.method() === "PATCH") {
          const draft = req.postDataJSON();
          assert.equal(Object.hasOwn(draft, "code"), false);
          Object.assign(suppliers.find(supplier => idFilter === `eq.${supplier.id}`), draft);
        } else if (idFilter) {
          result = suppliers.find(supplier => idFilter === `eq.${supplier.id}`) ?? null;
        } else {
          result = suppliers;
        }
      }
      else if (name === "dashboard_sales_today") result = { today: businessDate(), todayNet: 123, lastWeekSoFar: 10, lastWeekFullDay: 30 };
      else if (name === "dashboard_orders") result = { total: 3, open: 2, catering: 1, dueSoon: 2, newThisWeek: 2 };
      else if (name === "dashboard_financials") result = { margin: 43, previous_margin: 40, inventory: 300, previous_inventory: 250 };
      else if (name === "dashboard_waste_week") {
        if (failWaste) return route.fulfill({ status: 500, json: { code: "57014", message: "canceling statement due to statement timeout" } });
        result = { cost: 0, pct: 0, previous_pct: 1 };
      }
      else if (name === "v_inventory_valuation_difference") result = { valuation_vs_gl: 0 };
      else if (name === "v_purchase_order_counts") result = { total_count: 30, sent: 30, draft: 0, received: 0, closed: 0, sent_value: 30, late: 0, owed: 0, overdue: 0 };
      else if (name === "v_purchase_order_list") {
        const rows = Array.from({length: 30}, (_,i) => ({
          id: i+1, po_number: 'PO-' + String(i+1).padStart(5,'0'), supplier_id: 1, supplier_name: 'Test Supplier', ship_to_location_id: 1,
          status: 'sent', total: 1, source: 'manual', created_on: businessDate(), ordered: 3, received: 0, partial: false, days_late: 0,
        })).filter(r => (!url.searchParams.has('status') || url.searchParams.get('status') === 'eq.sent') &&
          (!url.searchParams.has('search_text') || url.searchParams.get('search_text').includes(r.po_number)));
        const start = Number(url.searchParams.get('offset') || 0);
        const pageRows = rows.slice(start, start+Number(url.searchParams.get('limit') || 25));
        return route.fulfill({ json: pageRows, headers: { 'content-range': (pageRows.length ? start+'-'+(start+pageRows.length-1) : '*')+'/'+rows.length, 'access-control-expose-headers': 'content-range' } });
      }
      else if (name === "v_supplier_scorecard") result = [{ supplier_id: 2, code: "SUP2", name: "Second Supplier", po_count: 2, score: 70, rating: "replace", avg_actual_lead_days: 10, avg_quoted_lead_days: 7, amount_owed: 0, overdue_amount: 0 }, { supplier_id: 1, code: "SUP", name: "Test Supplier", terms_label: "Net 30", quoted_lead_time_days: 3, po_count: 2, score: 82, rating: "watch", on_time_rate: 0.5, fill_rate: 0.75, avg_actual_lead_days: 4, avg_quoted_lead_days: 3, amount_owed: 0, overdue_amount: 0, next_due_date: null }];
      else if (name === "purchase_orders" && url.searchParams.get("select") === "id,supplier_id,sent_on,quoted_lead_days") {
        assert.equal(url.searchParams.get("status"), 'in.(received,closed)');
        assert.equal(url.searchParams.get("sent_on"), `gte.${supplierScorecardWindow().from}`);
        result = [
          { id: 1, supplier_id: 1, sent_on: '2026-11-01', quoted_lead_days: 3 },
          { id: 2, supplier_id: 1, sent_on: '2026-11-01', quoted_lead_days: 3 },
          { id: 3, supplier_id: 2, sent_on: '2026-11-01', quoted_lead_days: 9 },
          { id: 4, supplier_id: 2, sent_on: '2026-11-01', quoted_lead_days: 5 },
        ];
      }
      else if (name === "po_receipts" && url.searchParams.get("select") === "po_id,received_on") result = [
        { po_id: 1, received_on: '2026-11-03' }, { po_id: 1, received_on: '2026-11-08' },
        { po_id: 2, received_on: '2026-11-07' }, { po_id: 3, received_on: '2026-11-11' },
      ];
      else if (name === "discount_codes") result = managedCodes;
      else if (name === "save_discount_code") {
        assert.equal(role, "manager");
        const body = req.postDataJSON();
        const id = body.p_id ?? '11111111-0000-4000-8000-000000000004';
        if (managedCodes.some(code => code.id !== id && code.code.toLowerCase() === body.p_discount.code.toLowerCase()))
          return route.fulfill({ status: 409, json: { code: "23505", message: "duplicate" }, headers: { "access-control-allow-origin": "*" } });
        managedCodes = [...managedCodes.filter(code => code.id !== id), { ...body.p_discount, id }];
        result = id;
      }
      else if (name === "resolve_discount_code") {
        const code = managedCodes.find(code => code.is_active && code.code.toLowerCase() === req.postDataJSON().p_code.trim().toLowerCase());
        if (!code) return route.fulfill({ status: 400, json: { message: "Code not recognized. Check the code and try again." }, headers: { "access-control-allow-origin": "*" } });
        result = code;
      }
      else if (name === "complete_sale") {
        postedSale = req.postDataJSON();
        if (failStockAtPayment) {
          posUnits = 0;
          return route.fulfill({ status: 400, json: { message: "No Parent 1 left at Provo" }, headers: { "access-control-allow-origin": "*" } });
        }
        if (postedSale.p_tax_exemption_reason) {
          posUnits -= 1;
          exemptReceipt = {
            id: 71, receipt_no: "RCPT-00071", channel: "pos", sold_at: new Date().toISOString(),
            location_id: 1, locations: shops[0], subtotal: 2, discount_total: .4, total: 1.6,
            tax_total: 0, tax_rate: 0, tax_exemption_reason: postedSale.p_tax_exemption_reason,
            payment_method: "cash", tendered: 1.6, change_due: 0,
            sale_lines: [{ id: 1, qty: 1, unit_price: 2, discount_amt: .4, line_net: 1.6, items: parents[0] }],
          };
          return route.fulfill({ json: { sale_id: 71, receipt_no: "RCPT-00071", total: 1.6 }, headers: { "access-control-allow-origin": "*" } });
        }
        return route.fulfill({ status: 400, json: { message: "Test payment declined" }, headers: { "access-control-allow-origin": "*" } });
      }
      else if (name === "sales") result = exemptReceipt;
      else if (name === "get_checkout_stock")
        result = parents.map(item => ({
          item_id: item.id, stock_item_id: item.id === 2 ? 1 : item.id, condition: "fresh",
          qty_per: 1, on_hand: freshStock, unreserved: item.id <= 2 ? posUnits : item.id === 5 ? 0 : freshStock,
        }));
      else if (name === "app_settings") {
        const settings = { id: 1, day_old_markdown_pct: 0.5, default_tax_rate: 0.0725, business_name: "Glazed" };
        result = req.headers().accept?.includes("vnd.pgrst.object") ? settings : [settings];
      }
      else if (name === "v_item_availability")
        result = shops.flatMap(shop => parents.map(item => ({
          ...item, item_id: item.id, location_id: shop.id, on_hand: shop.id === 1 ? 100 : 0,
          on_hand_fresh: shop.id === 1 ? 100 : 0, on_hand_day_old: 0, available: shop.id === 1 ? 100 : 0,
          reorder_point: 1, allocated: 0, backordered: 0, on_order: 0,
        }))).filter(row => !url.searchParams.has("location_id") || url.searchParams.get("location_id") === `eq.${row.location_id}`);
      else if (name === "items") result = [...parents, component];
      else if (name === "bom_lines")
        result = parents.map((p) => ({
          id: p.id,
          parent_item_id: p.id,
          component_item_id: 6,
          qty_per: 2,
        }));
      else if (name === "item_suppliers")
        result = [
          {
            item_id: 6,
            supplier_id: 1,
            unit_cost: 1,
            pack_size: 4,
            is_preferred: true,
          },
        ];
      else if (name === "production_report") result = {
        completed_orders: 1,
        by_item: [{item_id: 1, sku: "P1", name: "Parent 1", uom: "each", orders: 1, yield: .8, scrap_rate: .2, first_pass_yield: .7, schedule_attainment: .8, qty_started: 10, qty_good: 8, qty_scrapped: 2, qty_reworked: 1, cost_per_unit: 1}],
        orders: [{mo_id: 1, mo_number: "MO-00001", name: "Parent 1", sku: "P1", uom: "each", location_name: "Provo", status: "completed", created_at: "2026-11-20T12:00:00Z", started_at: "2026-11-20T13:00:00Z", finished_at: "2026-11-20T14:00:00Z", qty_planned: 10, qty_started: 10, qty_good: 8, qty_scrapped: 2, qty_reworked: 1, cycle_hours: 1},
          {mo_id: 2, mo_number: "MO-00002", name: "Parent 1", sku: "P1", uom: "each", location_name: "Orem", status: "planned", created_at: "2026-11-20T12:00:00Z", started_at: null, finished_at: null, qty_planned: 5, qty_started: null, qty_good: null, qty_scrapped: null, qty_reworked: null, cycle_hours: null}]
      };
      else if (name === "mrp_weekly") result = plans;
      else if (name === "purchasing_needs") {
        assert.deepEqual(req.postDataJSON(), { ...replenishArgs, p_location_id: 3 });
        result = [replenishSuggestion];
      } else if (name === "draft_purchasing_needs") {
        legacyReplenishWrite = req.postDataJSON();
      }
      else if (name === "sales_orders" && url.searchParams.get("id") === "eq.90")
        result = {
          id: 90, so_number: "ORD-00090", location_id: 1, locations: shops[0],
          customers: { name: "Pickup customer" }, status: "placed", channel: "counter",
          created_at: new Date().toISOString(), requested_for: new Date().toISOString(),
          so_lines: parents.slice(0, 2).map(item => ({ id: item.id, item_id: item.id, qty: 8, qty_fulfilled: 0, unit_price: 2, items: item })),
        };
      else if (name === "sales_orders")
        result = [
          {
            id: 1,
            so_number: "ORD-00001",
            location_id: 1,
            status: "placed",
            requested_for: "2026-11-18T19:00:00Z",
          },
        ];
      else if (name === "so_lines")
        result = [{ id: 1, so_id: 1, item_id: 1, qty: 6, qty_fulfilled: 0 }];
      else if (name === "get_catalog_availability") {
        if (failCatalog)
          return route.fulfill({
            status: 500,
            json: { message: "Availability test failure" },
          });
        result = hideCatalog ? [] : catalog;
      } else if (name === "get_my_orders")
        result = placed
          ? [
              {
                id: 1,
                so_number: "ORD-00001",
                status: "placed",
                location_name: "Provo",
                requested_for: placed.p_pickup_at,
                total: 2,
                lines: [
                  { item_id: 1, name: "Parent 1", qty: 1, unit_price: 2 },
                ],
              },
            ]
          : [];
      else if (name === "place_pickup_order") {
        placed = req.postDataJSON();
        result = { so_id: 1, so_number: "ORD-00001", total: 2 };
      }
      return route.fulfill({
        status: 200,
        json: result,
        headers: { "access-control-allow-origin": "*" },
      });
    });
    await page.goto(`${appOrigin}/${role === "manager" ? "mrp" : "shop"}`);
    if (role === "customer") {
      await page.getByLabel(/^Username or email/).fill("test@example.invalid");
      await page.getByLabel(/^Password/).fill("test-only-password");
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
    }
    if (role === "manager") {
      await page
        .getByRole("heading", { name: "Parent items and bills of material" })
        .waitFor();
      assert.equal(
        await page
          .getByRole("table", { name: "Parent bills of material" })
          .getByRole("row")
          .count(),
        6,
      );
      await page.getByRole("button", { name: "What drives this" }).click();
      assert.match(await page.getByRole("dialog").innerText(), /12/);
      await page
        .getByRole("button", { name: "Close", exact: true })
        .last()
        .click();
      await page.getByLabel("Include the forecast").check();
      assert.equal(
        await page
          .getByRole("button", { name: "Create POs for planned orders" })
          .isDisabled(),
        true,
      );
      await page.getByLabel("Include the forecast").uncheck();
      await page.goto(appOrigin + "/");
      await page.getByText("Could not refresh this figure", {exact: true}).waitFor();
      await page.locator(".ins-grid-6").getByText("$123.00", {exact:true}).waitFor();
      assert.equal(await page.locator(".ins-grid-6 .gz-alert").count(), 1);
      failWaste = false;
      await page.locator(".ins-grid-6").getByRole("button", {name:"Retry"}).click();
      await page.locator(".ins-grid-6").getByText("0.0%", {exact:true}).waitFor();
      failWaste = true;
      // Trigger the same query invalidation used by a waste event while the page is open.
      await page.evaluate(async root => {
        const { queryClient } = await import(root + '/src/lib/queryClient.ts');
        await queryClient.invalidateQueries({queryKey: ['freshness']});
      }, appOrigin);
      await page.locator(".ins-grid-6 .gz-alert").getByText(/^Last updated /).waitFor();
      await page.locator(".ins-grid-6").getByText("0.0%", {exact:true}).waitFor();
      failWaste = false;
      await page.locator(".ins-grid-6").getByRole("button", {name:"Retry"}).click();
      await page.locator(".ins-grid-6 .gz-alert").waitFor({state:"detached"});
      for (const theme of ["light", "dark"]) {
        await page.goto(appOrigin + "/purchasing");
        if (await page.locator("html").getAttribute("data-theme") !== theme)
          await page.getByRole("button", {name: `Switch to ${theme} theme`}).click();
        const table = page.getByRole("table", {name:"Purchase orders"});
        await table.getByText("PO-00001", {exact:true}).waitFor();
        await page.getByRole("button", {name:"Next", exact:true}).click();
        await table.getByText("PO-00030", {exact:true}).waitFor();
        await page.getByLabel("Search orders").fill("PO-00002");
        await table.getByText("PO-00002", {exact:true}).waitFor();
        assert.equal(await table.locator("tbody tr").count(), 1);
        await page.getByRole("tab", {name:/^Draft/}).click();
        await page.getByText("No orders match your search.", {exact:true}).waitFor();
      }
      await page.goto(`${appOrigin}/purchasing/replenish`);
      await page.getByRole("table", { name: "Replenishment suggestions" }).getByText(component.name).waitFor();
      await page.getByRole("button", { name: "Create draft POs", exact: true }).click();
      await page.getByRole("heading", { name: "Nothing to order", exact: true }).waitFor();
      assert.deepEqual(legacyReplenishWrite, { ...replenishArgs, p_location_id: 3, p_lines: [{ item_id: component.id, qty: 4, draft_qty: 0 }] });
      await page.goto(`${appOrigin}/production`);
      await page.getByRole("button", { name: "New production order" }).click();
      const productionDialog = page.getByRole("dialog");
      await productionDialog.getByLabel("Item to make").selectOption("1");
      assert.equal(await productionDialog.getByLabel("Location").locator("option").count(), 3);
      await productionDialog.getByLabel("Location").selectOption("1");
      await productionDialog.getByRole("button", { name: "Cancel", exact: true }).click();
      await page.goto(`${appOrigin}/production/report`);
      for (const theme of ["light", "dark"]) {
        if ((await page.locator("html").getAttribute("data-theme")) !== theme)
          await page.getByRole("button", { name: `Switch to ${theme} theme` }).click();
        const orders = page.getByRole("table", { name: "Production orders" });
        await orders.getByText("MO-00001").waitFor();
        assert.match(await orders.innerText(), /Completed/);
        assert.match(await orders.innerText(), /Planned/);
        const quality = page.getByRole("table", { name: "Completed production quality by item" });
        assert.match(await quality.innerText(), /80\.0%/);
        assert.match(await quality.innerText(), /20\.0%/);
        assert.match(await quality.innerText(), /70\.0%/);
      }
      for (const theme of ["light", "dark"]) {
        if ((await page.locator("html").getAttribute("data-theme")) !== theme)
          await page
            .getByRole("button", { name: `Switch to ${theme} theme` })
            .click();
        assert.equal(
          await page.locator("html").getAttribute("data-theme"),
          theme,
        );
      }
      await page.goto(`${appOrigin}/suppliers`);
      await page.getByRole("heading", { name: "Suppliers", exact: true }).waitFor();
      assert.equal(await page.getByText("Who you buy from, on what terms, and how they perform.", { exact: true }).count(), 0);
      await page.getByRole("button", { name: "Scorecard", exact: true }).click();
      await page.getByRole("heading", { name: "Supplier scorecard", exact: true }).waitFor();
      const overallLead = page.locator('.gz-stat').filter({ has: page.getByText('Average Actual Lead Time', { exact: true }) });
      await overallLead.getByText('6.0 days', { exact: true }).waitFor();
      assert.equal(await page.locator('.gz-grid-stats > .gz-stat').count(), 5);
      assert.ok((await overallLead.innerText()).includes(`Quoted Lead Time: 5.0 days`));
      assert.ok((await overallLead.innerText()).includes(supplierScorecardWindow().label));
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 1000 });
        for (const theme of ["light", "dark"]) {
          if ((await page.locator("html").getAttribute("data-theme")) !== theme)
            await page.getByRole("button", { name: `Switch to ${theme} theme` }).click();
          const guides = page.locator('.recharts-reference-line');
          await guides.filter({ hasText: 'Watch' }).waitFor();
          await guides.filter({ hasText: 'Excellent' }).waitFor();
          assert.equal(await guides.count(), 2);
          const guideLines = guides.locator('line');
          const y = [];
          for (let index = 0; index < 2; index++) {
            const line = guideLines.nth(index);
            assert.equal(await line.getAttribute('y1'), await line.getAttribute('y2'));
            y.push(Number(await line.getAttribute('y1')));
          }
          assert.ok(y[0] > y[1]);
          assert.equal(await page.locator("body").evaluate(el => el.scrollWidth > innerWidth), false);
          await page.screenshot({ animations: "disabled", path: `/private/tmp/glazed-supplier-scorecard-${width}-${theme}.png`, fullPage: true });
        }
      }
      await page.goto(`${appOrigin}/suppliers/1`);
      await page.getByRole("heading", { name: "Test Supplier", exact: true }).waitFor();
      const period = supplierScorecardWindow().label;
      const detailLead = page.locator('.gz-stat').filter({ has: page.getByText('Average Actual Lead Time', { exact: true }) });
      await detailLead.getByText('4.0 days', { exact: true }).waitFor();
      assert.equal(await page.locator('.gz-grid-stats > .gz-stat').count(), 5);
      assert.ok((await detailLead.innerText()).includes(period));
      assert.ok((await detailLead.innerText()).includes('Quoted Lead Time: 3.0 days'));
      const fill = page.locator('.gz-stat').filter({ has: page.getByText('Fill Rate', { exact: true }) });
      const onTime = page.locator('.gz-stat').filter({ has: page.getByText('On-Time Orders', { exact: true }) });
      assert.ok((await fill.innerText()).includes(`Units Received vs Ordered · ${period}`));
      assert.ok((await onTime.innerText()).includes(`On-Time Orders · ${period}`));
      assert.ok((await fill.innerText()).includes('75%'));
      assert.ok((await onTime.innerText()).includes('50%'));
      for (const theme of ["light", "dark"]) {
        if ((await page.locator("html").getAttribute("data-theme")) !== theme)
          await page.getByRole("button", { name: `Switch to ${theme} theme` }).click();
        await page.screenshot({ animations: "disabled", path: `/private/tmp/glazed-supplier-detail-${theme}.png`, fullPage: true });
      }
      await page.setViewportSize({ width: 1440, height: 1000 });
      for (const [index, theme] of ["light", "dark"].entries()) {
        await page.goto(`${appOrigin}/suppliers`);
        await page.getByRole("heading", { name: "Suppliers", exact: true }).waitFor();
        if ((await page.locator("html").getAttribute("data-theme")) !== theme)
          await page.getByRole("button", { name: `Switch to ${theme} theme` }).click();
        await page.getByRole("button", { name: "New supplier", exact: true }).click();
        const dialog = page.getByRole("dialog");
        const code = `SUP-${String(index + 1).padStart(5, "0")}`;
        assert.equal(await dialog.getByLabel("Code", { exact: true }).count(), 0);
        await dialog.getByRole("textbox", { name: /^Name/ }).fill("Same name supplier");
        await page.screenshot({ animations: "disabled", path: `/private/tmp/glazed-supplier-new-${theme}.png` });
        await dialog.getByRole("button", { name: "Save supplier" }).click();
        await page.getByRole("heading", { name: "Same name supplier", exact: true }).waitFor();
        await page.getByText(code, { exact: true }).waitFor();
        await page.getByRole("button", { name: "Edit supplier" }).click();
        const codeField = dialog.getByLabel("Code", { exact: true });
        assert.equal(await codeField.inputValue(), code);
        assert.equal(await codeField.isEditable(), false);
        await dialog.getByRole("textbox", { name: /^Name/ }).fill(`Renamed supplier ${index + 1}`);
        await page.screenshot({ animations: "disabled", path: `/private/tmp/glazed-supplier-edit-${theme}.png` });
        await dialog.getByRole("button", { name: "Save supplier" }).click();
        await page.getByRole("heading", { name: `Renamed supplier ${index + 1}`, exact: true }).waitFor();
        await page.getByText(code, { exact: true }).waitFor();
      }
      const stockLinks = await page.locator('nav[aria-label="Main"] a').allTextContents();
      assert.equal(stockLinks.indexOf("Discount Codes"), stockLinks.indexOf("Barcode Labels") + 1);
      await page.getByRole("link", { name: "Discount Codes", exact: true }).click();
      await page.getByRole("heading", { name: "Discount Codes", exact: true }).waitFor();
      await page.getByRole("button", { name: "Add Discount Code", exact: true }).click();
      const discountDialog = page.getByRole("dialog");
      await discountDialog.getByRole("button", { name: "Save Discount Code", exact: true }).click();
      await discountDialog.getByText("Enter a name of 1–100 characters.", { exact: true }).waitFor();
      await discountDialog.getByLabel("Name", { exact: false }).fill("Weekend Special");
      await discountDialog.getByLabel("Discount Code", { exact: false }).fill("WEEKEND15");
      await discountDialog.getByLabel("Percent Off", { exact: false }).fill("15");
      await discountDialog.getByRole("button", { name: "Save Discount Code", exact: true }).click();
      await page.getByRole("button", { name: "Edit Weekend Special", exact: true }).waitFor();
      await page.getByRole("button", { name: "Edit Weekend Special", exact: true }).click();
      await discountDialog.getByLabel("Percent Off", { exact: false }).fill("17.5");
      await discountDialog.getByLabel("Active", { exact: true }).uncheck();
      await discountDialog.getByRole("button", { name: "Save Discount Code", exact: true }).click();
      await page.getByRole("table", { name: "Discount Codes", exact: true }).getByText("Inactive", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Edit Weekend Special", exact: true }).click();
      await discountDialog.getByLabel("Active", { exact: true }).check();
      await discountDialog.getByRole("button", { name: "Save Discount Code", exact: true }).click();
      await discountDialog.waitFor({ state: "hidden" });
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 1000 });
        for (const theme of ["light", "dark"]) {
          if ((await page.locator("html").getAttribute("data-theme")) !== theme)
            await page.getByRole("button", { name: `Switch to ${theme} theme` }).click();
          assert.equal(await page.locator("body").evaluate(el => el.scrollWidth > innerWidth), false);
          await page.screenshot({ animations: "disabled", path: `/private/tmp/glazed-discounts-${width}-${theme}.png`, fullPage: true });
        }
      }
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.goto(`${appOrigin}/pos`);
      await page.getByRole("button", { name: /^Add Parent 1/ }).click();
      assert.equal(await page.getByRole("button", { name: /Add Parent 5.*sold out/ }).isDisabled(), true);
      await page.getByRole("button", { name: /^Add Parent 2/ }).click();
      await page.getByRole("spinbutton", { name: "Quantity of Parent 2", exact: true }).fill("12");
      await page.getByText("Shares stock with another item in this sale").first().waitFor();
      assert.equal(await page.getByRole("button", { name: /^Charge/ }).isDisabled(), true);
      await page.getByRole("button", { name: "Remove Parent 2", exact: true }).click();
      await page.getByLabel("Percent Off", { exact: true }).fill("5");
      for (const [code, name, percent, total] of [["EMPGlazed", "Employee Discount", 20, "1.72"], ["BLKFRI25", "Black Friday", 25, "1.61"], ["DonutDay10", "National Donut Day", 10, "1.93"], ["WEEKEND15", "Weekend Special", 17.5, "1.77"]]) {
        await page.getByLabel("Discount Code", { exact: true }).fill(` ${code.toLowerCase()} `);
        await page.getByRole("button", { name: "Apply code", exact: true }).click();
        await page.getByText(`${name}: ${percent}% off`, { exact: true }).waitFor();
        assert.equal(await page.getByLabel("Percent Off", { exact: true }).isDisabled(), true);
        assert.equal(await page.getByLabel("Percent Off", { exact: true }).inputValue(), "");
        await page.getByRole("button", { name: `Charge $${total}`, exact: true }).click();
        await page.getByRole("button", { name: "Complete sale", exact: true }).click();
        await page.getByRole("dialog").getByRole("alert").filter({ hasText: "Test payment declined" }).waitFor();
        assert.deepEqual(postedSale.p_order_discount, { type: "pct", value: percent, code });
        assert.equal(postedSale.p_lines.some(line => line.discount_pct > 0), false);
        await page.getByRole("button", { name: "Back", exact: true }).click();
        await page.getByRole("button", { name: "Remove code", exact: true }).click();
        assert.equal(await page.getByLabel("Discount Code", { exact: true }).inputValue(), "");
      }
      await page.getByLabel("Discount Code", { exact: true }).fill("INVALID");
      await page.getByRole("button", { name: "Apply code", exact: true }).click();
      await page.getByText("Code not recognized. Check the code and try again.", { exact: true }).waitFor();
      assert.equal(await page.getByRole("button", { name: /^Charge/ }).isDisabled(), true);
      await page.getByLabel("Discount Code", { exact: true }).fill("EMPGlazed");
      await page.getByLabel("Discount Code", { exact: true }).press("Enter");
      await page.getByText("Employee Discount: 20% off", { exact: true }).waitFor();
      await page.getByRole("checkbox", { name: "Sales tax exempt" }).check();
      assert.equal(await page.getByRole("button", { name: "Charge $1.60", exact: true }).isDisabled(), true);
      await page.getByRole("textbox", { name: /Exemption reason or reference/ }).fill("  Reference 42  ");
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 1000 });
        for (const theme of ["light", "dark"]) {
          if ((await page.locator("html").getAttribute("data-theme")) !== theme)
            await page.getByRole("button", { name: `Switch to ${theme} theme` }).click();
          assert.equal(await page.locator("body").evaluate(el => el.scrollWidth > innerWidth), false);
          await page.screenshot({ animations: "disabled", path: `/private/tmp/glazed-pos-${width}-${theme}.png`, fullPage: true });
        }
      }
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.getByRole("button", { name: "Charge $1.60", exact: true }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Complete sale", exact: true }).click();
      await page.getByText("Tax exempt", { exact: true }).waitFor();
      assert.equal(postedSale.p_tax_exemption_reason, "Reference 42");
      await page.getByText("Reference 42", { exact: true }).waitFor();
      await page.emulateMedia({ media: "print" });
      assert.equal(await page.getByText("Reference 42", { exact: true }).isVisible(), false);
      await page.emulateMedia({ media: null });
      await page.goto(`${appOrigin}/pos`);
      await page.getByRole("button", { name: /^Add Parent 1/ }).click();
      assert.equal(await page.getByRole("checkbox", { name: "Sales tax exempt" }).isChecked(), false);
      failStockAtPayment = true;
      await page.getByRole("button", { name: "Charge $2.15", exact: true }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Complete sale", exact: true }).click();
      await page.getByRole("dialog").getByRole("alert").filter({ hasText: "No Parent 1 left at Provo" }).waitFor();
      await page.getByRole("dialog").getByRole("button", { name: "Back", exact: true }).click();
      await page.getByText("Only 0 units available here", { exact: true }).waitFor();
      assert.equal(await page.getByRole("spinbutton", { name: "Quantity of Parent 1", exact: true }).inputValue(), "1");
      assert.equal(await page.getByRole("button", { name: "Charge $2.15", exact: true }).isDisabled(), true);
      await page.getByRole("checkbox", { name: "Sales tax exempt" }).check();
      await page.getByRole("button", { name: "Clear", exact: true }).click();
      assert.equal(await page.getByLabel("Discount Code", { exact: true }).inputValue(), "");
      assert.equal(await page.getByRole("checkbox", { name: "Sales tax exempt" }).isChecked(), false);
      await page.goto(`${appOrigin}/orders/90`);
      await page.getByText("Shared stock is short", { exact: true }).first().waitFor();
      assert.equal(await page.getByRole("button", { name: "Fulfill order", exact: true }).isDisabled(), true);
      freshStock = 16;
      await page.reload();
      await page.getByRole("button", { name: "Fulfill order", exact: true }).click();
      await page.getByRole("dialog", { name: "Fulfill ORD-00090" }).waitFor();
      await page.goto(`${appOrigin}/inventory`);
      const inventory = page.getByRole("table", { name: "Inventory by item and location" });
      await inventory.getByText("Parent 1", { exact: true }).waitFor();
      await page.getByRole("checkbox", { name: "Low stock only", exact: true }).check();
      await page.getByText("Nothing is running low", { exact: true }).waitFor();
      await page.getByRole("main").getByRole("combobox", { name: "Location", exact: true }).selectOption("2");
      await inventory.getByText("Parent 1", { exact: true }).waitFor();
    } else {
      await page
        .getByRole("button", { name: "Add Parent 1 to cart" })
        .waitFor();
      assert.match(
        await page
          .locator('ul[aria-label="Availability of Parent 1"]')
          .innerText(),
        /Provo[\s\S]*12 available[\s\S]*Orem[\s\S]*Sold out/,
      );
      await page
        .getByRole("combobox", { name: "Shop", exact: true })
        .selectOption("1");
      await page.getByRole("button", { name: "Add Parent 1 to cart" }).click();
      await page.getByRole("button", { name: "View cart" }).click();
      await page.getByText("12 available at Provo").waitFor();
      await page.getByLabel("Day", { exact: true }).selectOption({ index: 1 });
      for (const theme of ["light", "dark"]) {
        if ((await page.locator("html").getAttribute("data-theme")) !== theme)
          await page
            .getByRole("button", { name: `Switch to ${theme} theme` })
            .click();
        assert.equal(
          await page.locator("html").getAttribute("data-theme"),
          theme,
        );
      }
      await page
        .getByRole("button", { name: "Place pickup order", exact: true })
        .click();
      await page
        .getByRole("heading", { name: "My orders", exact: true })
        .waitFor();
      assert.equal(placed.p_location_id, 1);
      assert.deepEqual(placed.p_lines, [{ item_id: 1, qty: 1 }]);
      await page.getByText("ORD-00001", { exact: true }).waitFor();
      await page.goto(`${appOrigin}/shop`);
      await page.getByRole("button", { name: "Add Parent 1 to cart" }).click();
      failCatalog = true;
      await page.goto(`${appOrigin}/shop/cart`);
      await page
        .getByText("Could not check pickup availability")
        .waitFor({ timeout: 20000 });
      assert.equal(
        await page
          .getByRole("button", { name: "Place pickup order", exact: true })
          .count(),
        0,
      );
      failCatalog = false;
      hideCatalog = true;
      await page.reload();
      await page.getByText("Some items are unavailable at this shop").waitFor();
      assert.equal(
        await page
          .getByRole("button", { name: "Place pickup order", exact: true })
          .isDisabled(),
        true,
      );
      await page
        .getByRole("button", { name: "Remove unavailable item 1" })
        .click();
      await page.getByText("Your cart is empty", { exact: true }).waitFor();
    }
    assert.deepEqual(errors, []);
    console.log(
      `${role}: both themes and ${role === "manager" ? "BOM/driver/forecast/production/suppliers/discount management/POS exemptions and stockouts" : "stock locations/pickup/order confirmation/error handling"} passed`,
    );
    await context.close();
  }
  // Team 8 shop production: every operation uses one of its three shops, in both themes.
  for (const theme of ["light", "dark"]) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    await context.addInitScript(({ user, theme }) => {
      localStorage.setItem("glazed-auth-v1", JSON.stringify({ access_token: "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMTExMTExMS0xMTExLTQxMTEtODExMS0xMTExMTExMTExMTEifQ.test", refresh_token: "test", expires_at: Math.floor(Date.now()/1000)+3600, token_type: "bearer", user }));
      localStorage.setItem("glazed.theme", theme);
    }, { user, theme });
    const page = await context.newPage();
    const errors = []; const writes = [];
    const suggestionReads = [];
    let failSuggestions = true;
    let manualDraft;
    page.on("pageerror", e => errors.push(e.message));
    const locations = [shops[0], shops[1], {...shops[0], id: 4, code: "SLC", name: "Salt Lake"}];
    const settings = { id: 1, produce_at_shops: true, business_name: "Glazed Team 8", default_tax_rate: .0725, ordering_cost_per_po: 45, holding_cost_rate_annual: .25, service_level_z: 1.65, usage_window_days: 90, review_period_days: 7, use_actual_lead_time: false, bake_buffer_pct: .08, day_old_markdown_pct: .5, score_w_ontime: .4, score_w_fill: .35, score_w_lead: .25, keep_threshold: 90, watch_threshold: 75, timezone: "America/Denver" };
    await page.route("http://127.0.0.1:54321/**", async route => {
      const req = route.request(); const url = new URL(req.url()); const name = url.pathname.split('/').pop();
      if (req.method() === "OPTIONS") return route.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" } });
      let result = [];
      if (name === "user") result = user;
      else if (name === "list_business_memberships") result = [{ business_id: "00000000-0000-4000-8000-000000000001", name: "Glazed Team 8", slug: "glazed", role: "owner", user_id: user.id, full_name: "Shop owner", home_location_id: 1 }];
      else if (name === "profiles") result = { user_id: user.id, business_id: "00000000-0000-4000-8000-000000000001", role: "owner", full_name: "Shop owner", home_location_id: 1 };
      else if (name === "locations") result = locations;
      else if (name === "app_settings") result = req.headers().accept?.includes('vnd.pgrst.object') ? settings : [settings];
      else if (name === "items") result = [...parents, component];
      else if (name === "bom_lines") result = parents.map(p => ({id: p.id, parent_item_id:p.id, component_item_id:6, qty_per:2}));
      else if (name === "item_costs") result = [{item_id:6,avg_cost:1}];
      else if (name === "v_item_availability") result = locations.map(l => ({item_id:6, location_id:l.id, on_hand_fresh:l.id===2?0:100, on_hand:l.id===2?0:100, available:l.id===2?0:100}));
      else if (name === "suppliers") result = [{id:1,name:"Supplier",is_active:true,quoted_lead_time_days:3,terms_label:"Net 30",terms_days:30},{id:2,name:"Other Supplier",is_active:true,quoted_lead_time_days:6,terms_label:"Net 10",terms_days:10}];
      else if (name === "item_suppliers") result = [{item_id:component.id,supplier_id:1,unit_cost:1,pack_size:4}];
      else if (name === "create_purchase_order_with_terms") {
        const body = req.postDataJSON();
        writes.push({ name, body });
        manualDraft = {
          id: 81, po_number: "PO-00081", status: "draft", source: body.p_source,
          supplier_id: body.p_supplier, ship_to_location_id: body.p_ship_to, created_on: businessDate(), total: 4, notes: body.p_notes,
          payment_terms_label: body.p_terms.terms_label, payment_terms_days: body.p_terms.terms_days, lead_time_days_override: body.p_terms.lead_time_days, quoted_lead_days: body.p_terms.lead_time_days ?? 3,
        };
        result = manualDraft.id;
      }
      else if (name === "v_purchase_order_list" && manualDraft && url.searchParams.get("status") === "eq.draft") result = [{...manualDraft, supplier_name:"Supplier", ordered:4, received:0, partial:false, days_late:0}];
      else if (name === "v_purchase_order_counts") result = {total_count:Number(Boolean(manualDraft)), draft:Number(Boolean(manualDraft)), sent:0, received:0, closed:0, sent_value:0, late:0, owed:0, overdue:0};
      else if (name === "purchase_orders" && manualDraft) result = [manualDraft];
      else if (name === "po_lines" && manualDraft && url.searchParams.get("po_id") === "eq.81") {
        result = [{id:1,po_id:81,item_id:component.id,qty_ordered:4,qty_received:0,qty_cancelled:0,unit_cost:1}];
      }
      else if (name === "create_production_order") { writes.push({name,body:req.postDataJSON()}); result=77; }
      else if (name === "production_orders" && url.searchParams.has('id')) result={id:77,mo_number:'MO-00077',status:'planned',item_id:1,location_id:2,qty_planned:12,due_date:'2027-01-01',items:parents[0],locations:{name:'Orem',code:'ORM'}};
      else if (name === "bake_plans") result={id:1,plan_no:'BP-00001',status:'draft',plan_date:url.searchParams.get('plan_date')?.replace('eq.','')};
      else if (name === "bake_plan_lines") result=locations.map((l,i)=>({id:i+1,plan_id:1,item_id:1,location_id:l.id,forecast_qty:12,so_qty:0,planned_qty:l.id===2?24:12,override_qty:null,final_qty:l.id===2?24:12,items:parents[0]}));
      else if (name === "purchasing_needs") {
        const args = req.postDataJSON();
        suggestionReads.push(args);
        const { p_horizon_days: horizon } = args;
        const headers = { "access-control-allow-origin": "*" };
        if (Object.keys(args).sort().join(",") !== Object.keys({ ...replenishArgs, p_location_id: 1 }).sort().join(",")) {
          return route.fulfill({
            status: 404, headers,
            json: { code: "PGRST202", message: "Could not find the function public.replenish_suggestions in the schema cache" },
          });
        }
        if (failSuggestions) {
          return route.fulfill({ status: 503, headers, json: { message: "Suggestions temporarily unavailable" } });
        }
        if (horizon === 14) result = [{ ...replenishSuggestion, qty: 0, firm_qty: 0, draft_qty: 4 }];
        else result = horizon === 3 ? [] : [replenishSuggestion];
      }
      else if (name === "draft_purchasing_needs") {writes.push({name,body:req.postDataJSON()});result=[];}
      else if (name === "transfers") result=[{id:1,trf_no:'TRF-00001',from_location_id:1,to_location_id:1,status:'completed',is_location_merge:true,created_at:'2026-11-30T12:00:00Z'}];
      return route.fulfill({ status:200,json:result,headers:{"access-control-allow-origin":"*","access-control-allow-headers":"*"} });
    });
    await page.goto(appOrigin + '/production');
    await page.getByRole('button',{name:'New production order',exact:true}).click();
    const dialog=page.getByRole('dialog');
    await dialog.getByLabel('Item to make',{exact:true}).selectOption('1');
    await dialog.getByLabel('Quantity (dozen)',{exact:true}).fill('1');
    await page.waitForFunction(()=>[...document.querySelectorAll('[role="dialog"] select')].some(s=>s.options.length===3));
    assert.deepEqual(await dialog.getByLabel('Location',{exact:true}).locator('option').allTextContents(),['Provo','Orem','Salt Lake']);
    await dialog.getByLabel('Location',{exact:true}).selectOption('2');
    await dialog.getByRole('columnheader',{name:/On hand at Orem/i}).waitFor();
    await dialog.getByText(/^Short /).waitFor();
    await page.screenshot({path:`/private/tmp/glazed-shop-production-${theme}.png`,fullPage:true,animations:"disabled"});
    await dialog.getByRole('button',{name:'Create order',exact:true}).click();
    await page.waitForURL(appOrigin+'/production/77');
    assert.equal(writes[0].body.p_location_id,2);assert.equal(writes[0].body.p_qty_planned,12);
    await page.goto(appOrigin+'/forecast?tab=bake');
    await page.getByRole('heading',{name:'Ingredient Check at Orem',exact:true}).waitFor();
    for(const city of ['Provo','Orem','Salt Lake']) assert.equal(await page.getByRole('heading',{name:`Ingredient Check at ${city}`,exact:true}).count(),1);
    const orem=page.locator('section.gz-card').filter({has:page.getByRole('heading',{name:'Ingredient Check at Orem',exact:true})});
    await orem.getByText(/^Short /).waitFor();
    await page.screenshot({path:`/private/tmp/glazed-shop-bake-plan-${theme}.png`,fullPage:true,animations:"disabled"});
    assert(!/kitchen/i.test(await page.locator('body').innerText()));
    await page.goto(appOrigin+'/settings');
    await page.getByRole('button',{name:'Edit Provo',exact:true}).click();
    assert.equal(await page.getByRole('dialog').getByLabel('Type',{exact:true}).count(),0);
    await page.getByRole('dialog').getByRole('button',{name:'Cancel',exact:true}).click();
    await page.getByRole('button',{name:'New location',exact:true}).click();
    assert.equal(await page.getByRole('dialog').getByLabel('Type',{exact:true}).count(),0);
    await page.screenshot({path:`/private/tmp/glazed-shop-locations-${theme}.png`,fullPage:true,animations:"disabled"});
    await page.getByRole('dialog').getByRole('button',{name:'Cancel',exact:true}).click();
    await page.locator('.app-topbar').getByLabel('Location',{exact:true}).selectOption('2');
    await page.goto(appOrigin+'/purchasing/review');
    await page.getByText(/Orders go to Orem/).waitFor();
    await page.goto(appOrigin+'/purchasing/replenish');
    await page.getByText(/receiving location · Orem/).waitFor();
    const draftButton = page.getByRole("button", { name: "Create draft POs", exact: true });
    const suggestionsTable = page.getByRole("table", { name: "Replenishment suggestions" });
    const emptySuggestions = page.getByText("Nothing needs ordering", { exact: true });
    const manualButton = page.getByRole("button", { name: "New purchase order", exact: true });
    const allDrafted = page.getByRole("status").filter({ hasText: "All suggested items are already on draft orders" });
    const retrySuggestions = page.getByRole("button", { name: "Try again", exact: true });
    async function assertSuggestionsError() {
      await page.getByText("Suggestions temporarily unavailable").waitFor();
      assert(await draftButton.isDisabled());
      assert(await page.getByLabel("Planning horizon").isEnabled());
      assert(await manualButton.isEnabled());
      assert.equal(await allDrafted.count(), 0);
      assert.equal(await page.getByText("Items to order", { exact: true }).count(), 0);
      assert.equal(await page.getByRole("heading", { name: "How the numbers are worked out" }).count(), 0);
      assert.equal(await suggestionsTable.count(), 0);
      assert.equal(await emptySuggestions.count(), 0);
    }
    await assertSuggestionsError();
    await page.screenshot({ path: `/private/tmp/glazed-replenish-error-${theme}.png`, fullPage: true, animations: "disabled" });
    failSuggestions = false;
    await retrySuggestions.click();
    await suggestionsTable.getByText(component.name).waitFor();
    assert.equal(await retrySuggestions.count(), 0);

    await page.getByLabel("Planning horizon").selectOption("3");
    await emptySuggestions.waitFor();
    await page.getByText(/No items qualify for automatic ordering/).waitFor();
    assert(await draftButton.isDisabled());
    assert(await manualButton.isEnabled());
    await page.screenshot({ path: `/private/tmp/glazed-replenish-manual-${theme}.png`, fullPage: true, animations: "disabled" });

    await manualButton.click();
    await page.waitForURL(appOrigin + "/purchasing/new");
    const receivingShop = page.getByLabel("Ship to", { exact: true });
    await receivingShop.locator("option:checked").filter({ hasText: "Orem" }).waitFor({ state: "attached" });
    assert.equal(await receivingShop.inputValue(), "2");
    await page.getByLabel("Supplier", { exact: true }).selectOption("1");
    assert.equal(await page.getByLabel('Payment Terms', { exact: true }).inputValue(), 'Net 30');
    assert.equal(await page.getByLabel('Payment Due In', { exact: true }).inputValue(), '30');
    await page.getByLabel('Payment Terms', { exact: true }).fill('Net 45');
    assert.equal(await page.getByLabel('Payment Due In', { exact: true }).inputValue(), '45');
    await page.getByLabel('Supplier', { exact: true }).selectOption('2');
    assert.equal(await page.getByLabel('Payment Terms', { exact: true }).inputValue(), 'Net 10');
    assert.equal(await page.getByLabel('Lead Time', { exact: true }).inputValue(), '6');
    await page.getByLabel('Supplier', { exact: true }).selectOption('1');
    await page.getByLabel("Scan or search for an item", { exact: true }).fill(component.sku);
    await page.getByRole("list", { name: "Matching items" }).getByRole("button", { name: /Bread flour/ }).click();
    assert.equal(await page.getByLabel(`Quantity for ${component.name}`).inputValue(), "4");
    await page.getByLabel('Lead Time', { exact: true }).fill('7');
    assert.equal(await page.getByLabel('Expected If Sent Today', { exact: true }).inputValue(), addDays(businessDate(),7));
    await page.getByLabel('Expected If Sent Today', { exact: true }).fill(addDays(businessDate(),9));
    assert.equal(await page.getByLabel('Lead Time', { exact: true }).inputValue(), '9');
    await page.getByRole('button', { name: 'Use Supplier Defaults', exact: true }).click();
    assert.equal(await page.getByLabel('Lead Time', { exact: true }).inputValue(), '3');
    await page.getByLabel('Payment Terms', { exact: true }).fill('Net 45');
    await page.getByLabel('Lead Time', { exact: true }).fill('7');
    await page.getByLabel('Payment Due In', { exact: true }).fill('-1');
    const writesBeforeValidation = writes.length;
    await page.getByRole('button', { name: 'Create draft', exact: true }).click();
    await page.getByText('Payment Due In must be a whole number from 0 to 3650 days.', { exact: true }).waitFor();
    assert.equal(writes.length, writesBeforeValidation);
    await page.getByLabel('Payment Due In', { exact: true }).fill('45');
    for (const width of [1440,390]) {
      await page.setViewportSize({ width, height: 1000 });
      assert.equal(await page.locator('body').evaluate(el => el.scrollWidth > innerWidth), false);
      await page.getByLabel('Payment Due In', { exact: true }).blur();
      const summaryCard = page.locator('section.gz-card').filter({ has: page.getByRole('heading', { name: 'Summary', exact: true }) });
      await summaryCard.screenshot({ path: `/private/tmp/glazed-po-summary-${width}-${theme}.png`, animations: 'disabled' });
      await page.screenshot({ path: `/private/tmp/glazed-po-terms-${width}-${theme}.png`, fullPage: true, animations: 'disabled' });
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.getByRole("button", { name: "Create draft", exact: true }).click();
    await page.waitForURL(appOrigin + "/purchasing/81");
    await page.getByRole("heading", { name: "PO-00081", exact: true }).waitFor();
    await page.getByRole("button", { name: "Send to supplier", exact: true }).waitFor();
    assert.deepEqual(writes.at(-1), {
      name: "create_purchase_order_with_terms",
      body: { p_supplier: 1, p_ship_to: 2, p_source: "manual", p_notes: null, p_terms: { terms_label: "Net 45", terms_days: 45, lead_time_days: 7 }, p_lines: [{ item_id: component.id, qty: 4, unit_cost: 1 }] },
    });

    await page.getByText('Net 45', { exact: true }).waitFor();
    await page.getByText('45 days from receipt', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Print', exact: true }).click();
    await page.waitForURL(appOrigin + '/purchasing/81/print');
    const printedTerms = page.locator('.stk-doc__meta');
    await printedTerms.waitFor();
    assert.ok((await printedTerms.innerText()).includes('Net 45'));
    assert.ok((await printedTerms.innerText()).includes(formatDate(addDays(businessDate(),7))));
    await page.goto(appOrigin + "/purchasing/replenish");
    await page.getByLabel("Planning horizon").selectOption("14");
    await allDrafted.waitFor();
    await suggestionsTable.getByText("Covered by draft", { exact: true }).waitFor();
    assert(await draftButton.isDisabled());
    assert(await manualButton.isEnabled());
    assert.equal(await emptySuggestions.count(), 0);
    await page.screenshot({ path: `/private/tmp/glazed-replenish-drafts-${theme}.png`, fullPage: true, animations: "disabled" });
    await allDrafted.getByRole("link", { name: "Purchasing", exact: true }).click();
    await page.waitForURL(appOrigin + "/purchasing");
    await page.getByRole("tab", { name: /^Draft/ }).click();
    await page.getByText("PO-00081", { exact: true }).waitFor();

    await page.goto(appOrigin + "/purchasing/replenish");
    await suggestionsTable.getByText(component.name).waitFor();
    assert.equal(await allDrafted.count(), 0);
    assert(await manualButton.isEnabled());
    await page.locator(".app-topbar").getByLabel("Location", { exact: true }).selectOption("1");
    await page.getByText(/receiving location · Provo/).waitFor();
    await suggestionsTable.getByText(component.name).waitFor();
    await suggestionsTable.getByRole("checkbox").uncheck();
    assert(await draftButton.isDisabled());
    await suggestionsTable.getByRole("checkbox").check();
    await page.screenshot({ path: `/private/tmp/glazed-replenish-results-${theme}.png`, fullPage: true, animations: "disabled" });

    // PO invalidation triggers a refetch with the previous suggestion rows in cache.
    failSuggestions = true;
    await draftButton.click();
    await page.getByRole("heading", { name: "Nothing to order", exact: true }).waitFor();
    assert.deepEqual(writes.at(-1), {
      name: "draft_purchasing_needs", body: { ...replenishArgs, p_location_id: 1, p_lines: [{ item_id: component.id, qty: 4, draft_qty: 0 }] },
    });
    await assertSuggestionsError();
    const requestedHorizons = new Set(suggestionReads.map((args) => args.p_horizon_days));
    assert.deepEqual(requestedHorizons, new Set([7, 3, 14]));
    for (const args of suggestionReads) {
      assert.deepEqual(args, { ...replenishArgs, p_location_id: args.p_location_id, p_horizon_days: args.p_horizon_days });
    }
    await page.goto(appOrigin+'/inventory/transfers');
    await page.getByText(/Historical internal move/).waitFor();
    assert(!/kitchen/i.test(await page.locator('body').innerText()));
    assert.deepEqual(errors,[]);
    console.log(`${theme}: three-shop production, per-shop ingredient checks, new shops, receiving and historical moves passed`);
    await context.close();
  }

  // A genuinely empty business can create its first shop without reopening owner setup.
  for (const role of ["owner", "admin", "manager"]) {
    for (const theme of ["light", "dark"]) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
      await context.addInitScript(({ user, theme }) => {
        localStorage.setItem("glazed-auth-v1", JSON.stringify({ access_token: "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMTExMTExMS0xMTExLTQxMTEtODExMS0xMTExMTExMTExMTEifQ.test", refresh_token: "test", expires_at: Math.floor(Date.now()/1000)+3600, token_type: "bearer", user }));
        localStorage.setItem("glazed.location:real:00000000-0000-4000-8000-000000000001", "999");
        localStorage.setItem("glazed.theme", theme);
      }, { user, theme });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      let rows = [];
      let saves = 0;
      await page.route("http://127.0.0.1:54321/**", async route => {
        const req = route.request();
        const name = new URL(req.url()).pathname.split("/").pop();
        let result = [];
        if (name === "list_business_memberships") result = [{ business_id: "00000000-0000-4000-8000-000000000001", name: "Glazed", slug: "glazed", role }];
      else if (name === "resolve_business") result = [{ business_id: "00000000-0000-4000-8000-000000000001", name: "Glazed", slug: "glazed" }];
      else if (name === "ensure_business_customer") result = {};
      else if (name === "profiles") result = { user_id: user.id, role, full_name: "Real owner", home_location_id: null, customer_id: null };
        else if (name === "user") result = user;
        else if (name === "locations") result = rows;
        else if (name === "app_settings") result = { id: 1, business_name: "Real business", default_tax_rate: .0725, ordering_cost_per_po: 45, holding_cost_rate_annual: .25, service_level_z: 1.65, usage_window_days: 90, review_period_days: 7, use_actual_lead_time: false, bake_buffer_pct: .08, day_old_markdown_pct: .5, score_w_ontime: .4, score_w_fill: .35, score_w_lead: .25, keep_threshold: 90, watch_threshold: 75, timezone: "America/Denver" };
        else if (name === "save_business_location") {
          const body = req.postDataJSON();
          assert.ok(role === "owner" || role === "admin");
          rows = [{ ...body.p_location, id: body.p_id ?? 10 }];
          saves++;
          result = 10;
        }
        return route.fulfill({ status: 200, json: result, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" } });
      });
      await page.goto(`${appOrigin}/settings`);
      await page.getByRole("heading", { name: "Settings", exact: true }).waitFor();
      await page.getByText("Add a location to start trading", { exact: true }).waitFor();
      assert.equal(await page.evaluate(() => localStorage.getItem("glazed.location:real:00000000-0000-4000-8000-000000000001")), null);
      if (role === "manager") {
        assert.equal(await page.getByRole("button", { name: "New location", exact: true }).count(), 0);
      } else {
        await page.getByRole("button", { name: "New location", exact: true }).click();
        const dialog = page.getByRole("dialog");
        await dialog.getByRole("button", { name: "Save location", exact: true }).click();
        await dialog.getByText("Enter a name up to 120 characters.").waitFor();
        assert.equal(saves, 0);
        await dialog.getByLabel(/^Code/).fill("REAL");
        await dialog.getByLabel(/^Name/).fill("Real shop");
        await dialog.getByLabel(/^Address/).fill("1 Real Street");
        await dialog.getByLabel("Opening time", { exact: true }).fill("06:00");
        await dialog.getByLabel("Closing time", { exact: true }).fill("18:00");
        await dialog.getByLabel("Sunday", { exact: true }).check();
        assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
        await page.screenshot({ animations: "disabled", path: `/private/tmp/glazed-location-dialog-${role}-${theme}.png`, fullPage: true });
        await dialog.getByRole("button", { name: "Save location", exact: true }).click();
        await page.getByRole("button", { name: "Edit Real shop", exact: true }).waitFor();
        assert.equal(saves, 1);
        assert.equal(rows[0].tax_rate, .0725);
        assert.deepEqual(rows[0].closed_weekdays, [0]);
        assert.equal(await page.getByLabel("Location", { exact: true }).inputValue(), "10");
        assert.equal(await page.getByText("Add a location to start trading", { exact: true }).count(), 0);
        await page.getByRole("button", { name: "Edit Real shop", exact: true }).click();
        await dialog.getByLabel(/^Name/).fill("Renamed shop");
        await dialog.getByLabel("Active location", { exact: true }).uncheck();
        await dialog.getByRole("button", { name: "Save location", exact: true }).click();
        await page.getByRole("button", { name: "Edit Renamed shop", exact: true }).waitFor();
        await page.getByText("Add a location to start trading", { exact: true }).waitFor();
        assert.equal(rows[0].is_active, false);
        assert.equal(saves, 2);
        assert.equal(await page.getByLabel("Location", { exact: true }).count(), 0);
        await page.screenshot({ animations: "disabled", path: `/private/tmp/glazed-location-${role}-${theme}.png`, fullPage: true });
      }
      await page.getByRole("link", { name: "Discount Codes", exact: true }).click();
      await page.getByRole("heading", { name: "Discount Codes", exact: true }).waitFor();
      await page.getByRole("button", { name: "Add Discount Code", exact: true }).click();
      await page.getByRole("dialog").getByLabel("Discount Code", { exact: false }).waitFor();
      await page.screenshot({ animations: "disabled", path: `/private/tmp/glazed-discount-editor-${role}-${theme}.png`, fullPage: true });
      await page.getByRole("button", { name: "Cancel", exact: true }).click();
      assert.deepEqual(errors, []);
      console.log(`${role} ${theme}: location setup and discount-management access passed`);
      await context.close();
    }
  }
  // One global login can create another business and switch between distinct roles.
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    await context.addInitScript(user => localStorage.setItem("glazed-auth-v1", JSON.stringify({ access_token: "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMTExMTExMS0xMTExLTQxMTEtODExMS0xMTExMTExMTExMTEifQ.test", refresh_token: "test", expires_at: Math.floor(Date.now()/1000)+3600, token_type: "bearer", user })), user);
    const original = { business_id: "00000000-0000-4000-8000-000000000001", name: "Original business", slug: "glazed", role: "cashier" };
    const created = { business_id: "00000000-0000-4000-8000-000000000002", name: "Second bakery and neighborhood kitchen with a deliberately long business name", slug: "second-bakery", role: "owner" };
    const memberships = [original];
    const creationRequests = [];
    const profileHeaders = [];
    const page = await context.newPage();
    await page.route("http://127.0.0.1:54321/**", async route => {
      const req = route.request(), url = new URL(req.url()), name = url.pathname.split("/").pop();
      if (req.method() === "OPTIONS") return route.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" } });
      const id = req.headers()["x-business-id"] || original.business_id;
      let result = [];
      if (name === "user") result = user;
      else if (name === "list_business_memberships") result = memberships;
      else if (name === "profiles") { profileHeaders.push(id); result = { user_id: user.id, business_id: id, role: id === created.business_id ? "owner" : "cashier", full_name: "Multi-business user", home_location_id: null, customer_id: null }; }
      else if (name === "locations") result = [{ id: 1, code: "MAIN", name: "Main neighborhood shop and central kitchen with a long location name", kind: "shop", is_active: true, address: "200 Main", tax_rate: 0.0725 }];
      else if (name === "dashboard_sales_today") result = {today:businessDate(), todayNet:0, lastWeekSoFar:0, lastWeekFullDay:0};
      else if (name === "dashboard_financials") result = {margin:null, previous_margin:null, inventory:0, previous_inventory:0};
      else if (name === "dashboard_orders") result = {open:0, total:0, catering:0, newThisWeek:0, dueSoon:0};
      else if (name === "dashboard_waste_week") result = {cost:0, pct:null, previous_pct:null};
      else if (name === "onboarding") { const input = req.postDataJSON(); creationRequests.push(input); memberships.push(created); result = created; }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(result) });
    });
    await page.goto(appOrigin + "/create-business");
    await page.getByLabel("Business name").fill(created.name);
    await page.getByLabel("First shop name").fill("Second shop");
    await page.getByLabel("Shop address").fill("200 Main St");
    for (const theme of ["light", "dark"]) {
      if ((await page.locator("html").getAttribute("data-theme")) !== theme) await page.getByRole("button", { name: `Switch to ${theme} theme` }).click();
      for (const size of ["desktop", "mobile"]) {
        await page.setViewportSize(size === "desktop" ? { width: 1440, height: 1000 } : { width: 390, height: 844 });
        await page.screenshot({ animations: "disabled", path: `/private/tmp/glazed-business-details-${size}-${theme}.png`, fullPage: true });
      }
    }
    await page.getByRole("button", { name: "Create business", exact: true }).click();
    await page.waitForURL(appOrigin + "/");
    await page.getByLabel("Business", { exact: true }).waitFor();
    assert.equal(await page.getByLabel("Business", { exact: true }).inputValue(), created.business_id);
    await page.getByLabel("Location", { exact: true }).waitFor();
    for (const theme of ["light", "dark"]) {
      if ((await page.locator("html").getAttribute("data-theme")) !== theme) await page.getByRole("button", { name: `Switch to ${theme} theme` }).click();
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 844 });
        const layout = await page.evaluate(() => ({ viewport: innerWidth, scroll: document.body.scrollWidth, fields: [...document.querySelectorAll('.app-topbar select')].map(el => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, width: r.width }; }) }));
        assert.equal(layout.fields.length, 2);
        assert.ok(layout.scroll <= layout.viewport, `Header overflows at ${width} in ${theme}`);
        assert.ok(layout.fields.every(field => field.width > 0 && field.left >= 0 && field.right <= layout.viewport));
        await page.screenshot({ animations: "disabled", path: `/private/tmp/glazed-business-header-${width}-${theme}.png`, fullPage: true });
      }
    }
    assert.equal(creationRequests.length, 1);
    assert.equal(creationRequests[0].action, "create");
    assert.ok(creationRequests[0].request_id);
    assert.equal(profileHeaders.at(-1), created.business_id);
    await page.getByLabel("Business", { exact: true }).selectOption(original.business_id);
    await page.waitForURL(appOrigin + "/pos");
    await page.getByLabel("Business", { exact: true }).waitFor();
    assert.equal(await page.getByLabel("Business", { exact: true }).inputValue(), original.business_id);
    assert.equal(profileHeaders.at(-1), original.business_id);
    assert.equal(await page.getByRole("link", { name: "People", exact: true }).count(), 0);
    assert.equal(await page.getByRole("link", { name: "Discount Codes", exact: true }).count(), 0);
    await page.goto(`${appOrigin}/discount-codes`);
    await page.waitForURL(appOrigin + "/pos");
    assert.equal(await page.getByRole("button", { name: "Add Discount Code", exact: true }).count(), 0);
    console.log("Existing account creates independent business, selects new owner context and switches back to cashier context");
    await context.close();
  }
} finally {
  await browser?.close();
  server.kill();
}

Warning: truncated output (original token count: 11844)
Total output lines: 280

# ERP Project (GSCM 401)

[**Open Glazed**](https://skywalkerlb.github.io/ERP-GSCM-401/) Â· [Publishing status](https://github.com/skywalkerlb/ERP-GSCM-401/actions/workflows/pages.yml)

> ## âš ï¸ Every AI must read this first, whatever the tool (Claude Code, Codex, Cursor, Copilot, Gemini, ChatGPTâ€¦)
> 1. **Before editing anything**, read this file **and** `PROGRESS.md` from start to finish.
> 2. **After every edit**, update `PROGRESS.md` every time, and update this file whenever how the project works or the user's preferences have changed.
> 3. **When the user corrects something**, apply the correction to the **whole project**, not just the spot they pointed at (see Â§9.3).
> 3a. **Before any change, also read `design-system/DESIGN_SYSTEM.md`.** All UI/UX follows the Glazed design system unless the user explicitly says otherwise.
> 4. The full protocol is in [Â§9 AI Working Protocol](#9-ai-working-protocol). It is the only complete copy of the rules. The other instruction files just point here.

---

## 1. What this file is

This file says **how the project works** and **how the user wants it built**. It is not a log: edit sections in place so they always describe the project as it is now. History goes in `PROGRESS.md`.

| File | Holds | Style |
|---|---|---|
| `README.md` (this file) | What the project is, how it works, conventions, **user preferences**, AI protocol | Edited in place; always current |
| `PROGRESS.md` | Current status, in-flight work, next steps, open questions, last 10 changes | Snapshot plus a short changelog; under 300 lines |
| `design-system/DESIGN_SYSTEM.md` (+ component READMEs) | The Glazed design system: rules every UI change must follow | Changes only when the user asks for a design-system change |
| `docs/progress-archive/YYYY-MM.md` | Older changelog entries moved out of PROGRESS.md | Append-only; search it only when you need history |
| `CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `.cursor/rules/`, `.github/copilot-instructions.md` | Short pointers that send each AI tool here | Never duplicate content in them |

## 2. Project overview

- **What:** **Glazed**, a donut-shop ERP built for the GSCM 401 final project and live demo. The instructor chooses the scenario; displayed numbers come from stored data.
- **Design:** Every screen follows the Glazed design system in `design-system/` (see Â§7 and `design-system/DESIGN_SYSTEM.md`).
- **Repo:** https://github.com/skywalkerlb/ERP-GSCM-401 (public, branch `main`). Pulls and pushes have no project hook prerequisites. To disable Git hooks in a checkout, run `git config --local core.hooksPath /dev/null`.
- **Goal:** Provide working sales, production, inventory, purchasing, reporting and finance workflows, with three demo features: forecast-driven bake planning, freshness/waste tracking and one-click replenishment.
- **Users:** Owner, admin, manager, cashier, baker and customer roles, with isolated demo accounts. Owners/admins configure real shops and kitchens in Settings; the public demo uses Provo, Orem, Lehi and Lindon sample locations.
- **Business settings:** 7.25% starting sales tax, editable by location. The final due date has not been recorded.

## 3. Tech stack

| Layer | Choice | Why |
|---|---|---|
| UI | **React + TypeScript** | Typed feature modules and shared UI components. |
| Build/dev | **Vite** | Fast local development and static production output. |
| Styling | Glazed `tokens.css` + `components.css` | Shared design tokens and `gz-` component classes. |
| Icons/charts | `lucide-react`, Recharts | Icons and data-backed charts using design-system tokens. |
| Data / backend | **Supabase** (Postgres, Auth, Realtime) | Transactional RPCs, row-level security and live invalidation. |
| Frontend hosting | **GitHub Pages** | GitHub Actions builds and publishes every push to main. |

Chosen 2026-11-09. The intended persistent Supabase backend is now `wzsbtfzettxpczgulibd`, as explicitly confirmed by the user on 2026-11-17. This project previously hosted the demo. Its promotion preserved records initially; the user-authorized 2026-11-19 cleanup removed sample business records and seeded identities, retaining genuine accounts and completed owner setup. The former persistent project `eaphbcbklbcadokfcewc` was permanently deleted with user authorization on 2026-11-19; its ID remains in reset-protection guards. The separate disposable demo backend is `wnsimxaopjqwiajbiina`; public demo access is enabled and verified against isolated sample data. Both protected IDs are centralized in `supabase/functions/_shared/protected-projects.mjs`. See `PROGRESS.md` for rollout status.

## 4. Run / build / test

Install dependencies and start the frontend:

    npm install
    npm run dev

Available frontend checks:

    npm run build
    npm run typecheck
    npm run lint:design
    npm run test:browser

`test:browser` starts an isolated Vite server on port 4174 (override with `ERP_BROWSER_PORT`) and mocks Supabase for repeatable UI checks. It covers both themes, MRP BOM/drivers, customer sign-in, per-shop inventory, pickup checkout/order confirmation, failed availability and removed cart items. It uses system Chromium when available; otherwise run `npx playwright install chromium` first. Real database behavior is covered separately by the rollback SQL suites.

The browser app reads `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from the root `.env.local`. `VITE_DEMO_SUPABASE_URL`, `VITE_DEMO_SUPABASE_ANON_KEY` and `VITE_DEMO_PASSWORD` enable the demo selector against a separate sandbox project. Demo and real sessions use separate storage. Never point demo settings at the persistent backend. Copy `.env.example` as a starting point; do not commit `.env.local`.

**Business registration:** `/create-business` accepts an email/password account (new or existing), business name and first shop name/address. No private code or verification email is required; hosted Confirm email remains disabled. Each business gets isolated memberships, roles, data and a shareable `/b/<slug>/shop` link. One account may own or work in multiple businesses; switch through the Business selector. Existing `/shop` links open the original business. Customer username accounts keep their existing login. People invitations add membership only to the selected business; global password recovery belongs to the account holder or trusted platform administration.

Deploy all ordered migrations and `people`/`onboarding` with gateway JWT checks disabled (both endpoints validate the caller), using the canonical `APP_URL`. Business registration starts disabled in `platform_settings.business_registration_enabled`; enable it through trusted SQL only after migration rehearsal, isolation checks and frontend deployment. Require private-only Realtime channels in both hosted projects before opening registration. Leave registration disabled in the demo, with `DEMO_MODE=true` on both demo functions. Auth callback allowlists must cover the canonical invitation `?business_id=<UUID>` and recovery `?business=<slug>` URLs, in addition to existing callback paths. Never put server keys in `VITE_` settings. The persistent project has 53 migrations and the public demo has 52, both through `20261202000020_purchasing_read_performance`. The finance-only `20261202000013_sales_summary_direct_cost_periods` remains applied only to the persistent project. Optional shop production is default-off for businesses that have not enabled it. Private-only Realtime is enabled in both projects, and registration is enabled only on the real backend. Private pre-migration backups and preservation proofs are retained in ignored `.env.tenancy-backups/20261119-multibusiness/`. Staff invitations still need working SMTP.

**Data refresh:** Staff ledger history, reconciliation, trial balance and fixed-range P&L use private business events while connected and recover missed updates on reconnect. Visible screens poll every 30 seconds for time-dependent stock and other reads without full event coverage. A read that fails with a statement or gateway timeout backs off to 2 minutes, then 5 minutes after repeated timeouts, and skips focus refetches until it succeeds, so an overloaded database is not re-sent the same failing query. Avoid heavy ad-hoc diagnostics (repeated `EXPLAIN ANALYZE`, long Studio queries) against the Nano production instance during business hours; rehearse against the demo or a restored copy. Account access is rechecked on focus, access events and its own 30-second timer.

**Automatic publishing:** `.github/workflows/pages.yml` runs tests, builds with Node 24 and publishes `dist/` whenever main changes. Pages is enabled with **Source: GitHub Actions** (completed 2026-11-17); future pushes to main publish automatically. The workflow reads two required and three optional Actions secrets: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_DEMO_SUPABASE_URL`, `VITE_DEMO_SUPABASE_ANON_KEY`, `VITE_DEMO_PASSWORD` (all five configured; demo points only to the separate disposable backend). These are frontend/demo settings only; never add service-role keys or database passwords to the build. Failed builds leave the previous site published. The workflow sets the repository base path automatically; local development stays at `/`. A custom `404.html` loads the app for refreshed/deep links; those direct nested HTTP requests return 404 while the application renders normally.

The deterministic 210-day seed and database verification scripts live under `scripts/seed/`:

    cd scripts/seed
    npm install
    npm run simulate
    npm run seed
    npm run demo:prep
    npm run check

`npm run seed` resets business data before replaying history, so run it only against a confirmed disposable database; never reset the intended backend as part of routine deployment. Reset seeds enforce `DEMO_PROJECT_REF` and require a matching separate hosted demo connection. Database commands need `DATABASE_URL` or a linked Supabase project plus `SUPABASE_DB_PASSWORD` in `.env.local`. Demo-user creation also needs `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `DEMO_PASSWORD`. Keep credentials out of docs, source control and browser code.

## 5. Architecture & folder map

Update this map when a top-level folder is added, renamed or removed.

- `README.md`, `PROGRESS.md`: stable project guide, preferences and current handoff.
- `CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `.claude/`, `.codex/`, `.cursor/`, `.github/`: pointers and hooks for AI tools.
- `design-system/`: Glazed tokens, components and UI guidance.
- `docs/ARCHITECTURE.md`: approved ERP build contract.
- `public/`: static frontend assets.
- `src/app/`: routes, authentication, app shell and access rules.
- `src/components/`, `src/hooks/`, `src/lib/`: shared UI and application helpers.
- `src/features/`: dashboard, selling, stock, buying, production, reporting and settings modules.
- `src/styles/`, `src/types/`: global styles and domain types.
- `supabase/migrations/`, `supabase/functions/`, `supabase/bootstrap-owner.sql`, `supabase/CONTRACT.md`: database schema, RPCs, RLS and reporting contract.
- `scripts/ai-guard/`, `scripts/seed/`, `scripts/demo/`, `scripts/verify/`: shared AI guard, deterministic demo-data simulation and database checks.
- `scripts/check-design.sh`: design-system lint for app code.
- `.github/workflows/pages.yml`: automatic public frontend build and deployment on pushes to main.
- `.ai-state/`: ignored per-session state used by the AI edit guard.
- `.githooks/pre-commit`: optional advisory design lint and PROGRESS reminder; always allows commits.
- `docs/progress-archive/`: older changelog entries moved out of PROGRESS.md.

## 6. ERP domain model

**Staff modules:** POS, sales and orders, returns, demand forecast and bake plan, production, freshness and waste, inventory and transfers, adjustments, receiving, labels, purchasing and auto-replenish, supplier scorecard, MRP, dashboard, reports, finance, items/BOM, customers and settings. The customer portal is at `/shop` in the app, under `/ERP-GSCM-401/` on GitHub Pages.

**Material requirements planning:** `/mrp` shows four weekly buckets from today using outstanding quantities on confirmed (`placed`) sales orders. Single-level recipe/kit quantities produce component requirements; company-wide stock and unreceived, uncancelled quantities on sent POs offset them in expected-date order. A receipt later in a week cannot hide an earlier shortage. Suggestions round up to supplier packs; the order-by date is the first shortage date minus the component item's lead time in calendar days. Projected stock carries forward. The page also lists each active parent BOM, quantities per unit and component lead times, with a warning below five parents; the seed catalog supplies nine parents. Manage recipes and lead times in Items. Production consumes components when a batch starts. Ordinary kits consume their BOM at checkout/fulfillment; manufactured kits sell from finished stock. MRP derives manufactured-kit component requirements from planned production orders rather than kit sales, and excludes started orders whose components were already issued. Missing recipes block production starts and kit sales. Forecast is optional; creating POs requires confirmed-demand mode. Planned purchases are generated automatically from shortages; they are not entered by hand. The page distinguishes no confirmed demand, no purchasable component demand and demand already covered by supply, explains disabled creation, and links to New Sales Order and Manual Purchase Order. Receiving settings must load and an active receiving shop (or central kitchen) must exist before creating drafts. Successful staff sales, order creation/fulfillment/cancellation and returns invalidate the material plan locally, including weekly results and demand drivers, without waiting for Realtime or polling. Remote stock, order, recipe and forecast events also refresh it. While a donut order remains placed, inspect Gross requirements even when ingredients cover it and no purchase is suggested. Fulfillment removes that order from future demand; finished-donut stock is issued then, with ingredients already issued during production.

Run `node scripts/verify/mrp_browser.mjs` for focused MRP sales-order lifecycle, empty-state, source navigation, receiving-mode and draft-action checks in both themes under the Pages base path. This uses local mocked APIs and never writes business data.
**Customer product photos:** Owners, admins and managers upload or replace a product photo in Items â†’ Details. JPEG, PNG and WebP images up to 5 MB are stored in the public `product-images` bucket; object paths and upload permissions are checked against the manager's business membership and item. Customers see the photo in the shop catalog and cart, or a â€œPhoto coming soonâ€ placeholder when no image is set. Use the product owner's actual images.

MRP checks after installing root and `scripts/seed` dependencies:

    scripts/seed/node_modules/.bin/tsx --test scripts/verify/mrp.test.ts
    psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/verify/mrp_planning.sql
    psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/verify/bom_consumption.sql
    psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/verify/production_kits.sql

Run the SQL suites against a migrated disposable test database; their fixtures and postings roll back. The three MRP/customer migrations `20261116000101..103` follow username migration `20261116000001`; the user confirmed applying them successfully to the former persistent backend; promotion also applies them to the selected real backend. New installations apply all migrations in order. No reset or replay is needed.

**Team 8 shop operations:** Team 8 uses Provo, Orem and Salt Lake as shops that also receive ingredients and produce their own batches. Per-shop bake plans create production orders at each shop without automatic transfers. Additional shops are allowed; separate kitchens are blocked for this business. Other businesses retain their configured locations and production workflows. The scoped administrative merger preserves inventory, accounting and historical links.

**Team 8 inventory snapshot:** The 2026-12-02 simulated count represents stock after the morning rush. Provo is out of Cookies and Cream, Orem is out of Blueberry, and Salt Lake is out of Apple Fritter. Apples, blueberries and sprinkles are below their reorder points and qualify for Auto-replenish. The three cycle counts use standard inventory accounting. Private before-and-after proofs are retained in `.env.tenancy-backups/20261202-team8-inventory/`.

**Auto-replenish:** Uses fresh stock at the producing shop or kitchen. Saved production shortages and current reorder needs are preselected. Draft bake plans, confirmed sales and projected low stock are optional. Buyers can review contributing orders, timely receipts and draft coverage before selecting supplier packs. Draft purchase orders receive at the selected shop in shop-production mode or the active kitchen in central-kitchen mode. **New purchase order** opens the manual draft form, which defaults to the selected shop in shop-production mode. When suggestions load successfully, the page explains when no items qualify or when all suggested items are already on drafts.

**Point of sale:** Staff with checkout access can mark the current sale as sales tax exempt and enter a reason or reference. The receipt shows zero tax and the exemption label. The staff receipt view also shows the saved reason. Each new sale starts taxable at its shop's rate. Returns use the original tax collected, and exchange purchases use the current shop rate.

**Camera scanning:** Center a single Code 128 barcode in the guide and move closer until it fills most of the guide. The scanner checks the pixels inside the guide and confirms the same code across consecutive camera frames. In continuous receiving, move the label away before scanning the same code again. Item labels can encode either a SKU or a saved barcode.

**Stock availability:** POS protects fresh stock committed to confirmed orders at the selected shop. Ordinary kits use shared fresh components. Manufactured kits use finished units. Day-old finished donuts are available separately at POS. Future pickup and catering orders can still exceed current stock and feed planning. Fulfillment requires enough fresh stock for the whole order. Apply `20261202000012_pos_exemption_checkout_stock.sql` before publishing the updated frontend. Run `scripts/verify/pos_exemption_stock.sql` against a migrated disposable database.

**Production orders:** An active manufactured item with a BOM can be scheduled at an active shop or kitchen. Starting issues its components; completion receives good units at the issued cost per unit started and expenses the scrap share. Scrap and rework require reasons; rework is included in good output. The production report selects all orders by creation date and shows completed-order quality metrics by item, avoiding sums across unlike units.

**Finance:** The P&L includes purchased inventory and waste in cost of sales, plus separately classified direct production labor and packaging. Payroll, rent, utilities, insurance, card processing and shop supplies are operating expenses. The Sales report gross-profit calculation includes the same direct production labor and packaging, including periods with direct costs and no sales or returns. Team 8's historical operating-cost scripts model paid expenses against cash. Its simulated supplier bills follow 30-day terms and are paid by ACH within five days after due; the separate catch-up script settles overdue bills while leaving not-yet-due bills open. The June 1 through November 30, 2026 estimated expenses and the December 1 overdue-bill catch-up are posted on the persistent project for Glazed Team 8 only. The payments are simulated ledger entries. A private preflight backup and verification proofs are retained in ignored `.env.tenancy-backups/20261201-team8-finance/`. Real businesses should record measured costs and payments through Finance.

**Purchase-order terms:** The New purchase order Summary lets managers edit Payment Terms, Payment Due In, Lead Time and Expected If Sent Today. Values are saved per PO; supplier defaults remain unchanged. Unchanged lead settings retain per-item quotes; editing the date adjusts the PO lead time, and sending establishes the actual expected date. Receipt bills use the saved payment days, while details and printouts retain the saved terms. Migration `20261202000014_purchase_order_terms` is deployed to both backends.

**Team 8 supplier catalog and simulated history:** Ten active user-named suppliers cover all 22 purchased ingredients/drinks (mapping in §8.5), including Eggs at Smith's Shop. The two old simulated suppliers remain inactive; the unused Flour Supplier was deleted. The authorized June-November 2026 history rebuild reallocated 942 imported mixed-vendor purchases into 5,181 supplier-specific POs, receipts and bills with traceable source IDs. Received quantities/values, stock, current cash/AP balances and receipt/P&L posting dates/totals are preserved. Ordered quantities include explicitly cancelled shortages; quoted/actual lead times and payment timing vary. All ten suppliers have fictional contacts using reserved .example emails and 555-01xx phone numbers; notes label the simulation. Supplier/item quotes are 1–5 days and terms 15/30/45 days. Scorecards continue using their rolling 180-day sent-PO cohort. Genuine/manual orders and the Webb/Spiced replenishment drafts remain unchanged. Private full backups, committing ID maps and reconciliation proofs are in ignored `.env.supplier-history-backups/20261202/`; earlier supplier backups remain in `.env.supplier-backups/`. The applied guarded source is `scripts/admin/team8-supplier-history.sql` (June-October monthly, November in two bounded halves). Do not replay it or use the older import/finance rollback/planning scripts without reviewing the new document mapping. The pending demand-based reorder proposal still needs rebasing; stored reorder points were not changed.

**Supplier codes:** Saving a new supplier assigns a business-specific code such as `SUP-00001`. The code appears on the supplier detail page and is read-only when editing. Existing codes are preserved. Apply `20261202000011_supplier_codes.sql` before publishing the supplier form. Run `scripts/verify/supplier_codes.sql` against a migrated disposable database using the rollback-test command above.

**Locations and roles:** Owner/admin location settings create and edit shops/kitchens, hours, closed weekdays and active status. Deactivation retains history; staff assignment stays in People. The app uses owner, admin, manager, cashier, baker and customer roles. Owner, admin and manager manage accounts below their own level across all shops. Only the owner grants admin; admins grant manager/cashier/baker/customer; managers grant cashier/baker/customer. Self-changes and changes to peers or superiors are forbidden. Starting sales tax is 7.25% and can be edited by location.


Shop units and formats follow the design system: quantities in dozens/trays ("14 dozen"), money as "$342.75", dates as "Nov 9, 2026", pickup times as "9:00 AM", and order numbers like ORD-00481 in mono.

The approved schema, RPCs, reporting views, seed model and security decisions are documented in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [supabase/CONTRACT.md](supabase/CONTRACT.md). Inventory uses a transaction ledger and weighted-average cost; business actions go through transactional RPCs; accounting uses a double-entry GL-lite journal; forecast, reorder, supplier and production reporting are database-backed.

**Customer-facing ERP:** customers create accounts at `/shop/signup` and sign in at `/shop/login`. Signup shows email and password validation on the corresponding fields. If the account is created and shop access fails to load, Retry shop access uses the active session. The `/shop` catalog shows available quantities separately for each active shop, using fresh stock after confirmed-order reservations, including components shared by kits. Customers choose their pickup shop (with address), day and time in the cart, then track or cancel their own orders in My orders. Checkout preserves the cart on availability failures and blocks missing/deactivated items instead of silently dropping them. The server validates active pickup locations, Denver opening hours/closed days, future dates within 60 days and at most 500 units per item across duplicate lines. Future orders may exceed today's stock and become confirmed demand for MRP; estimates do not guarantee availability of an entire larger order. Inventory moves only on fulfillment. Customers cannot see staff costs or another customer's orders. Run `scripts/verify/customer_portal.sql` with the same rollback-test command above to verify signup roles, inventory locations, allocations, pickup validation, ownership and MRP integration.

## 7. Conventions

**UI: the Glazed design system is mandatory** (unless the user explicitly says otherwise for a specific change; see Â§8.1).
- Load `design-system/tokens.css` and then `design-system/components/components.css` once at the app root. Set `data-theme="light"` or `"dark"` on `<html>`.
- Every color, space, radius, shadow, font and size is a `var(--token)`. No raw hex, rgb or px values (0â€“2px hairlines and …1844 tokens truncated…te link prominently in the GitHub README. Keep Supabase for authentication/data; repository-path links and Auth redirects must work (replaces Vercel hosting). Scope: frontend hosting, publishing and related URLs. Source: 2026-11-16, "the front end is hosted on github instead of vercel ... when i push to github anyone can view it".
- **Keep shared values centralized** (tokens, constants, components) so a single change applies project-wide. Scope: all code. Source: 2026-11-09, the user wants changes "implemented across the whole project".

## 8. User Preferences & Design Rules

> **Curated, not append-only.** This is the most important section for serving the user well.
> - Bullet format: `- **Rule** (imperative). Scope: <where it applies>. Source: YYYY-MM-DD, "<user's words if useful>".`
> - When the user changes their mind, **rewrite the existing bullet** and add `(replaces: …)`. Never leave two rules that contradict each other.
> - Merge duplicates. Keep the section at about 60 bullets or fewer.
> - Before building anything, re-read the rules whose scope covers it.

### 8.1 Visual design / UI
- **Keep sidebar labels readable without overlap.** Navigation groups must scroll rather than compress on short windows, and long labels must wrap inside their own rows. Scope: shared staff sidebar, desktop and mobile drawer, both themes. Source: 2026-11-11, "the side bar overlaps with that text".
- **Every UI/UX change uses the Glazed design system** (`design-system/`). Follow it unless the user explicitly says otherwise for that specific change. Scope: all screens, components, styles, charts, emails. Source: 2026-11-09, "all edits should follow the design system unless specifically specified otherwise".
- **Read `design-system/DESIGN_SYSTEM.md` before making any change, and keep it in mind** so design updates stay consistent. Scope: every agent, every session. Source: 2026-11-09.
- **Tokens only, Glazed components only, both themes, one candy-pink primary button per view (chocolate text), fixed status colors (mint/lilac/butter/cherry/cocoa/neutral), sentence case, no emoji or exclamation marks.** The full list is in DESIGN_SYSTEM.md > Rules for AI agents. Scope: all UI. Source: 2026-11-09 (design system).
- **Design changes go through the system.** When the user changes a look, update the token or shared component so it applies everywhere. A one-off happens only when the user explicitly asks for one. Scope: all design corrections. Source: 2026-11-09.
- **The official logo is the design system's "Glazed" wordmark (Fredoka 600) with the pink donut ring mark.** Use it everywhere the brand appears (sidebar, login, favicon, exports), and don't replace or restyle it without asking. The navigation wordmark reads "Glazed" without an exclamation point (replaces: the 2026-11-10 sidebar punctuation exception). Source: 2026-11-30, "remove the exclamation point after glazed in the navigation bar at the top left". Scope: all branding. Source: 2026-11-09, "that logo in the design system is great".

**Design exceptions** (approved one-offs that break the design system; each is also marked `ds-exception:` in code):
| Date | File / place | What | User's words |
|---|---|---|---|
| 2026-12-01 | PO Summary and saved order terms | Title Case new field names follow the existing naming preference; marked in source. | "Update names with capitals always" |
| 2026-12-01 | Item editor product photo section and actions | Title Case Product Photo, Upload Photo, Replace Photo and Uploading Photo; marked `ds-exception:` in source. | "Update names with capitals always" |
| 2026-11-30 | Discount management page/sidebar and POS discount control names | Title Case UI names, including Discount Codes, Manual Discount Override, Discount Code, Discount Type, Percent Off and Dollars Off; marked `ds-exception:` in POS source. | "Update names with capitals always" |
| 2026-11-30 | Supplier scorecard/detail metric names | Title Case Average Actual Lead Time, Fill Rate and On-Time Orders; marked `ds-exception:` in source. | "Update names with capitals always" |
| 2026-11-30 | PO Receipt history quantity column | Exact heading “QTY Recieved”; marked `ds-exception:` in source. | "Please name it QTY Recieved" |
| 2026-11-16 | Barcode Labels page title/breadcrumb, sidebar and item editor hint | Capitalize Labels in this page name instead of sentence case; marked `ds-exception:` in source. | "on the barcode labels page, can you capitalize the L on labels" |

- **Keep login concise: sign-in fields, compact Create a business and Customer signup links, and an expandable Try the demo section.** Remove explanatory marketing/invitation paragraphs. Customer signup accepts email or username with a password without email verification; preserve email logins. Within each business, owner grants admin/manager/cashier/baker/customer, admin grants manager/cashier/baker/customer, and manager grants cashier/baker/customer. Manage only lower-level accounts, never self/peers/superiors. Demo entry requires no credentials or registration; invitations remain simulated. Scope: authentication, permissions and demo. Source: 2026-11-19, "more clean and not so cluttered with words"; approved compact-links layout (replaces always-visible demo selector and verbose login guidance).

### 8.2 Wording & content
- **Show a fifth Average Actual Lead Time box on the overall supplier scorecard and each supplier page.** Use database PO/receipt data, averaging sent-to-first-receipt calendar days for qualifying received/closed POs sent in the rolling 180-day window; show that window and average quoted PO lead time beneath. Overall averages weight each PO equally across active suppliers, excluding unreceived POs from actual lead time. Scope: supplier scorecard and detail. Source: 2026-11-30, user request.
- **Keep the Suppliers title free of the “Who you buy from…” subtitle.** On its score chart, show fixed horizontal reference lines at 75 labeled Watch and 90 labeled Excellent. On supplier details, show the same rolling 180-day sent-PO window beside Units Received vs Ordered and On-Time Orders; include only received/closed POs, matching v_supplier_scorecard. Scope: Suppliers list, scorecard and supplier detail metrics. Source: 2026-11-30, user request.
- **Use Title Case for new UI names and labels**, including Manual Discount Override, Discount Codes, Fill Rate and On-Time Orders; explanatory sentences retain sentence case. Scope: new/updated UI names. Source: 2026-11-30, “Update names with capitals always”.
- **Show the quantity received on each PO receipt as “QTY Recieved”.** Preserve this exact spelling. Sum that receipt’s quantities instead of showing the PO cumulative quantity or the line count. Scope: PO Receipt history. Source: 2026-11-30, user request.
- **Write the page name as "Barcode Labels".** Scope: this page's heading, browser title, breadcrumb, sidebar entry and references elsewhere in the app; exception to sentence case for this page name only. Source: 2026-11-16, "on the barcode labels page, can you capitalize the L on labels".

### 8.3 Code & architecture
- **Host the public frontend on GitHub Pages and publish every push to main automatically.** Put a clickable live-site link prominently in the GitHub README. Keep Supabase for authentication/data; repository-path links and Auth redirects must work (replaces Vercel hosting). Scope: frontend hosting, publishing and related URLs. Source: 2026-11-16, "the front end is hosted on github instead of vercel ... when i push to github anyone can view it".

### 8.4 Workflow / process
- **Finish feature work and validation before publishing the requested release.** Exclude unfinished concurrent work. Scope: deployment after a task. Source: 2026-11-19, "until you are done with your previous task then deploy".
- **Allow GitHub pulls and fetches without project hook prerequisites or changelog reminders.** Synchronizing upstream history alone is not an authored edit; commands that also edit files and manual conflict resolutions still follow the normal checks. Sandbox permissions and Git conflict protection still apply. Scope: all AI tool hooks. Source: 2026-11-16, "make sure pulling from github is not blocked by any hooks".
- **Every AI reads README.md and PROGRESS.md before editing, and updates them after every edit.** Scope: every session, every tool. Source: 2026-11-09.
- **Treat a correction as a project-wide rule, not a one-off fix.** When the user asks to change something an AI just made, apply it everywhere it's relevant and record it here. Scope: all corrections (design, wording, code). Source: 2026-11-09.
- **The user works with several AI tools** (Claude Code, Codex, Cursor, Copilot, Gemini). Keep the docs tool-neutral. Scope: all docs. Source: 2026-11-09.
- **Plan first, ask clarifying questions, and use subagents for larger tasks** when the tool supports it. Scope: non-trivial work. Source: 2026-11-09, the user asked for plan mode, fan-out subagents, and questions.

- **The read-first / update-after rules must be enforced, not just suggested,** for every AI tool. Keep the AI edit hooks in Â§9.5 working. Git synchronization is exempt: pulls and pushes must not require documentation reads or updates, and Git checks are advisory. Scope: all tools, all sessions. Source: 2026-11-16, user requested unblocked GitHub pulls/pushes (replaces mandatory blocking Git checks); original read/update preference from 2026-11-09.

- **Use Chris Shipp as the commit author and his GitHub noreply address** (`276119029+chrisshipp19-web@users.noreply.github.com`) for commits made for Chris. Verify identity against the connected account rather than copying another contributor's identity from history; never expose personal or work email. Scope: all commits for Chris (replaces: incorrectly identifying Chris as Mason Briggs). Source: 2026-11-11, "no i am Chris Shipp".

### 8.5 ERP / domain
- **Populate six months of believable, explicitly simulated history for all ten Team 8 suppliers.** Include varying quoted/actual lead times, fill rates, on-time delivery, bills/payments and fictional contacts. Reuse and split the existing June-November 2026 simulated purchases rather than duplicating stock or balances; preserve other businesses and genuine/manual orders. Scope: Glazed Team 8 simulation only. Source: 2026-12-02, "insert believable data for purchase orders for the last 6 months for all the suppliers".
- **Read only the barcode centered in the visible camera guide.** Require a stable Code 128 reading before opening an item, adding it to a workflow, or finding a receipt. Count a held label once in continuous receiving. Scope: all in-app camera scanning. Source: 2026-12-02, reported wrong items and approved scanner fix.
- **Use the ten user-named Team 8 suppliers and their assigned items.** Mill Company: flour; Best Donuts Co.: frosting/glaze; Wright Family Farm: honey/honeycomb; Udderly Good Milk Farm Co.: milk, all three bottled milks and butter; Smith's Shop: oil/yeast/eggs; Oreo Co.: Oreos; Spiced Incorp.: cinnamon/salt/spice mix/sprinkles; Guam Cane Sugar: sugar; Monsters Inc.: White Monster; Webb Family Farm: apples/blueberries. Replace supplier links throughout purchasing and planning; the subsequently authorized simulation rebuild may reallocate imported history while preserving received quantities and financial balances. Preserve genuine/manual documents. Eggs was added to Smith's Shop by explicit follow-up on 2026-12-02. Scope: Glazed Team 8 only. Source: 2026-12-02, user supplier list and "please delete other suppliers".
- **Allow PO-specific terms and delivery planning during creation.** Make Payment Terms, Payment Due In, Lead Time and Expected If Sent Today editable in the Summary box. Save values on the PO and use saved terms for bill due dates; preserve supplier defaults. The estimated date adjusts lead time and shifts with the actual send date. Scope: manual purchase orders. Source: 2026-12-01, user request.
- **Base ingredient reorder points on past demand and configure supplier/item lead times.** Use zero-filled daily net sales plus recipe component demand over the business usage window; retain supplier-specific and item-specific planning values. Distinguish measured receipt history from planning estimates. Scope: Team 8 ingredient planning. Source: 2026-12-01, user request.
- **Apply sales tax exemptions per POS sale with a required reason or reference.** Any staff member with checkout access can apply one. Source: 2026-12-01, approved POS tax and stockout plan.
- **Protect fresh stock committed to confirmed orders from POS sales.** Include shared kit components and keep future pickup and catering bookings available when current stock is short. Source: 2026-12-01, approved POS tax and stockout plan.
- **Automatically assign numbered codes to new suppliers.** Use `SUP-` and a number padded to at least five digits within each business. Preserve existing codes and show codes as read-only when editing. Scope: supplier creation and editing. Source: 2026-12-01, approved numbered-code plan.
- **Refresh material plans immediately after successful sales-order changes.** Update weekly requirements and demand drivers locally for create, fulfill and cancel, even if Realtime is disconnected. Explain that fulfilled demand leaves the plan and purchases appear only for uncovered requirements. Scope: staff sales/order/return mutations and Material planning. Source: 2026-12-01, â€œwhen I start a sales order, nothing changes ... when I fulfill the order, nothing changesâ€.
- **Explain how material plans start and why creation is unavailable.** Planned orders come from uncovered component requirements; provide sales-order and manual-purchase entry points and distinguish missing demand from supply-covered demand. Scope: Material planning. Source: 2026-12-01, user could not add planned orders and found the Create POs action greyed out in Glazed Team 8.
- **Offer manual purchase order creation from Auto-replenish.** Keep the action available when no suggestions qualify and direct staff to existing drafts when those drafts cover every suggestion. Scope: Auto-replenish. Source: 2026-12-01, approved manual ordering option.
- **POS discounts:** Label manual entry â€œManual Discount Overrideâ€ and provide a separate verified â€œDiscount Codeâ€ field. Employee Discount: `EMPGlazed` = 20%; Black Friday: `BLKFRI25` = 25%; National Donut Day: `DonutDay10` = 10%. Scope: POS. Source: 2026-11-30, user request. Codes ignore case/outer spaces, have no date restrictions, and replace manual discounts rather than stacking. Owners, admins and managers manage business-specific codes on **Discount Codes**, directly below **Barcode Labels** in the sidebar; they can add, edit and deactivate codes. POS verifies active codes against the database and revalidates at posting. Source addition: 2026-11-30, â€œadd a spot on the owner and managers side to add discount codesâ€.
- **Accept email addresses or regular usernames for customer signup.** Preserve existing accounts, immediate sign-in and customer-only access. Scope: account creation and sign-in. Source: 2026-11-30, approved email-as-username plan.
- **Start the permanent business without sample master data or transactions, preserving genuine accounts and completed owner setup.** Keep sample data only in the separate public demo. Owner/admin location settings must support real shop setup. One-time reviewed cleanup is authorized; routine demo/reset guards remain enforced. Source: 2026-11-19, approved clean-business plan.
- **Allow independent business creation from login using email/password without a setup code or email verification.** Each creator owns an isolated business; one login may have different roles in multiple businesses. Use shareable business shop links, preserve legacy shop links, existing accounts and separate demo access. Scope: registration, tenancy, roles and customer shops (replaces installation-wide first-owner setup). Source: 2026-11-19, approved multi-business plan.
- **Use Supabase project `wzsbtfzettxpczgulibd` as the real persistent backend.** Never use it for public demo access, reset/replay seeds or demo preparation. Former backend `eaphbcbklbcadokfcewc` was permanently retired/deleted with explicit authorization on 2026-11-19; keep its ID in reset-protection guards (replaces: retain paused former backend). Public demo uses only separate disposable project `wnsimxaopjqwiajbiina`. Scope: frontend/build secrets, Supabase link, functions, seeds, tests and deployment docs. Source: 2026-11-17, "yes, make that the real backend"; 2026-11-19, approved retirement plan and "Implement the plan.".

- **Use shop-based production for Glazed Team 8.** Consolidate all kitchen inventory and history into Provo, Orem and Salt Lake; show only those three locations across Team 8 workflows. Preserve the 30 donuts per flavor per shop, all financial totals and historical audit records. Permit additional shops when necessary. Do not consolidate other businesses or the public demo. Scope: Team 8 operations, location settings and history. Source: 2026-12-01, â€œjust glazed team 8â€, â€œmerge themâ€, â€œallow if necessaryâ€ (replaces separate city kitchens for Team 8).
- **Add current finished-donut stock for Team 8.** One-time addition of 30 of each of the seven flavors at Provo, Orem and Salt Lake (630 total), using recipe-backed production and transfers. Retain the historical end-of-day closeout; history verification must not require todayâ€™s donut balance to stay zero. Scope: Team 8 current inventory. Source: 2026-12-01, â€œadd donuts to our inventory as well? Maybe 30 per flavor at each location?â€.
- **Use a varied after-rush inventory snapshot for the one-time Team 8 count.** Include different shop-level sellouts and company-wide ingredient shortages. Scope: the 2026-12-02 Team 8 inventory update only. Source: 2026-12-02, approved after-rush inventory plan.
- **Populate Team 8 with the explicitly authorized simulation exception.** Import estimated ingredients, seven named donuts and four packaged drinks plus June 1â€“November 30, 2026 simulated history into Glazed Team 8 only. Provo, Orem and Salt Lake each sell 700 individual donuts plus 100 drinks per open day, Mondayâ€“Saturday 6 AMâ€“2 PM America/Denver; street addresses stay blank. Team 8 now produces at its shops; all previous city-kitchen inventory and history are consolidated into the matching shops (replaces the initial kitchen workaround). Preserve other businesses and demo/reset protections. Source: 2026-11-30, approved plan and â€œImplement the planâ€ (exception to the initial empty-business/sample-data preference above).
- **Use explicitly labeled, paid estimates for missing costs in Team 8's simulated history.** Model total payroll at 37.5% of sales, split evenly between direct production labor and retail payroll; donut packaging at $0.10 each; card processing at 2.9% plus $0.30 per ticket; and monthly shop estimates of rent ($4,300 Provo, $3,600 Orem, $4,000 Salt Lake), utilities ($350/$300/$400), insurance ($350 each) and supplies ($250 each). Post these as paid expenses against cash. Simulated supplier bills use their 30-day terms and are paid by ACH five days after due; a catch-up pays overdue balances while leaving not-yet-due bills open. Replace estimates with measured records when available. Scope: Team 8 simulation only; never apply to other businesses or the public demo. Source: 2026-12-01, â€œadd each of the other costs associated with running the business,â€ plus the request to address overdue bills.

---

## 9. AI Working Protocol

### 9.1 Before you edit
1. Read `README.md`, `PROGRESS.md` and `design-system/DESIGN_SYSTEM.md`, all of each. For UI work, also read `design-system/components/<Name>/README.md` for every component you'll use, and look at the reference PNGs.
2. Check **In-flight Work** and **Open Questions** in PROGRESS.md. If your task conflicts with in-flight work, ask the user.
3. Re-read the Â§8 preference rules that apply to what you're about to build.

### 9.2 After every edit (before you finish your turn)
1. **Add a changelog entry** at the top of *Recent Changes* in `PROGRESS.md`, using the template there. Every field is required; write "None" or "N/A" when one doesn't apply.
2. **Rewrite** PROGRESS.md's *Current Status*, *In-flight Work*, *Next Steps*, and *Open Questions* so they're accurate. These are snapshots, not logs.
3. **Update README.md** when anything here changed: stack, commands, folder map, domain model, conventions, or **preferences (Â§8)**.
4. **Size limits for PROGRESS.md:** at most 10 changelog entries and 300 lines. When a new entry would make 11, move the oldest entry, unchanged, to `docs/progress-archive/YYYY-MM.md` (using the month of that entry) and list the file in the Archive index. Keep each entry to about 15 lines.
5. If you created or removed a top-level folder or a doc file, update the Â§5 folder map.

### 9.3 When the user corrects you (design, wording, structure, behavior)
1. **Generalize.** Turn the specific request into a rule with a scope. For example, "make this button blue" becomes "Primary buttons use the brand blue token. Scope: all primary actions."
2. **Record.** Add the rule to Â§8, or rewrite an existing one. If it's unclear whether the correction applies everywhere or just once, **ask the user once**.
3. **Sweep.** Search the whole project for every other instance: the literal value, similar components, and repeated wording. Fix them all.
4. **Centralize.** Where possible, move the rule into a shared token, style, component, or helper so future code follows it automatically. **For design corrections**, the default is to change the Glazed token (`tokens.json` + `tokens.css`) or the shared component so the whole app changes. If the user explicitly wants it in just one place, mark that line `ds-exception: <reason>` and add a row to Â§8.1 Design exceptions.
5. **Log.** In the changelog entry, fill in **Preferences learned** and **Correction sweep** (what you searched for and how many places you fixed). Put anything you couldn't finish in Next Steps.
6. **Don't repeat it.** The next time you build something similar, the rule in Â§8 applies from the start.

### 9.4 General
- Don't put secrets (keys, passwords) in any doc.
- Write dates as `YYYY-MM-DD`.
- Say which AI tool you are in each changelog heading so the user can trace work across tools.

### 9.5 How the rules are enforced (don't remove or weaken these without the user's permission)
All hooks call one shared script, `scripts/ai-guard/guard.sh`, so the behavior is the same in every tool. Plain `git pull` and `git fetch` are synchronization operations: they neither require the read-before-edit check nor create a progress reminder. Additional writes in the same shell command remain guarded; existing reminders from authored edits remain pending.

| Check | What happens |
|---|---|
| **Read before edit** | Any authored file edit, or any shell command classified as an edit (excluding pull/fetch synchronization), is **blocked** until this session has read README.md, PROGRESS.md **and design-system/DESIGN_SYSTEM.md**. If another agent changes any of them afterward, you're blocked again until you re-read it. |
| **Update after edit** | Compare file contents before/after tool calls. If authored files changed and PROGRESS.md contents were not subsequently updated, send the agent back once. Recognize indirect/script updates and recheck the log at Stop. Validation commands, ignored artifacts, external logs, staging and commits do not create new reminders by themselves. |
| **Design checklist** | If UI files changed (`.css/.scss/.tsx/.jsx/.html`, `src/`, `design-system/`), the agent is also sent back once with the design-system checklist. |
| **Git checks** | Optional `.githooks/pre-commit` prints design and PROGRESS advisories and always exits successfully. Pull/push operations are exempt from the AI read-before-edit gate. This checkout retains `core.hooksPath=.githooks` for advisory checks; new clones have no active project hooks by default. Authentication, write permission and normal Git conflict handling still apply. |

| Tool | Hook file | Read-before-edit block | Update + design reminders | Advisory Git checks (optional) |
|---|---|---|---|---|
| Claude Code | `.claude/settings.json` | ✅ | ✅ | Optional |
| Codex | `.codex/hooks.json` | ✅ | ✅ | Optional |
| Cursor | `.cursor/hooks.json` | ✅ | ✅ | Optional |
| Copilot (VS Code) | `.github/hooks/ai-guard.json` | ✅ (preview feature) | ✅ | Optional |
| Gemini Code Assist | none (no hook support) | instructions only | instructions only | Optional |

**Setup notes:**
- Codex and Claude Code ask you to **trust/approve project hooks** the first time; use `/hooks` in each to review and approve them.
- Hooks need `jq`, Git and `shasum` (available on this Mac). They fail open when `jq` or `shasum` is unavailable rather than blocking the project. Versioned content snapshots avoid false change reports during hook upgrades and include tracked/nonignored files and exclude PROGRESS.md (checked separately), archived logs and .ai-state. The shared guard preserves the separate UI checklist. Regression checks: `node --test scripts/verify/ai_guard.test.mjs`.
- Git hooks are optional. Use `git config --local core.hooksPath /dev/null` to disable all local Git hooks, or `.githooks` for advisory commit reminders.
- Do not add blocking project checks to commits, pulls or pushes. Run `npm run lint:design` explicitly for UI work.

## 10. Access setup

Persistent Supabase rollout completed 2026-11-16: all ordered migrations applied with CLI-compatible history, People deployed with `DEMO_MODE=false`, and public username signup/immediate login verified. The GitHub Pages frontend is at `https://skywalkerlb.github.io/ERP-GSCM-401/`; GitHub Pages was enabled and the first deployment succeeded on 2026-11-17. Business registration uses the isolated public flow in Â§4; do not assign seeded demo identities to the real business.

Apply migrations in order, then deploy the `people` Supabase Edge Function. Set its `APP_URL` to the full GitHub Pages URL, including `/ERP-GSCM-401/`; allow exact URLs below that prefix for `login`, `update-password` and `accept-invite` in Supabase Auth. CORS uses the origin `https://skywalkerlb.github.io`. Use `/create-business` for public email-account business creation after enabling the registration gate. Legacy owner bootstrap is retired after tenant migration; each business is created through the registration flow. Public signup accepts an email address or case-insensitive username (3â€“30 letters, digits or underscores) and password (at least 6 characters), creates customer access and signs in immediately. Disable Confirm email in hosted Supabase Auth and keep local `auth.email.enable_confirmations=false`. Username identities use the reserved internal `users.glazed.invalid` domain; this is not a contact address. No signup email is sent. Existing email accounts retain email login and recovery. Configure custom SMTP (or an existing Send Email hook) only for legacy email recovery and staff email invitations: [Supabaseâ€™s default sender is restricted to organization members](https://supabase.com/docs/guides/auth/auth-smtp). Set the hosted Site URL and exact login/password-update/invitation redirects under the full GitHub Pages base URL; do not push local Auth defaults to hosting. Local Mailpit captures messages for development. Owners, admins and managers use People to invite staff or change lower-level accounts under the protected hierarchy. All access assignments are checked atomically against the actor and target, and audited. Credentials are global: People cannot reset another accountâ€™s password. Email account holders use password recovery; username recovery requires trusted platform administration. Open sessions refresh access on own-profile realtime events, focus and every 30 seconds while visible, clear restricted cached data, and fail closed on profile errors. Privileged keys belong only in server secrets.

The former demo project is now the real backend. The new disposable demo project is `wnsimxaopjqwiajbiina`; public entry is enabled for all six roles without typing credentials. For a new separate disposable demo project, apply the same migrations and configure `DEMO_MODE=true` on its People function. Use `node --env-file=.env.local scripts/demo/setup.mjs` from the repository root with `DEMO_PROJECT_REF`, `DEMO_DATABASE_URL`, `DEMO_SUPABASE_SERVICE_ROLE_KEY` and `DEMO_PASSWORD` in the process environment to populate and reset sample data and role accounts. The scripts refuse both protected persistent project IDs, including demo-prep mutations. Owner, admin and manager demo access changes follow the same hierarchy and are simulated locally; no invitation emails are sent.

Access tests: `node --test scripts/verify/*.test.mjs` and `scripts/seed/node_modules/.bin/tsx --test scripts/verify/access.test.ts`. The database runner `node scripts/verify/run.mjs --skip-data` includes rollback-only access security checks after applying migrations; `scripts/verify/access_security.sql` can also run directly. These tests cover API authorization, frontend access and reset guards; connected username signup/login, legacy email recovery and browser checks are still required before release.

Public frontend: [Open Glazed](https://skywalkerlb.github.io/ERP-GSCM-401/). Visitors can open the login page and enter isolated demos without a hosting login; real ERP access still requires Glazed authentication. All six demo roles sign in automatically. The full history replay takes about 30 minutes over a stable remote connection (longer after reconnects); never run simultaneous reset seeds.

**Clean business administration:** `scripts/admin/clean-business.mjs` and its SQL are a one-time reviewed cleanup for the selected permanent project, not a routine reset. Default execution rehearses against the isolated local restore on port 55439 and rolls back. `--apply` requires matching full-table fingerprints from that restored backup and locks Auth signups/business tables during cleanup. Never run without a current private backup. Backup and manifests are in ignored `.env.cleanup-backups/`; keep them private and retain until the clean start is accepted. Existing document counters/security audit history remain; sample business records and identities are removed. Start with Settings â†’ Locations, then suppliers, items/recipes and opening balances. Legacy owner claiming remains closed; the old global cleanup tools refuse multi-business schemas.


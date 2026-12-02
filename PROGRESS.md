# PROGRESS.md: ERP Project (GSCM 401)

> **Read this file, `README.md` and `design-system/DESIGN_SYSTEM.md` before any edit. Update this file after every edit.** Full rules in README.md §9.
> **Size rules:** no more than 10 entries in Recent Changes and 300 lines. Status sections are snapshots.

## Current Status
**2026-12-02 (17:35 UTC).** The Supabase timeout storm is resolved on the database side. From 16:20 to 17:28 UTC the persistent project logged 115 Postgres errors, all statement timeouts (57014). Migration 20261202000020 now reads local fresh stock directly instead of through `v_item_availability`, and it aggregates usage once per call. It is live on both projects with output identical to the old version. No PostgREST timeouts have occurred since 17:28. A frontend polling back-off is pushed to main for GitHub Pages.

**2026-12-02.** Production-aware Auto-replenish is installed on persistent and demo Supabase. Both databases returned local purchasing suggestions under authenticated staff access.

**2026-12-02.** The dashboard release is live on GitHub Pages (run 46925845370) and both hosted databases through 20261202000018. Team 8's weekly waste read returned $98.98 and 6.44%. All 20 final published-site desktop/mobile checks loaded all six figures. Median cold readiness was 1.23 seconds on desktop and 1.26 seconds on mobile.

**2026-12-02.** Six-month supplier history is live and independently verified for all ten active Team 8 vendors. The approved June-November simulation reallocates 942 original imported purchases into 5,181 supplier-specific POs/receipts/bills, with all 60 supplier-month combinations populated. Quotes versus actual leads, on-time delivery, short-fill cancellations, terms, payment timing and fictional contacts are saved in native database records. Source totals remain $168,888.18 billed, $140,055.82 paid and $28,832.36 outstanding. Global stock, movement quantities/values/dates, current GL/AP/cash, receipt/P&L date totals and manual orders match the pre-apply snapshot. Staff scorecards show scores 75.1–96.9, on-time rates 60.85–96.07% and fill rates 86.41–99.49% using the existing rolling 180-day cohort.

## In-flight Work
- Timeout back-off and the single-fetch Replenish load are pushed to main, and the Pages publish is running.
- GitHub Pages publishes the purchasing frontend from main.
- Dashboard and purchasing rollout verification is complete. Supplier-history source is on GitHub.
- Earlier demand-based reorder-point work remains unapplied and must be rebased to the new supplier quotes/history. Quotes now use explicitly authorized fictional 1–5-day profiles.

## Next Steps
- Recheck persistent Postgres error logs after the Pages publish; expect zero PostgREST 57014.
- Consider moving the persistent project from Nano to Micro compute (RAM was at 75%); this is a billing decision for the user.
- Follow-up: the realtime `purchasing`/`mrp` domains refresh on every `sale.` event, which amplifies load during busy POS periods.
- Monitor purchasing reads during normal production planning.
1. Compare the next incident-volume traffic window with the recorded production baseline.
2. Preserve full originals, seven committing outputs/maps, source fingerprints, global comparisons and cash proof under ignored .env.supplier-history-backups/20261202/.
3. Review/rebase the older ingredient-demand proposal before any future application; stored reorder points were not changed here.
4. Existing physical camera check, product photos and SMTP remain separate follow-ups.

The incident-hour baseline was 140 REST statement timeouts and 122 REST 5xx in 3,299 requests.

## Open Questions for the User
- Purchasing release targets and behavior are confirmed.
- Dashboard performance targets are met in the measured sample. There are no blocking dashboard or supplier-history questions. All inserted contact/performance values are explicitly simulated, not actual vendor commitments.

## Recent Changes
### 2026-12-02: Stop Supabase timeout storm (Claude Code)
- **What:** Applied 00020 to make `purchasing_needs` cheaper. Polled reads now back off after timeouts, and the Replenish page fetches once on load.
- **Why:** User reported many Supabase errors. Logs showed 115 Postgres errors from 16:20 to 17:28 UTC, all 57014 statement timeouts. They spiked after the 00019 release. `purchasing_needs` was the top source (26), and heavy live profiling ran at the same time. Every open screen then kept re-polling failing reads every 30 seconds, so `_active_business_id`, scorecard, turnover and reorder reads timed out too.
- **How:** Took over Codex's unapplied 00020 draft (confirmed by the user). It materializes usage, demand, pipeline and lead CTEs and drops the all-locations `v_item_availability` join. Applied it with its history row to demo first, then persistent. On the frontend, `src/lib/queryClient.ts` backs off to 2 and then 5 minutes after timeout errors and skips focus refetch while timed out. ReplenishPage waits for production locations before fetching.
- **Files:** supabase/migrations/20261202000020_purchasing_read_performance.sql, src/lib/queryClient.ts, src/features/purchasing/ReplenishPage.tsx, scripts/verify/query_backoff.test.ts, scripts/verify/erp_browser.mjs fixture, README §4, PROGRESS and December archive.
- **Preferences learned:** None.
- **Correction sweep:** N/A. Traced every timed-out RPC and view to its frontend callers and polling behavior.
- **Rework:** Network failures ("Failed to fetch") still get one retry. Only Postgres statement timeouts skip it, and polling backs off for any timeout.
- **Validation:** Before applying, the new body's md5 matched the old function for Provo, Orem and Salt Lake as postgres, and for Provo as an authenticated manager. After applying, the stored body matches the file, grants are unchanged and all md5 values still match. Warm authenticated calls took 110–180 ms. In a calm database, the other heavy reads took 60–130 ms (turnover 1.2 s). No PostgREST timeouts since 17:28 UTC. Typecheck, build and design lint passed, as did 4 new backoff tests and 138 JS tests. The full browser suite passed in both themes using local Chrome. Its manager `app_settings` mock now returns an array like the real API.
- **Design review:** Replenish now shows the Glazed `Skeleton` and `SkeletonLines` while locations load. It adds no new styles and keeps one primary action. Design lint passed and the browser suite covered both themes. No deviations or new ds-exceptions.
- **Follow-ups:** Publish to Pages and recheck logs. Compute upgrade and realtime domain fan-out are recorded in Next Steps.

### 2026-12-02: Release production-aware purchasing (Codex)
- **What:** Installed migration 00019 in both Supabase projects for the GitHub Pages release.
- **Why:** User requested deployment of production-aware Auto-replenish.
- **How:** Applied one migration transaction per project and compared recorded SQL to the release file.
- **Files:** Purchasing migration, release status and migration counts.
- **Preferences learned:** None.
- **Correction sweep:** N/A.
- **Rework:** The initial demo transaction rolled back during ownership transfer. Reused the temporary schema grant from the shop-production migration.
- **Validation:** Authenticated reads returned 19 suggestions at a production shop and four at the demo kitchen. Production read passed with a three-second query timeout. Checked both RPC grants and migration records.
- **Design review:** No additional UI changes or design exceptions during deployment.
- **Follow-ups:** Monitor the published purchasing workflow.

### 2026-12-02: Connect purchasing to local production requirements (Codex)
- **What:** Show shop or kitchen ingredient needs, local projected lows and buyer-selected supplier drafts.
- **Why:** A saved production order should surface its ingredient shortage in Purchasing.
- **How:** Project dated BOM demand against fresh stock and timely receipts. Account for saved plans, overlapping sales, local usage, pack sizes and existing drafts. Verify selections under a location lock before writing.
- **Files:** Migration 00019, purchasing and bake-plan pages, RPCs, invalidations, SQL and browser checks, README and database contract.
- **Preferences learned:** Draft plans and projected lows are optional. Firm shortages and current reorder needs are preselected.
- **Correction sweep:** Reviewed production, forecast, material planning and purchasing paths.
- **Rework:** Retained the company-wide Material Planning entry point and purchasing manual order flow.
- **Validation:** Local PostgreSQL tested draft release, sales overlap, missing quotes, partial coverage and receipt timing. Existing shop-production SQL and the Chrome workflow suite passed.
- **Design review:** Design lint passed. Light and dark browser checks covered the purchasing table, selection, drafts and errors. Reviewed Glazed controls, visible field labels, table accessible name, focus styles, status wording and the single primary Create draft POs action. No deviations or approved design-system exceptions for this change.
- **Follow-ups:** Hosted rollout is pending.

### 2026-12-02: Fix dashboard startup and narrow ERP reads (Codex)
- **What:** Replaced detailed waste, margin and per-shop trend reads with business-scoped summaries. Deferred chart code and secondary panels. Added per-figure recovery, server paging and search in Purchasing, limited receiving line reads, and simplified inventory and supplier queries.
- **Why:** The Waste this week card timed out on load. Two of ten cold desktop/mobile baseline loads failed to show all six figures within 18 seconds. Unfiltered PO line reads also increased background work.
- **How:** Compare both waste periods in one ledger read. Compute inventory history from its current balance and recent movements. Aggregate scorecard receipts and quantities per eligible order. Keep full reports available for drill-down.
- **Files:** Migrations 00016–00018, dashboard, purchasing, receiving, inventory, suppliers, realtime topics, browser and SQL verification, Supabase contract and README.
- **Preferences learned:** None.
- **Correction sweep:** Traced dashboard, supplier, purchasing and receiving callers. Checked the finance and checkout paths separately.
- **Rework:** Production smoke testing exposed a three-second timeout on the first financial summary. Added tenant-scoped ledger indexes and bounded journal-date joins before frontend publication. Browser testing caught a search-debounce page reset and a malformed inventory fixture. An initial mobile cold load took 4.75 seconds, with 4.03 seconds in reorder analysis. Aggregated usage by item and day before filling empty days. All 2,610 daily rows and 22 complete reorder recommendations matched the prior definitions.
- **Validation:** Read-only equivalence checks passed for current and empty periods, financial balances, shop/day sales, purchase orders, inventory differences and supplier scores. Business isolation and stock/checkout suites passed. Ten minutes of five concurrent local workflows completed 592 iterations with zero errors. Production verification returned waste in 138 ms and financials in 115 ms. All 138 JavaScript and 13 TypeScript tests, build and design lint passed.
- **Design review:** Used Glazed inputs, pagination, warning alerts, secondary Retry buttons and existing focus styles. Purchasing retains one primary action. Checked labeled search, chart loading status and keyboard-accessible controls. Live desktop light and mobile dark checks opened the 30-day chart table and paged and searched purchase orders. Browser regression covered preserving a cached figure after a timeout, manual retry, and a new business with empty figures. No deviations or new ds-exceptions.
- **Rollout:** Verified recorded SQL and caller permissions on both Supabase projects. Verified the three indexes are ready and valid on both. The published demo had five cold/warm pairs per viewport. Median six-figure load times before → after were desktop 2.27 → 1.23 seconds cold and 1.31 → 0.71 warm, mobile 3.13 → 1.26 cold and 2.75 → 0.92 warm. The slowest final cold and warm loads were 1.78 and 1.53 seconds. Cold median REST requests to readiness fell from 21 to 9. Production Team 8 returned 6.44% weekly waste versus 14.20% for the comparison period, and the purchase-order total included 5,187 orders.
- **Live logs:** Persistent Supabase recorded 870 REST requests, zero REST 5xx and zero PostgreSQL statement timeouts from 09:29:25 to 09:34:25 Mountain. The preceding 09:24–09:29 sample had 551 REST requests and zero of either error.
- **Follow-ups:** Compare incident rates under similarly busy real traffic. Browser timing samples used the signed-in public demo on the same machine and network.


### 2026-12-02: Publish six-month supplier history source (Codex)
- **What:** Publish the already-applied Team 8 supplier-history script and supporting documentation to GitHub main.
- **Why:** User requested pushing the updates to GitHub.
- **How:** Integrate latest main 53c1dc8 and retain its timeout/fulfillment changes. Commit the supplier-history SQL and docs; preserve local tooling, private backups and the unapplied ingredient-planning SQL outside the commit.
- **Files:** scripts/admin/team8-supplier-history.sql, README, PROGRESS and December archive.
- **Preferences learned:** None.
- **Correction sweep:** Reconciled current supplier-history facts with the latest rollout status; retained both sets of changelog records.
- **Rework:** Resolved overlapping progress snapshots and archive appends after the fast-forward pull; autostash 100e639 remains a backup.
- **Validation:** Prior hosted rehearsals, independent review, authenticated supplier reads and full stock/GL/AP/cash/manual-order proofs passed. Verify commit paths and whitespace. This publication changes no application code or schema and reapplies no data.
- **Design review:** No UI changes or design exceptions.
- **Follow-ups:** Verify the GitHub push; supplier history is already live.

### 2026-12-02: Build six-month supplier performance simulation (Codex)
- **What:** Applied 5,181 supplier-specific POs/receipts/bills covering June-November for all ten vendors, with varied quoted/actual lead times, on-time delivery, fill, billing/payment timing and fictional contacts.
- **Why:** User wants all supplier rating and billing sections populated over six months.
- **How:** Seven guarded transactions split the existing 942 imported purchases by the frozen 22-item vendor map, retaining source provenance and reallocating receipt/payment journals without adding received stock or changing current financial balances. Ordered shortfalls are cancelled and closed. Contacts and performance assumptions are explicitly labeled simulated.
- **Files:** scripts/admin/team8-supplier-history.sql, README, PROGRESS and December archive; ignored full originals, committing ID maps and final proofs.
- **Preferences learned:** Believable synthetic history and contact info are authorized for Team 8, recorded in README §8.5. Vendor/item quote profiles now replace same-day planning quotes; stored reorder points remain separate.
- **Correction sweep:** Verified native scorecard, PO/receipt/bill/payment queries, all 22 item assignments, retained manual/draft documents and inventory/journal source links. Current docs describe the reallocated simulation instead of unrated new suppliers.
- **Rework:** Qualified SKU/row aliases and moved retained-PO total calculation after all lines moved. Review added external journal-consumer, inventory destination and header/line guards plus committing ID-map exports. November exceeded the statement limit; failed attempts rolled back, then indexed first/second-half batches (72/84 sources) rehearsed and committed successfully.
- **Validation:** Exact monthly/partition rollback tests and independent SQL review passed. Fresh authenticated reads verify ten rated suppliers, 60 supplier-months, all contacts, populated lead/fill/on-time/payment metrics, open/overdue/not-yet-due bills, matching quotes and zero invalid document/inventory/payment/header links. All 5,181 committing mappings cover exactly 942 originals. Source billed/paid/open totals reconcile to $168,888.18/$140,055.82/$28,832.36. Global full stock/movement/cost/GL/AP/manual-order fingerprints and non-payment postings by date match. Actual ending cash remains $326,766.25; payment re-timing introduces no negative days and leaves the pre-existing June 1–2 opening deficit unchanged. Constraints checked before commits; 21 refresh events saved. No UI/build tests required for this data-only change.
- **Design review:** No UI changes or design exceptions.
- **Follow-ups:** Live task complete. Preserve private backups/maps; review legacy import/finance rollback/planning scripts against the new mapping before reuse. Source/docs have not been pushed for this task.

### 2026-12-02: Reduce database timeouts (Codex)
- **What:** Reduced recurring reads for memberships, finance and ledger history. Added a tenant/item history index and an order status recheck after failed fulfillment.
- **Why:** 140 REST statements timed out in the incident hour. Six Auth errors occurred in the same window.
- **How:** Reused the account membership response and balance RPC, coalesced events, kept timed stock refresh, and suppressed statement-timeout retries.
- **Files:** Client refresh, auth, dashboard, inventory, finance, orders, item-history migration, README and verification.
- **Preferences learned:** None.
- **Correction sweep:** Checked the seven permission failures and searched tracked SQL for the invalid diagnostic column. All seven occurred within 150 ms. An anonymous 401 was visible on the gateway. The invalid column appeared in a direct SQL session. The corrected fresh-stock query in the Supabase contract returned 33 shop/item rows.
- **Rework:** Selected an active shop for the local benchmark. Updated the browser fixture with checkout stock and waited for the forecast response before checking its help text.
- **Validation:** Authenticated concurrent reads on 63,180 ledger rows. The balance matched full reconciliation (815 vs 1,968 shared-buffer hits). Item history used the tenant/item index and filtered zero unrelated rows. Tenant isolation, checkout/fulfillment SQL, timeout/reconnect tests, TypeScript, design lint and isolated two-theme browser checks passed, including recovery after a committed fulfillment lost its response.
- **Design review:** Full design lint passed. Checked Glazed Select, Button, Alert and Dialog props, visible labels, focus styling, dialog accessibility, one primary action per order state, and the recovery message. Light and dark order workflows passed. No deviations or new ds-exceptions.
- **Rollout:** Applied the item-history migration to demo then persistent and verified the stored SQL and index definition, readiness and validity on each. The persistent backend has all 48 migrations. The demo has 47 and excludes its documented production-only finance migration.
- **Follow-ups:** Compare similarly busy production windows after rollout.

### 2026-12-02: Target in-app camera barcode scans (Codex)
- **What:** Decode Code 128 inside the visible guide, confirm across scan lines and frames, and suppress repeat reads of a held label in receiving.
- **Why:** Team 8 reported that aiming the camera at one item sometimes opened a neighboring item.
- **How:** Map the guide to video pixels. Try centered scan windows and contrast levels. Require a single centered code in two successive frames before calling the workflow.
- **Files:** Shared scanner and decoder, item picker, camera styles, decoder and browser tests, README, PROGRESS and December archive.
- **Preferences learned:** Center and confirm a barcode before acting on it, as recorded in README §8.5.
- **Correction sweep:** Scan or Search, POS, stock item pickers and receipt returns use the shared camera. Catalog codes and item IDs were verified with read-only queries.
- **Rework:** A browser regression exposed that a clipped neighbor can interrupt a centered label. The decoder tries narrower centered windows before it expands to the full guide. Integrated the latest supplier documentation and scripts from GitHub main.
- **Validation:** Reproduced Milk and Sprinkles wrong-neighbor reads with the old decoder. The new decoder matched all 29 live Team 8 item IDs at original size and 640-pixel guide width. Production build, typecheck, design lint, 136 JavaScript tests and the full Pages-prefix browser suite passed. Camera tests verified correct ledger/cart item, off-guide and ambiguous labels, repeat receiving, receipt lookup and stream cleanup in both themes. Pages run 46918908106 succeeded and the published scanner passed the same camera browser checks with mocked database requests.
- **Design review:** Full design lint passed. Verified Glazed components and tokens, dialog action hierarchy, warning colors and sentence-case copy. Browser checks confirmed accessible labels, visible keyboard focus and focus cycling in desktop light and mobile dark themes. No deviations or new `ds-exception` entries.
- **Follow-ups:** Check the printed sheet with a physical phone camera.

### 2026-12-02: Publish supplier catalog updates (Codex)
- **What:** Package the ten-supplier replacement, Eggs assignment and current ERP documentation for GitHub main.
- **Why:** User requested pushing these updates to GitHub.
- **How:** Commit only the two already-applied, rollback-default administrative scripts and documentation. Preserve local tools, private backups and the unapplied ingredient-planning SQL outside the commit.
- **Files:** scripts/admin/team8-replace-suppliers.sql, scripts/admin/team8-assign-eggs-smith.sql, README, PROGRESS and December archive.
- **Preferences learned:** None.
- **Correction sweep:** Current supplier mapping includes Eggs at Smith's Shop; historical logs retain their original chronology.
- **Rework:** Added the already-applied Eggs follow-up to versioned source with rollback default and replay guards.
- **Validation:** Prior hosted workflow/tenant/history checks and fresh live supplier/Eggs reads passed. Review commit paths and whitespace before push. No application code changes or database reapplication.
- **Design review:** No UI changes or design exceptions.
- **Follow-ups:** Verify main publication and automatic Pages workflow.

### 2026-12-02: Assign Eggs to Smith's Shop (Codex)
- **What:** Assign Eggs to Smith's Shop as the preferred purchasing supplier.
- **Why:** User supplied the missing Eggs assignment.
- **How:** Guarded Team 8-only transaction restores the prior $0.25 per egg quote, pack 1 and zero-day lead, sets matching preferred IDs/flags and emits item/supplier refresh events.
- **Files:** README, PROGRESS and December archive; private SQL/apply proof.
- **Preferences learned:** Smith's Shop supplies Eggs, Oil and Yeast; README §8.5 updated.
- **Correction sweep:** Updated current catalog documentation, preferred supplier and item-supplier link; historical logs remain unchanged.
- **Rework:** None.
- **Validation:** Original quote values checked against private backup. Live commit and fresh SELECT verified Smith's Shop, preferred flag, $0.25 cost, pack 1, zero-day lead, matching planning supplier, ten active suppliers and 22 quote links. Planning verification used the normal database role because the restricted read role cannot call its date helper.
- **Design review:** No UI changes or design exceptions.
- **Follow-ups:** Assignment is live; no frontend deployment required.

## Archive Index
- `docs/progress-archive/2026-11.md`
- `docs/progress-archive/2026-12.md`

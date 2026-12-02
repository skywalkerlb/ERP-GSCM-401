# PROGRESS.md: ERP Project (GSCM 401)

> **Read this file, `README.md` and `design-system/DESIGN_SYSTEM.md` before any edit. Update this file after every edit.** Full rules in README.md §9.
> **Size rules:** no more than 10 entries in Recent Changes and 300 lines. Status sections are snapshots.

## Current Status
**2026-12-02.** The dashboard release is live on GitHub Pages (run 46925845370) and both hosted databases through 20261202000018. Team 8's weekly waste read returned $98.98 and 6.44%. All 20 final published-site desktop/mobile checks loaded all six figures. Median cold readiness was 1.23 seconds on desktop and 1.26 seconds on mobile.

**2026-12-02.** Six-month supplier history is live and independently verified for all ten active Team 8 vendors. The approved June-November simulation reallocates 942 original imported purchases into 5,181 supplier-specific POs/receipts/bills, with all 60 supplier-month combinations populated. Quotes versus actual leads, on-time delivery, short-fill cancellations, terms, payment timing and fictional contacts are saved in native database records. Source totals remain $168,888.18 billed, $140,055.82 paid and $28,832.36 outstanding. Global stock, movement quantities/values/dates, current GL/AP/cash, receipt/P&L date totals and manual orders match the pre-apply snapshot. Staff scorecards show scores 75.1–96.9, on-time rates 60.85–96.07% and fill rates 86.41–99.49% using the existing rolling 180-day cohort.

## In-flight Work
- Dashboard and purchasing rollout verification is complete. Supplier-history source is on GitHub.
- Earlier demand-based reorder-point work remains unapplied and must be rebased to the new supplier quotes/history. Quotes now use explicitly authorized fictional 1–5-day profiles.

## Next Steps
1. Compare the next incident-volume traffic window with the recorded production baseline.
2. Preserve full originals, seven committing outputs/maps, source fingerprints, global comparisons and cash proof under ignored .env.supplier-history-backups/20261202/.
3. Review/rebase the older ingredient-demand proposal before any future application; stored reorder points were not changed here.
4. Existing physical camera check, product photos and SMTP remain separate follow-ups.

The incident-hour baseline was 140 REST statement timeouts and 122 REST 5xx in 3,299 requests.

## Open Questions for the User
- Dashboard performance targets are met in the measured sample. There are no blocking dashboard or supplier-history questions. All inserted contact/performance values are explicitly simulated, not actual vendor commitments.

## Recent Changes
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

### 2026-12-02: Replace Team 8 supplier catalog (Codex)
- **What:** Created ten requested suppliers and 21 preferred item mappings, historical supplier archival, deletion of the unused Flour Supplier and a two-vendor split of unsent PO-01104.
- **Why:** User requested the supplied supplier/item list throughout the ERP and removal of other suppliers.
- **How:** One guarded tenant-scoped transaction, generated supplier codes, copied current prices/packs/leads, preserved import markers and PO/AP history. Eggs remains unassigned pending clarification. Reviewed apply copy committed after workflow and staff-view assertions; the repository source defaults to rollback.
- **Files:** scripts/admin/team8-replace-suppliers.sql, README, PROGRESS and December archive; private supplier backups.
- **Preferences learned:** Exact ten-vendor mapping recorded in README §8.5.
- **Correction sweep:** Checked item preferred IDs, quote links, purchasing, inventory, MRP/replenishment, supplier scorecards, open drafts and historical AP/report references.
- **Rework:** Existing suppliers have historical references, so archive instead of cascading away documents. Capture effective legacy draft terms/leads before splitting.
- **Validation:** Guarded rollback rehearsal and independent SQL/reference review passed. Optimized an initial hosted timeout and corrected a NULL-notes fingerprint predicate. The applied transaction verified supplier-document/stock/other-business hashes and ledger/sales count/value totals; all ten new supplier create/send/receive workflows and both split-draft sends passed inside rollback subtransactions. The old sent PO was received concurrently before apply and retained its current received state/AP bill. Staff-role checks passed before commit and in a fresh session: ten active suppliers/scorecards, 21 matching item links/planning mappings, two drafts totaling $3,542.50, two archived suppliers, Eggs unassigned and four refresh events. New suppliers correctly start unrated; historical AP remains in Finance. No UI/build tests needed for this data-only change.
- **Design review:** No UI changes or design exceptions.
- **Follow-ups:** Live data change complete. Private before/apply/verification proofs are under ignored .env.supplier-backups/. Old lead-planning draft is intentionally blocked by its old-catalog guards; revise it before use. Eggs awaits assignment.

### 2026-12-02: Pull latest GitHub changes (Codex)
- **What:** Fast-forwarded the local checkout from 257f46a to df13f1c.
- **Why:** User requested a GitHub pull.
- **How:** Saved local changes in a retained stash, pulled origin/main and reconciled documentation while preserving the pending ingredient script and local tools. Local PO code already matches upstream.
- **Files:** README, PROGRESS and December progress archive; incoming files supplied by GitHub.
- **Preferences learned:** None.
- **Correction sweep:** N/A.
- **Rework:** Resolved overlapping docs using current upstream deployment facts and retained local ingredient planning notes. Already-published SQL files match the saved copies.
- **Validation:** HEAD matches origin/main at df13f1c; application code has no local differences. Conflict-marker and status review completed. No tests run for synchronization.
- **Design review:** No authored UI changes.
- **Follow-ups:** Ingredient lead-time choice remains pending. Safety stash retained.

### 2026-12-01: Prepare demand-based ingredient planning (Codex)
- **What:** Calculated 90-day ingredient demand and drafted guarded Team 8 planning updates for 18 ingredients, two simulated suppliers and their item-specific lead times.
- **Why:** User requested historical-demand reorder points and supplier/item lead times.
- **How:** Direct tenant-scoped net sales/returns and BOM explosion, zero-filled calendar days; ROP = average demand × lead + z × daily-demand deviation × sqrt(lead). Draft estimates span 1–5 days; existing fixed safety overrides become demand-calculated values. All source orders/receipts stay intact.
- **Files:** scripts/admin/team8-demand-planning.sql, README, PROGRESS and archive; private analysis under /tmp.
- **Preferences learned:** Historical demand for ingredients; per-supplier/item leads (README §8.5).
- **Correction sweep:** N/A
- **Rework:** Restricted read role cannot call the planning date helper. Admin views also cross-join tenant settings, so direct explicitly scoped aggregates avoid mixed-tenant demand inflation.
- **Validation:** Found all 18 ingredients have positive 90-day demand; both imported suppliers have exclusively same-day receipts, while Flour Supplier retains its existing 3-day quote and has no receipts. Script defaults to rollback and checks other-tenant/history fingerprints; Rollback rehearsal passed all 18 demand calculations and history/other-business fingerprints. Aligned daily rounding with v_item_daily_usage and preserved exact supplier notes because finance/import scripts use them as identity markers. Item/supplier events identify estimated leads. Independent review found no isolation or formula issues; beverage lead estimates are included because user requested every supplier. Final rollback rehearsal passed; all 18 calculated positive ROPs. Fresh read verified every item/supplier/link planning value returned to its original state. Whitespace review passed. Exact proposal is /tmp/glazed-ingredient-planning-preview.csv; private original values are retained under ignored .env.planning-backups/.
- **Design review:** No UI changes or design exceptions.
- **Follow-ups:** User lead-time choice is pending; no permanent planning changes yet. Unrelated finance postings and demo are untouched.

## Archive Index
- `docs/progress-archive/2026-11.md`
- `docs/progress-archive/2026-12.md`

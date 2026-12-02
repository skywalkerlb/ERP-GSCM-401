# PROGRESS.md: ERP Project (GSCM 401)

> **Read this file, `README.md` and `design-system/DESIGN_SYSTEM.md` before any edit. Update this file after every edit.** Full rules in README.md §9.
> **Size rules:** no more than 10 entries in Recent Changes and 300 lines. Status sections are snapshots.

## Current Status
**2026-12-02.** Dashboard and purchasing read models and ledger indexes are deployed through migration 20261202000017 on persistent and demo Supabase. Team 8's authenticated waste and finance reads passed the three-second budget. The frontend release includes the prior camera fix and adds independent dashboard recovery and paged purchasing.

**2026-12-02.** The requested ten-supplier catalog is live for Glazed Team 8 on the persistent backend, with all 22 purchased items linked and preferred consistently in purchasing, inventory and planning. Simulated suppliers 16/17 are inactive to retain PO/AP history; unused Flour Supplier 20 is deleted. PO-01104 now belongs to Webb Family Farm ($2,926.50); Spiced Incorp. has PO-01105 ($616). Combined quantities/value are preserved. Eggs is assigned to Smith's Shop following the user's clarification. Existing quotes, other item settings, stock, ledger and historical documents are preserved.

## In-flight Work
- Frontend publication and same-device before/after dashboard measurements are in progress.
- The prior ingredient planning proposal remains unapplied and must be rebased to the new supplier catalog before use.

## Next Steps
- Check live dashboard readiness and compare similarly busy traffic after rollout with 140 REST statement timeouts, 122 REST 5xx, 532 membership reads and 39 full reconciliations across 3,299 REST requests (Dec 2, 07:28–08:28 Mountain).
1. Check the printed Team 8 sheet with a physical phone camera.
2. Resolve the separate lead-time choice and rebase ingredient demand planning to the ten-supplier catalog before applying it.
3. Retain private supplier, inventory and finance backups. Product photos and SMTP remain follow-ups.

## Open Questions for the User
- Dashboard performance work has no outstanding product decisions. For ingredient planning, use estimated 1–5-day item lead times or existing same-day values for the pending ingredient planning proposal?

## Recent Changes
### 2026-12-02: Fix dashboard startup and narrow ERP reads (Codex)
- **What:** Replaced detailed waste, margin and per-shop trend reads with business-scoped summaries. Deferred chart code and secondary panels. Added per-figure recovery, server paging and search in Purchasing, limited receiving line reads, and simplified inventory and supplier queries.
- **Why:** The Waste this week card timed out on load. Two of ten cold desktop/mobile baseline loads failed to show all six figures within 18 seconds. Unfiltered PO line reads also increased background work.
- **How:** Compare both waste periods in one ledger read. Compute inventory history from its current balance and recent movements. Aggregate scorecard receipts and quantities per eligible order. Keep full reports available for drill-down.
- **Files:** Migrations 00016–00017, dashboard, purchasing, receiving, inventory, suppliers, realtime topics, browser and SQL verification, Supabase contract and README.
- **Preferences learned:** None.
- **Correction sweep:** Traced dashboard, supplier, purchasing and receiving callers. Checked the finance and checkout paths separately.
- **Rework:** Production smoke testing exposed a three-second timeout on the first financial summary. Added tenant-scoped ledger indexes and bounded journal-date joins before frontend publication. Browser testing caught a search-debounce page reset and a malformed inventory fixture.
- **Validation:** Read-only equivalence checks passed for current and empty periods, financial balances, shop/day sales, purchase orders, inventory differences and supplier scores. Business isolation and stock/checkout suites passed. Ten minutes of five concurrent local workflows completed 592 iterations with zero errors. Production verification returned waste in 138 ms and financials in 115 ms. All 138 JavaScript and 13 TypeScript tests, build and design lint passed.
- **Design review:** Used Glazed inputs, pagination, warning alerts, secondary Retry buttons and existing focus styles. Purchasing retains one primary action. Checked labeled search, chart loading status and keyboard-accessible controls. No deviations or new ds-exceptions.
- **Rollout:** Verified recorded SQL and caller permissions on both Supabase projects. Verified the three indexes are ready and valid on both.
- **Follow-ups:** Verify published dashboard timings and compare incident rates under similar real traffic.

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

### 2026-12-02: Set Team 8 inventory after the morning rush (Codex)
- **What:** Posted three simulated cycle counts covering 42 fresh stock balances across Provo, Orem and Salt Lake.
- **Why:** The user approved a one-time inventory snapshot with shop-specific sellouts and ingredients to reorder.
- **How:** Posted ADJ-01122 (Provo), ADJ-01123 (Orem) and ADJ-01124 (Salt Lake) in one transaction using the inventory adjustment workflow.
- **Files:** README, PROGRESS, December progress archive and private inventory proofs.
- **Preferences learned:** Use the after-rush scenario for this Team 8 snapshot only.
- **Correction sweep:** Verified all three shops, customer catalog availability, existing reservations, and company-wide replenishment.
- **Rework:** Corrected the adjustment argument encoding after the first transaction rolled back. Reconciled the progress log with the published PO Summary release.
- **Validation:** Staff-facing queries confirmed the three sellouts and orderable suggestions before and after commit and again before the GitHub push. Provo's reservation for 10 Normal Milk remained covered. Inventory and GL both reconciled to $7,452.28. Compared sales, sales orders, purchase orders, production records, settings and other businesses' stock before and after the transaction.
- **Design review:** No UI files changed.
- **Follow-ups:** The existing reorder calculation suggests 831 lb of apples, 560 lb of blueberries and 154 lb of sprinkles. The run created no purchase orders.

### 2026-12-02: Publish editable purchase-order Summary (Codex)
- **What:** Added editable PO-specific payment terms, days until due, lead time and Expected If Sent Today; saved terms appear in details/print and control bill due dates.
- **Why:** User requested the editor and asked to push it to GitHub.
- **How:** Shared Glazed fields/reset/validation; opt-in manager RPC and nullable snapshots preserve existing orders and supplier master data. New manual drafts keep per-item lead quotes unless overridden. Sending uses saved leads; receiving uses saved payment days.
- **Files:** Purchasing create/detail/print, RPC/types, PO migration 20261202000014, browser/SQL checks, README, CONTRACT, PROGRESS and archive.
- **Preferences learned:** Per-order Summary edits, recorded in README §8.5; existing Title Case preference documented in §8.1/§8.2.
- **Correction sweep:** Creation, saved details, print, send and receipt billing use consistent per-order values.
- **Rework:** Prepared from latest finance main; moved PO migration from occupied 00013 to 00014. Preserved finance postings and excluded pending ingredient planning and local tooling.
- **Validation:** Implementation build/typecheck/design lint, all 132 JS tests, full both-theme/mobile browser suite and demo migration/receipt-bill rollback tests passed. Exact release build/typecheck/design lint and 132 JS tests passed. PO migration deployed demo then real; post-deployment receipt/bill/role/tenant rollback suites pass on both. Exact-release Pages-prefix browser run passed in both themes, including saved PO details/print and all existing role/workflow checks.
- **Design review:** Glazed components/tokens, one primary action, labels/focus and 390/1440px Summary screenshots reviewed. Requested Title Case is the documented exception.
- **Follow-ups:** Push main and verify Pages/live assets. Private pre-deployment PO function backups are in the original checkout’s ignored .env.po-terms-release/. Ingredient lead-time choice remains pending separately.

## Archive Index
- `docs/progress-archive/2026-11.md`
- `docs/progress-archive/2026-12.md`

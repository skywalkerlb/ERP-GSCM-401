# PROGRESS.md: ERP Project (GSCM 401)

> **Read this file, `README.md` and `design-system/DESIGN_SYSTEM.md` before any edit. Update this file after every edit.** Full rules in README.md §9.
> **Size rules:** no more than 10 entries in Recent Changes and 300 lines. Status sections are snapshots.

## Current Status
**2026-12-02.** The shared camera fix passed the Team 8 photo replay and both-theme browser checks. It is ready for the GitHub Pages release.

**2026-12-02.** The requested ten-supplier catalog is live for Glazed Team 8 on the persistent backend, with all 22 purchased items linked and preferred consistently in purchasing, inventory and planning. Simulated suppliers 16/17 are inactive to retain PO/AP history; unused Flour Supplier 20 is deleted. PO-01104 now belongs to Webb Family Farm ($2,926.50); Spiced Incorp. has PO-01105 ($616). Combined quantities/value are preserved. Eggs is assigned to Smith's Shop following the user's clarification. Existing quotes, other item settings, stock, ledger and historical documents are preserved.

## In-flight Work
- Supplier replacement and Eggs assignment are live and recorded on GitHub. The camera update publishes through the GitHub Pages workflow.
- The prior ingredient planning proposal remains unapplied and must be rebased to the new supplier catalog before use.

## Next Steps
1. Verify the published camera asset and check the printed Team 8 sheet with a physical phone camera.
2. Resolve the separate lead-time choice and rebase ingredient demand planning to the ten-supplier catalog before applying it.
3. Retain private supplier, inventory and finance backups. Product photos and SMTP remain follow-ups.

## Open Questions for the User
- Use estimated 1–5-day item lead times or existing same-day values for the pending ingredient planning proposal?

## Recent Changes
### 2026-12-02: Target in-app camera barcode scans (Codex)
- **What:** Decode Code 128 inside the visible guide, confirm across scan lines and frames, and suppress repeat reads of a held label in receiving.
- **Why:** Team 8 reported that aiming the camera at one item sometimes opened a neighboring item.
- **How:** Map the guide to video pixels. Try centered scan windows and contrast levels. Require a single centered code in two successive frames before calling the workflow.
- **Files:** Shared scanner and decoder, item picker, camera styles, decoder and browser tests, README, PROGRESS and December archive.
- **Preferences learned:** Center and confirm a barcode before acting on it, as recorded in README §8.5.
- **Correction sweep:** Scan or Search, POS, stock item pickers and receipt returns use the shared camera. Catalog codes and item IDs were verified with read-only queries.
- **Rework:** A browser regression exposed that a clipped neighbor can interrupt a centered label. The decoder tries narrower centered windows before it expands to the full guide. Integrated the latest supplier documentation and scripts from GitHub main.
- **Validation:** Reproduced Milk and Sprinkles wrong-neighbor reads with the old decoder. The new decoder matched all 29 live Team 8 item IDs at original size and 640-pixel guide width. Production build, typecheck, design lint, 136 JavaScript tests and the full Pages-prefix browser suite passed. Camera tests verified correct ledger/cart item, off-guide and ambiguous labels, repeat receiving, receipt lookup and stream cleanup in both themes.
- **Design review:** Reviewed the guide, Glazed dialog, labeled input and focus behavior at desktop light and mobile dark sizes. No design exceptions.
- **Follow-ups:** Verify GitHub Pages and check the printed sheet with a physical phone camera.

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

### 2026-12-01: Deploy Team 8 estimated costs and simulated supplier payments (Codex)
- **What:** Deployed the Sales report correction and posted the June through November estimated expenses and overdue simulated bills for Glazed Team 8.
- **Why:** The user approved adding historical estimated costs and the overdue-bill catch-up.
- **How:** Preserved the Sales RPC contract and included periods with only direct costs. Posted expenses and simulated ACH catch-up together in a guarded transaction on the persistent project.
- **Files:** Sales summary migration, Team 8 estimated-cost and overdue-bill scripts, README, PROGRESS and November archive.
- **Preferences learned:** The rollout includes the one-time simulated overdue-bill catch-up for Team 8.
- **Correction sweep:** Verified direct-cost reporting for both daily and weekly grouping at every Team 8 shop and business-wide.
- **Rework:** Corrected the stale account migration reference and disambiguated the AP loop variable.
- **Validation:** The isolated restore passed posting, repeat-run and tagged rollback checks. Independent live verification found balanced journals, no overdue simulated bills on the run date, 159 open simulated bills with $31,010.86 outstanding, and $206,584.83 in direct costs included in Sales and P&L.
- **Design review:** No UI files changed.
- **Follow-ups:** None for this deployment. The private preflight snapshot and verification proofs are retained.

### 2026-12-02: Integrate finance reporting and preserve latest ERP changes (Codex)
- **What:** Published Team 8 finance source, retained the latest POS/supplier release, and prepared a guarded schema rollback matching the deployed account migration.
- **Why:** The user authorized publishing the finance work and wants a clear recovery path.
- **How:** Preserved teammate commit `e892275`, including migration `20261202000010_realistic_cost_accounts`. Pages runs `46801177829` and `46802863293` succeeded. The schema rollback restores the prior report functions and stops if journal postings or expense rows use the added accounts. Team 8 expense and AP transactions are still pending.
- **Files:** Finance scripts, schema rollback, README, PROGRESS, architecture, Supabase contract and progress archive.
- **Preferences learned:** Cost estimates and supplier settlement apply to Team 8 simulation only.
- **Correction sweep:** Kept direct production labor and packaging aligned across the Sales summary and P&L; kept other businesses and demo data outside the historical postings.
- **Rework:** Fetched current main and reconciled the migration rename while retaining teammate POS, supplier, hook and verification updates.
- **Validation:** Pages workflow successes confirmed. No local tests run and no financial data posted by this turn. Latest repository status records 45 migrations on both Supabase projects, including finance accounts.
- **Design review:** No UI changes or design exceptions.
- **Follow-ups:** Apply the Team 8 estimate and overdue-bill scripts after secure access to the persistent Supabase project is available.

## Archive Index
- `docs/progress-archive/2026-11.md`
- `docs/progress-archive/2026-12.md`

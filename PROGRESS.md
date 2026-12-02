# PROGRESS.md: ERP Project (GSCM 401)

> **Read this file, `README.md` and `design-system/DESIGN_SYSTEM.md` before any edit. Update this file after every edit.** Full rules in README.md §9.
> **Size rules:** no more than 10 entries in Recent Changes and 300 lines. Status sections are snapshots.

## Current Status
PO Summary release is verified from latest main 8cab601: editable per-order terms, days, lead and estimated date with saved print/billing values. PO migration is 20261202000014 because finance owns 00013. PO schema 20261202000014 is deployed and verified on demo (46 migrations) and real (47), before frontend publication. Ingredient planning remains local and unapplied pending the lead-time choice.
**2026-12-01: Team 8 estimated costs and simulated supplier payments are live.** Persistent Supabase is at migration `20261202000013_sales_summary_direct_cost_periods`. Team 8 has 1,086 estimated expenses totaling $525,708.16 and 783 simulated overdue-bill payments totaling $139,621.75. Ledger cash was $326,643.92 at verification.

## In-flight Work
- No Team 8 finance deployment work remains. PO Summary backend deployment and verification are complete; main push/Pages verification is pending; no ingredient planning changes are included.

## Next Steps
0. Commit/push the verified PO release to main and verify Pages/live feature.
1. Retain the private Team 8 finance backup and verification proofs in `.env.tenancy-backups/20261201-team8-finance/`.
2. Upload product photos as needed and configure SMTP before staff invitations.

## Open Questions for the User
- No PO Summary questions. Ingredient settings still await the lead-time choice; excluded from this release.
- The original failed signup response and specific Team 8 order for diagnosis remain unavailable.

## Recent Changes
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


### 2026-12-01: Complete the release design review (Codex)
- **What:** Rechecked the published release against the Glazed checklist and restored the approved product-photo labels to README §8.1.
- **Why:** The release merge had omitted the existing product-photo exception entry.
- **How:** Compared the marked source and the wording in the original product-photo commit. Retained the existing UI.
- **Files:** README, PROGRESS and progress archive.
- **Preferences learned:** None.
- **Correction sweep:** Compared all source design exceptions with README §8.1.
- **Rework:** Restored one omitted existing approval.
- **Validation:** Full design lint passed on published commit e892275. Integrated browser verification passed in both themes.
- **Design review:** Checked Glazed tokens and components, one primary action per view, status colors and text, sentence-case copy, visible labels and focus rings, and accessible icon controls. No new deviations. Existing approved wording includes Title Case for POS discount controls, product-photo controls and supplier metrics, the QTY Recieved heading, and Barcode Labels capitalization.
- **Follow-ups:** Documentation correction only. No Supabase changes required.


### 2026-12-01: Integrate pending ERP release (Codex)
- **What:** Combined POS exemption, checkout stock protection, supplier numbering and the AI hook repair with current GitHub main.
- **Why:** The user requested publishing all pending work.
- **How:** Preserved current signup, photos, stock planning and finance source. Reconciled occupied Supabase migration versions with fresh versions for new changes.
- **Files:** Release migrations, SQL and browser fixtures, README, PROGRESS, progress archive and Supabase contract.
- **Preferences learned:** None.
- **Correction sweep:** N/A.
- **Rework:** Resolved overlapping test changes and retained shop-specific availability estimates.
- **Validation:** Production build, design lint, 132 JavaScript tests, 13 TypeScript tests and the integrated browser suite passed. Both Supabase projects passed rollback rehearsals and verification of all 45 migrations.
- **Design review:** No new exceptions. Existing approved Title Case for POS discount labels is recorded in README.
- **Follow-ups:** GitHub Pages publishes the verified frontend from main. Historical Team 8 posting scripts were not executed as part of the application release.


### 2026-12-01: Implement POS tax exemption and verify stockouts (Codex)
- **What:** Added per-sale exemptions, reservation-aware checkout, and fresh-stock previews for confirmed orders.
- **Why:** The user requested POS sales tax exemption and end-to-end stockout checks.
- **How:** Share fresh stock allocations across sales, catalog and inventory. Lock stock items before posting or creating new promises. Browser checks cover payment-time stock changes, shared-stock fulfillment and location-specific inventory stockouts.
- **Files:** POS and stock migration, typed API, POS, Orders, Inventory, Returns, rollback SQL and browser verification, PROGRESS.
- **Preferences learned:** Per-sale exemption with staff-entered reason, protect confirmed pickup stock at POS, retain future pickup bookings.
- **Correction sweep:** N/A.
- **Rework:** Fixed a conflicting SQL record alias found by the first end-to-end posting check.
- **Validation:** Production build, typecheck, design lint, 132 JavaScript tests, and browser flows passed. Disposable SQL tests passed for exemptions, discounts, accounting, inventory, portal, BOMs, production, MRP, replenishment, tenant isolation, and both concurrency races. The legacy access suite passed after adding transaction-scoped JWT and user-column compatibility to the local Auth fixture.
- **Design review:** Design lint passed. Reviewed light and dark at 1440px and 390px. Checked Glazed components and tokens, one primary action per view, status colors with text, sentence-case copy, field labels, shared keyboard focus rings, and accessible names for icon buttons. Verified the exemption reason is hidden in print. No new deviations. The existing approved Title Case for POS discount labels remains documented in README §8.1.
- **Follow-ups:** Local verification complete. Apply the checkout migration before frontend publishing.


### 2026-12-01: Generate supplier codes on save (Codex)
- **What:** Added automatic per-business codes such as `SUP-00001` and a read-only code in the edit form.
- **Why:** The user asked for new suppliers to use a consistent generated code.
- **How:** A database trigger allocates the code from the per-business counter and skips existing codes. The shared form and save call omit the code.
- **Files:** Supplier form, item API, supplier migration, SQL and browser verification, README, Supabase contract, PROGRESS and progress archive.
- **Preferences learned:** Numbered supplier codes, recorded in README §8.5.
- **Correction sweep:** Checked both supplier form entry points, the shared save call, existing code displays and seed callers. The shared form covers list and detail views.
- **Rework:** None.
- **Validation:** Production build with typecheck, design lint, browser suite in both themes, supplier rollback SQL, overlapping supplier saves and business isolation passed locally. The migration passed on the original schema and after the published shop-production migration.
- **Design review:** Design lint and visual checks passed for the New supplier and Edit supplier dialogs in both themes. Both use shared Glazed controls and tokens, one primary save action, sentence-case copy, labeled fields, visible focus, an accessible dialog title and close button, and the shared danger color for validation. Deviations and approved exceptions: none for this change.
- **Follow-ups:** Apply the migration before frontend publication.



### 2026-12-01: Adapt estimated costs and payables to current GitHub main (Codex)
- **What:** Rebased the local cost-account migration and Team 8 historical finance scripts on teammate changes through `2abdec2`, giving the migration the next unused version after product photos. Added term-based ACH settlements for simulated supplier bills, a catch-up for currently overdue invoices and a data rollback script.
- **Why:** The user requested a fresh pull and local-only adaptation while teammates' updates are preserved.
- **How:** Kept current auth, MRP, item-photo, and replenishment work. Estimated overhead is paid from cash; supplier bills are paid five days after 30-day terms, while not-yet-due bills remain open. Catch-up uses the normal AP payment RPC and tags its journal rows for precise reversal.
- **Files:** Cost-account migration, Team 8 estimated-cost, day-simulation, overdue-bill and undo scripts, README, ARCHITECTURE, CONTRACT, PROGRESS and November archive.
- **Preferences learned:** Keep this cost work local until the user requests online deployment.
- **Correction sweep:** The Sales report and P&L continue to include direct production labor and packaging consistently.
- **Rework:** Git autostash found documentation conflicts and a migration timestamp collision with the incoming product-photo migration; resolved using the latest branch docs and a new migration version. Finance changes stay limited to Team 8's simulated suppliers and costs.
- **Validation:** Fast-forwarded local main from `21a79b2` to `2abdec2`. Manually reviewed payment timing, overdue-only catch-up, cash/AP journal entries, simulation scope and tagged rollback; removed a duplicate variable declaration found in final review. No tests or hosted writes performed.
- **Design review:** No UI changes or design exceptions.
- **Follow-ups:** Review the local estimate and payment assumptions before any later deployment.


### 2026-12-01: Refresh material plans after local selling changes (Codex)
- **What:** Added immediate local MRP refresh after successful sales-order creation, fulfillment and cancellation.
- **Why:** User sees no material-plan change while testing Team 8 sales orders.
- **How:** Include the whole MRP query domain in the shared successful-selling invalidation; retain existing SQL demand and production consumption rules.
- **Files:** Shared selling API, focused MRP browser verification, README, PROGRESS and November archive.
- **Preferences learned:** Successful order changes must refresh the plan without depending on a live socket; recorded in README Â§8.5.
- **Correction sweep:** Reviewed all helper callers (POS, sales-order create/fulfill/cancel/close and returns), customer checkout and the existing Realtime topic map.
- **Rework:** Earlier guidance checks used fixed server fixtures and did not exercise an actual order round trip with cached MRP. The new regression exercises that round trip and fails with the old helper.
- **Validation:** Old helper fails after actual mocked order placement. Patched helper passes all 18 focused scenarios: create/fulfill/cancel and fresh drivers in both themes with Websockets blocked, no cache expiry/polling and no document reload. Production build/typecheck, design lint, 114 JS/13 TS tests and full both-theme browser suite pass. SQL source audit confirms existing demand/consumption rules; no backend migration or live data changes. Pages run 46789410696 succeeded and the served selling API includes the corrected invalidation.
- **Design review:** No UI or theme changes; existing components and tokens retained.
- **Follow-ups:** Release complete. Await exact Team 8 order details for any remaining data-specific diagnosis.


### 2026-12-02: Publish product photos to GitHub Pages (Codex)
- **What:** Pushed commit `1cd04b1` with customer-facing product photos and published it to GitHub Pages.
- **Why:** The user requested pushing the changes to GitHub and deploying them.
- **How:** Rebased the feature on current GitHub main, preserving incoming MRP and signup updates. Both real and demo Supabase migrations had already been applied.
- **Files:** Product photo app components and styles, README, PROGRESS and Supabase migration records.
- **Preferences learned:** Product images should use the owner's actual product photos; no generated imagery.
- **Correction sweep:** Preserved concurrent GitHub MRP and customer signup improvements during rebase.
- **Rework:** Resolved README/PROGRESS conflicts by retaining both feature and incoming release documentation.
- **Validation:** Push succeeded; Pages run 46786884298 completed successfully; public site returned HTTP 200. Supabase migration histories were previously confirmed on both projects. No local tests run for this deployment.
- **Design review:** Glazed components and tokens retained; Title Case photo labels use the approved `ds-exception:` documented in README Â§8.1. No other deviations.
- **Follow-ups:** Upload the shop's actual product images in Items â†’ Details; verify the live photo and customer signup flows.


## Archive Index
- `docs/progress-archive/2026-11.md`
- `docs/progress-archive/2026-12.md`

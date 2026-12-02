# PROGRESS.md: ERP Project (GSCM 401)

> **Read this file, `README.md` and `design-system/DESIGN_SYSTEM.md` before any edit. Update this file after every edit.** Full rules: README.md Â§9.
> **Size rules:** no more than 10 entries in Recent Changes and 300 lines. Status sections are snapshots.

## Current Status
**2026-12-01: Local selling changes now invalidate the material plan.** Added MRP to the shared selling invalidation helper, refreshing cached weekly requirements and order drivers after successful create/fulfill/cancel without waiting for Realtime or fallback polling. SQL audit confirms placed donut orders create recipe demand, fulfilled orders leave it, and ingredients are issued during production. Old-code browser reproduction and patched order lifecycle pass in both themes; build, design lint, 114 JS/13 TS tests and full browser suite pass. Commit a3271e5 is live on GitHub Pages: run 46789410696 succeeded; HTTP 200 and the referenced selling API include MRP invalidation. No live business records changed.

**2026-12-01: Material planning now explains its automatic suggestions and disabled action.** No demand, no purchased components and supply-covered demand have separate guidance. New Sales Order and Manual Purchase Order open the existing forms. Receiving-setting failures can be retried, and central production requires an active kitchen. No business records were changed. Production build/typecheck, design lint, 114 JS tests, 13 TS tests and full browser checks pass. All 16 focused MRP/theme scenarios and mobile bounds pass. Source ad4ea57 is live on GitHub Pages (successful run 46785432230); HTTP 200 and the published MRP bundle include all new guidance.
**2026-12-02: Product photos are deployed to both Supabase projects and GitHub Pages.** GitHub Actions run 46786884298 succeeded for commit `1cd04b1`; the public site returns HTTP 200. Staff can upload and replace item photos; customer catalog cards and cart lines show them, with a placeholder when missing. Real and demo projects have migration `20261201000002_product_images`.

- Product image storage and path updates are scoped to business membership and item. The public demo's shop-production prerequisite remains default-off.
- Actual product photos still need to be uploaded by staff from Items â†’ Details.
**2026-12-01: Customer signup now validates email syntax and can retry loading shop access with the active session.** Supabase returned HTTP 400 validation_failed for an address accepted by the old form. The original failed response is unavailable.

**2026-12-01: Auto-replenish is fixed on GitHub Pages.** Suggestions are company-wide, and draft purchase orders use the selected receiving shop. The live Team 8 read returned zero suggestions for the default filters.

- The company-wide Auto-replenish suggestion fix is live (Pages run 46771684232). Hosted Team 8 checks found no eligible automatic suggestions and confirmed a saved manual draft. The manual ordering option and both unavailable states passed frontend verification.
**2026-12-01: Team 8 consolidation is live.** Glazed Team 8 has exactly three active shop locations: Provo, Orem and Salt Lake. Each shop holds ingredients and produces its own batches; separate kitchens are removed. Additional shops remain allowed. Existing kitchen inventory and all location-linked history are merged into the matching city shops.
- The estimated-cost implementation is adapted locally to the latest GitHub main. It adds about $523,000 in labeled assumptions across Juneâ€“November; direct production labor and packaging affect gross margin, while retail payroll and overhead affect operating income. Costs post as paid expenses against cash; simulated supplier bills are paid within terms and overdue bills are caught up. Nothing has been pushed, deployed or applied to hosted data.
- All 21 shop/flavor balances remain 30 fresh donuts: 210 per shop, 630 total. Inventory value remains $6,637.52 and matches the general ledger. Costs, stock, sales and journal postings passed exact preservation checks.
- Scoped private backup contains 145,077 Team 8 rows and shared schema metadata, with no Auth records. Local rehearsal and live atomic merge passed; proofs remain in ignored .env.shop-production/. Other businesses and public demo were not consolidated.
- Both projects now have 41 migrations through product photos; optional shop production remains off by default in the demo. Team 8's shop-production setting is enabled only for its real business. Manufactured kits, reports, MRP, discounts, registration and tenant boundaries are preserved.
- Source commit 406284e is published; GitHub Pages run 46767961438 succeeded. Live browser inventory/settings show only the three cities and allow new shops. Both-theme browser tests, build/typecheck/design lint, 113 JS and 13 TS tests pass. Local shop, kit, production report and MRP rollback suites pass. Authenticated Team 8-only live rollback verification covers shop production, ingredient consumption, shortage rollback, receiving, new-shop/kitchen rules and per-shop bake plans.

## In-flight Work
- Verify product photo upload/display and customer signup on the published site.
- Keep the estimated-cost migration and Team 8 posting local until the user requests online deployment.

## Next Steps
1. Verify product photo upload/display and complete the outstanding customer signup smoke on GitHub Pages.
2. Check the userâ€™s exact Team 8 order details if provided; the refresh fix is published and verified, while actual demand/stock counts remain uninspected.
3. Review the local Team 8 cost assumptions, overdue-bill catch-up and rollback scripts before deciding whether to deploy later.
4. Retain private backups and operation proofs. Replace estimated recipes and costs with measured values, and add street addresses when available.
5. Configure SMTP before staff invitations.

## Open Questions for the User
- Awaiting the tested Team 8 sales-order number, item, quantity and pickup date; no authenticated live order diagnosis is claimed.
- The Supabase response for the original failed customer signup is unavailable.

## Recent Changes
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

### 2026-12-01: Clarify automatic material plans and blocked purchasing (Codex)
- **What:** Added demand-specific empty states, visible disabled-action reasons, New Sales Order and Manual Purchase Order links.
- **Why:** Team 8 showed no planned orders and the user could not find how to create them.
- **How:** Explain automatic shortage generation using existing demand data; retry failed receiving settings and require a valid destination for its production mode.
- **Files:** MrpPage, useProductionLocations, focused MRP browser checks, README, PROGRESS and November archive.
- **Preferences learned:** Material planning must explain source inputs and disabled creation; recorded in README Â§8.5.
- **Correction sweep:** Reviewed the bulk and per-row MRP actions, empty/filter/error states and existing purchasing inputs; no artificial sales or stock changes.
- **Rework:** Installed missing seed-test dependencies. Visual review found the empty table clipped guidance on mobile; moved the message outside the scrolling table and gave the horizon selector its own row. No database migration indicated by the SQL audit.
- **Validation:** Production build/typecheck, design lint, 114 JS and 13 TS tests, full both-theme browser suite and all 16 focused MRP/theme scenarios under the Pages prefix pass. Focused checks verify demand/covered/error states, source navigation, exact shop/central bulk RPCs, forecast blocking and settings retry. No live business writes. Pages run 46785432230 succeeded; public HTTP 200 and new MRP guidance verified in the served bundle.
- **Design review:** Existing Glazed components/tokens retained. Reviewed desktop and 390px mobile no-demand/shortage screenshots in both themes; header actions and empty-state content fit without clipping. No design exceptions.
- **Follow-ups:** Release complete. Current authenticated Team 8 demand counts remain unconfirmed; the new live message explains its specific state.

### 2026-12-01: Validate customer email signup and recover shop access (Codex)
- **What:** Added email syntax validation, actionable signup errors and a retry for shop access after Auth creates a session.
- **Why:** Customer email signup showed a generic error. Hosted Supabase reproduced it with malformed email that the form accepted.
- **How:** Match the hosted validation response to the email field. Use session hydration for the first profile load and the current session for retry.
- **Files:** Auth provider, signup page, shared identity helper, signup verification, README, PROGRESS and progress archive.
- **Preferences learned:** None.
- **Correction sweep:** Checked customer signup on legacy and business-specific shop links, owner signup error handling and existing username and email sign-in.
- **Rework:** Browser fixtures mirror the legacy Auth error payload. Form tests model a hydrated session as the signal to open the shop.
- **Validation:** Live Auth returned HTTP 400 with validation_failed for malformed syntax. Disposable hosted email and username signup returned sessions, and synthetic accounts were cleaned up. The signup-only release passed the production build, design lint, all 114 JavaScript tests and the full browser suite under the GitHub Pages base path.
- **Design review:** Reviewed field validation and shop retry in both themes at desktop and mobile widths. The shared Glazed Alert, Button and TextField use their existing styles and tokens. No design exceptions.
- **Follow-ups:** Verify published behavior. The original failed response remains unavailable.

### 2026-12-01: Add customer-facing product photos (Codex)
- **What:** Added item photo upload/replacement, customer catalog/cart display and placeholder, plus the business-scoped public storage bucket, customer image RPC and role-checked photo-path update RPC.
- **Why:** Customers need to see photos of the products offered.
- **How:** One public product image per item, owner/admin/manager upload, strict business/item path checks, JPEG/PNG/WebP up to 5 MB. Photo updates use a narrow RPC because existing item-row writes are manager-only; replacement upload metadata allows immediate revalidation.
- **Files:** Item editor, product photo component, customer catalog/cart, items and portal CSS, domain types, RPC, migration, README and CONTRACT.
- **Preferences learned:** Use owner-provided product photos; no generated product imagery.
- **Correction sweep:** N/A.
- **Rework:** None.
- **Validation:** Production migration applied; demo migrations 20261201000001 (default-off prerequisite) and 20261201000002 applied. Remote migration histories confirmed. `sh scripts/check-design.sh --all` passed; no tests were run locally.
- **Design review:** Glazed Button/Alert and token-based surfaces, borders and radii; tokens work in both themes. Title Case photo labels follow the user preference, marked `ds-exception:` and logged in README Â§8.1. No other deviations.
- **Follow-ups:** Push frontend changes to GitHub main and verify Pages.

### 2026-12-01: Add manual ordering to Auto-replenish (Codex)
- **What:** Added a New purchase order action and explained the empty and already-drafted suggestion states.
- **Why:** Team 8 had zero eligible automatic suggestions and needed a way to choose items manually from the same screen.
- **How:** Reused the existing purchasing routes, draft form and Glazed components. The draft form defaults to the selected shop in shop-production mode.
- **Files:** Auto-replenish page, browser verification, README, PROGRESS and the November archive.
- **Preferences learned:** Open the manual form from Auto-replenish when automatic ordering is unavailable. Recorded in README Â§8.5.
- **Correction sweep:** Checked the existing manual entry points and both automatic draft RPC paths.
- **Rework:** Built from the published source in an isolated checkout to preserve concurrent local edits.
- **Validation:** Hosted read-only check confirmed zero eligible suggestions and an existing manual draft. Browser suite passed in both themes, including manual draft creation at Orem, the draft-list link, empty and error states, and both automatic draft RPCs. Build, typecheck, design lint, 113 JavaScript tests and whitespace checks passed.
- **Design review:** Reviewed empty and already-drafted states in light and dark using the shared Glazed Button, Alert and EmptyState.
- **Follow-ups:** Verify Pages publication.

### 2026-12-01: Restore Auto-replenish in shop production (Codex)
- **What:** Fixed the company-wide suggestion request and displayed the retry state without an empty-stock message on failure.
- **Why:** The Team 8 rollout added a location argument that the suggestion function does not accept.
- **How:** Use the two source filters and horizon for suggestions. Supply the selected receiving shop to draft creation.
- **Files:** Auto-replenish page, browser regression suite, README, PROGRESS and the November archive.
- **Preferences learned:** None.
- **Correction sweep:** Checked the single suggestion caller and both draft RPC paths.
- **Rework:** Built on current GitHub main in an isolated checkout to preserve unrelated local edits.
- **Validation:** Full browser suite, build/typecheck, design lint, 113 JS tests and the shop-production rollback suite passed. Browser coverage checks exact RPC arguments, retry, cached results on error, empty success and both receiving modes. Pages run 46771684232 published commit 204ae41 and the public site served the corrected bundle. The authenticated Team 8 read passed in a read-only transaction. The browser connection blocked the signed-in page check.
- **Design review:** Reviewed success and error screens in both themes with existing Glazed components and tokens.
- **Follow-ups:** None. The release required only frontend changes.

### 2026-12-01: Consolidate Team 8 into three shop locations (Codex)
- **What:** Published shop production and merged all Team 8 kitchens into Provo, Orem and Salt Lake, including ingredients and location-linked history.
- **Why:** User wants three city locations throughout Team 8 and permits additional shops when needed.
- **How:** Optional per-business production mode, per-shop bake plans/ingredient checks/receiving, scoped backup and atomic FK remapping with exact stock/cost/sales/accounting assertions. Historical internal transfers remain audit records.
- **Files:** Shop-production migration, Team 8 admin tooling, affected workflows, browser/SQL tests, README, CONTRACT, archive and PROGRESS.
- **Preferences learned:** Team 8 only; merge history; no separate kitchens; allow additional shops. Recorded in README Â§8.5.
- **Correction sweep:** Production, forecast, purchasing, MRP, receiving, inventory, transfers, settings and current documentation follow shop production for Team 8; other businesses retain configured workflows.
- **Rework:** Automatic review rejected a broad backup; used only Team 8 rows and shared metadata, no Auth records. Integrated the newer kit/report/discount release. Hosted migration ownership assignment uses a temporary schema grant restored within its transaction. Live rollback fixture selects an unused date to preserve an existing user bake plan.
- **Validation:** Scoped restore/rehearsal and live merge pass. All 21 balances remain 30 donuts; $6,637.52 inventory matches GL; costs, sales and journals preserved. 113 JS/13 TS tests, build/typecheck/design lint and both-theme browser checks pass. Local shop/legacy, kit/report/MRP SQL checks pass; live Team 8-only rollback workflow checks pass. Source commit 406284e and successful Pages run 46767961438 verified; live inventory/settings show three shops.
- **Design review:** Existing Glazed components and tokens retained; light/dark production, bake-plan and location screens reviewed. No new design exceptions.
- **Follow-ups:** Retain ignored backup/proofs. No consolidation work remains. Original workspace now includes the released source and passes typecheck; original index conflicts and unrelated tooling changes remain preserved.

### 2026-12-01: Add current Team 8 donut inventory (Codex)
- **What:** Added 30 fresh donuts per flavor at each Team 8 shop: Provo 210, Orem 210, Salt Lake 210; 630 total through 21 completed batches and three transfers.
- **Why:** User requested current finished inventory after the historical closing waste cleared donuts.
- **How:** Scoped atomic SQL, rollback rehearsal by default, run marker, component consumption, per-shop delta checks, balanced journals and restored temporary permission inheritance.
- **Files:** scripts/admin/team8-donut-stock.sql, team8-import.mjs, README and PROGRESS; private operation proofs.
- **Preferences learned:** One-time current stock of 30 per flavor in Provo/Orem/Salt Lake; recorded in README Â§8.5.
- **Correction sweep:** Historical verifier now checks the historical closing ledger instead of requiring current finished balances to remain zero; historical closing records stay intact.
- **Rework:** Reuse the previously verified temporary Auth-access workaround, revoked before commit.
- **Validation:** Preflight zero balances; full rollback rehearsal and atomic live commit passed. Independent post-commit check confirms all 21 shop/flavor balances at 30, zero ledger mismatches and temporary membership removed. Journals balanced and other-business inventory preserved in transaction. Syntax/whitespace checks pass. No UI changes or design exceptions.
- **Follow-ups:** None for this addition. Existing hosted executor permission repair remains separate work; no history replay or permanent permission changes.



## Archive Index
- `docs/progress-archive/2026-11.md`


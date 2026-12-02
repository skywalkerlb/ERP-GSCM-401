# PROGRESS.md: ERP Project (GSCM 401)

> **Read this file, `README.md` and `design-system/DESIGN_SYSTEM.md` before any edit. Update this file after every edit.** Full rules: README.md §9.
> **Size rules:** no more than 10 entries in Recent Changes and 300 lines. Status sections are snapshots.

## Current Status
**2026-12-01: Material planning now explains its automatic suggestions and disabled action.** No demand, no purchased components and supply-covered demand have separate guidance. New Sales Order and Manual Purchase Order open the existing forms. Receiving-setting failures can be retried, and central production requires an active kitchen. No business records were changed. Production build/typecheck, design lint, 114 JS tests, 13 TS tests and full browser checks pass. All 16 focused MRP/theme scenarios and mobile bounds pass. Source ad4ea57 is live on GitHub Pages (successful run 46785432230); HTTP 200 and the published MRP bundle include all new guidance.
**2026-12-01: Product photo support is deployed to both Supabase projects.** Staff can upload and replace an item photo; catalog cards and cart lines show it, with a placeholder when missing. The real project has migration `20261201000002_product_images`; the public demo has the same migration plus its previously pending, default-off shop-production prerequisite.

- GitHub publication is still pending; pushing main will publish the frontend through Pages.
- The image bucket serves sellable product photos; manager upload policies and each image path are scoped to business membership and item. Upload authorization does not depend on a custom CORS header.
**2026-12-01: Customer signup now validates email syntax and can retry loading shop access with the active session.** Supabase returned HTTP 400 validation_failed for an address accepted by the old form. The original failed response is unavailable.

**2026-12-01: Auto-replenish is fixed on GitHub Pages.** Suggestions are company-wide, and draft purchase orders use the selected receiving shop. The live Team 8 read returned zero suggestions for the default filters.

- The company-wide Auto-replenish suggestion fix is live (Pages run 46771684232). Hosted Team 8 checks found no eligible automatic suggestions and confirmed a saved manual draft. The manual ordering option and both unavailable states passed frontend verification.
**2026-12-01: Team 8 consolidation is live.** Glazed Team 8 has exactly three active shop locations: Provo, Orem and Salt Lake. Each shop holds ingredients and produces its own batches; separate kitchens are removed. Additional shops remain allowed. Existing kitchen inventory and all location-linked history are merged into the matching city shops.
- All 21 shop/flavor balances remain 30 fresh donuts: 210 per shop, 630 total. Inventory value remains $6,637.52 and matches the general ledger. Costs, stock, sales and journal postings passed exact preservation checks.
- Scoped private backup contains 145,077 Team 8 rows and shared schema metadata, with no Auth records. Local rehearsal and live atomic merge passed; proofs remain in ignored .env.shop-production/. Other businesses and public demo were not consolidated.
- Both projects now have 41 migrations through product photos; optional shop production remains off by default in the demo. Team 8's shop-production setting is enabled only for its real business. Manufactured kits, reports, MRP, discounts, registration and tenant boundaries are preserved.
- Source commit 406284e is published; GitHub Pages run 46767961438 succeeded. Live browser inventory/settings show only the three cities and allow new shops. Both-theme browser tests, build/typecheck/design lint, 113 JS and 13 TS tests pass. Local shop, kit, production report and MRP rollback suites pass. Authenticated Team 8-only live rollback verification covers shop production, ingredient consumption, shortage rollback, receiving, new-shop/kitchen rules and per-shop bake plans.

## In-flight Work
- Customer signup published-site smoke verification remains a prior follow-up.
- Product photo frontend publication and Pages verification remain in flight.

## Next Steps
1. Verify product photo upload/display and complete the outstanding customer signup smoke on GitHub Pages.
2. Review the material-plan message when current Team 8 demand is available; no authenticated live shortage diagnosis is claimed.
3. Retain private backups and operation proofs. Replace estimated recipes and costs with measured values, and add street addresses when available.
4. Configure SMTP before staff invitations.

## Open Questions for the User
- The user confirmed Glazed Team 8 / real business. Current MRP summary counts have not been provided, so no authenticated live shortage diagnosis is claimed.
- The Supabase response for the original failed customer signup is unavailable.

## Recent Changes
### 2026-12-01: Clarify automatic material plans and blocked purchasing (Codex)
- **What:** Added demand-specific empty states, visible disabled-action reasons, New Sales Order and Manual Purchase Order links.
- **Why:** Team 8 showed no planned orders and the user could not find how to create them.
- **How:** Explain automatic shortage generation using existing demand data; retry failed receiving settings and require a valid destination for its production mode.
- **Files:** MrpPage, useProductionLocations, focused MRP browser checks, README, PROGRESS and November archive.
- **Preferences learned:** Material planning must explain source inputs and disabled creation; recorded in README §8.5.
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
- **Design review:** Glazed Button/Alert and token-based surfaces, borders and radii; tokens work in both themes. Title Case photo labels follow the user preference, marked `ds-exception:` and logged in README §8.1. No other deviations.
- **Follow-ups:** Push frontend changes to GitHub main and verify Pages.

### 2026-12-01: Add manual ordering to Auto-replenish (Codex)
- **What:** Added a New purchase order action and explained the empty and already-drafted suggestion states.
- **Why:** Team 8 had zero eligible automatic suggestions and needed a way to choose items manually from the same screen.
- **How:** Reused the existing purchasing routes, draft form and Glazed components. The draft form defaults to the selected shop in shop-production mode.
- **Files:** Auto-replenish page, browser verification, README, PROGRESS and the November archive.
- **Preferences learned:** Open the manual form from Auto-replenish when automatic ordering is unavailable. Recorded in README §8.5.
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
- **Preferences learned:** Team 8 only; merge history; no separate kitchens; allow additional shops. Recorded in README §8.5.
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
- **Preferences learned:** One-time current stock of 30 per flavor in Provo/Orem/Salt Lake; recorded in README §8.5.
- **Correction sweep:** Historical verifier now checks the historical closing ledger instead of requiring current finished balances to remain zero; historical closing records stay intact.
- **Rework:** Reuse the previously verified temporary Auth-access workaround, revoked before commit.
- **Validation:** Preflight zero balances; full rollback rehearsal and atomic live commit passed. Independent post-commit check confirms all 21 shop/flavor balances at 30, zero ledger mismatches and temporary membership removed. Journals balanced and other-business inventory preserved in transaction. Syntax/whitespace checks pass. No UI changes or design exceptions.
- **Follow-ups:** None for this addition. Existing hosted executor permission repair remains separate work; no history replay or permanent permission changes.

### 2026-11-30: Populate Team 8 production catalog and six-month history (Codex)
- **What:** Imported 18 ingredients, seven donuts/recipes, four drinks, Provo/Orem/Salt Lake shops and linked kitchens; 157 trading days per shop of connected purchasing, production, transfers, sales and closing waste.
- **Why:** User approved estimated master data/opening stock and six months of simulated history at 700 donuts plus 100 drinks per shop per open day.
- **How:** Private consistent 51-table/105-function backup restored locally; final-source replay and idempotency passed. Additive business-scoped RPC import committed atomically; manifest records 144,470 changes. Refreshed database statistics after bulk load.
- **Files:** scripts/admin/team8-import.mjs, team8-day.sql, README, PROGRESS and archive; ignored backup/manifests/proofs.
- **Preferences learned:** Monday–Saturday 6 AM–2 PM America/Denver, blank street addresses, approved prices/recipes; simulation exception recorded in README §8.5.
- **Correction sweep:** Replaced earlier volume assumptions throughout the catalog/history generator and recorded the final values centrally.
- **Rework:** Production requires kitchens. Live attempts rolled back on missing Auth schema access; final rehearsal reproduced drift and proved temporary permission inheritance is fully revoked before commit. Existing access defect remains. Preserved prior conflicted handoff verbatim before consolidating PROGRESS.
- **Validation:** 329,700 donuts/47,100 drinks; exact daily counts; no negative stock, unbalanced journals, ledger/cost discrepancies or leftover donuts. Other-business fingerprints preserved. Follow-up 51-table comparison preserved original business/account records except concurrent Auth updated_at changes. Typecheck, syntax, calendar/catalog checks and whitespace checks pass. Completion documentation rechecked after the final README update; no further production writes.
- **Design review:** No UI changes or design exceptions. Verified live Items (29), Inventory ($6,637.52 matching GL), Dashboard, Production (3,297 completed), Sales and Reports in signed-in Team 8 session. Slow initial loading resolved in a clean session after statistics refresh.
- **Follow-ups:** Existing executor permission repair; measured recipes/addresses; simulated AP remains unpaid. Import and live verification complete. An initial assertion printed excess account metadata; later comparisons keep values private and report field names only.


### 2026-11-30: Deploy full pending release (Codex)
- **What:** Published all pending production/MRP, email signup, navigation and discount changes to GitHub main/Pages and both Supabase projects.
- **Why:** The user requested all changes pushed and published, including Supabase updates where needed.
- **How:** Integrated discount features and combined tests; retained production/signup/supplier work. Modernized legacy security fixtures, made the registration gate fixture independent of hosted configuration, and added a forward catalog planning fix after reproducing the timeout.
- **Files:** Pending application, migrations, verification suites, README, CONTRACT, PROGRESS and archive.
- **Preferences learned:** Publish all completed pending changes together for this release.
- **Correction sweep:** Preserved all existing changes and included the deferred discount feature; no backend reset or reseed.
- **Rework:** Existing SQL credentials replace CLI login. Waited for an unrelated import; backup/rehearsal lock contention aborted the fresh backup, so final steps run sequentially. Obsolete tests are aligned with tenancy.
- **Validation:** Build/design lint, 113 JS/13 TS tests and full both-theme/mobile browser suite pass. Real/demo production/MRP/BOM/discount/customer/access/isolation rollback checks pass; 84 demo and 79 real accounting/security checks pass. Actual cashier checkout verifies totals/stock/GL and stale-code rollback. All six live demo roles and updated APIs pass. All 39 migrations applied to both projects. Pages run 46571981494 succeeded; live site returns 200 and assets verify navigation/discount/email-signup updates. Obsolete installation bootstrap suite is superseded by tenant registration coverage.
- **Design review:** Shared Glazed components/tokens retained; documented Title Case exceptions include discount controls.
- **Follow-ups:** Release complete. Retain private backups and safety copies; SMTP remains an existing operational follow-up.

### 2026-11-30: Accept email addresses for customer signup (Codex)
- **What:** Allow email or username signup with normalized email sign-in and updated field guidance.
- **Why:** The user requested email addresses as usernames while retaining regular usernames.
- **How:** Send real email identities directly to Auth, preserving internal username identities, customer roles and business selection. Reserved internal email signup is rejected; no migration needed.
- **Files:** Shared identity helper, useAuth, AuthPages, auth tests, README, architecture, CONTRACT, PROGRESS and archive.
- **Preferences learned:** Email or username signup; recorded in README §8.5.
- **Correction sweep:** Updated current signup requirements throughout code and documentation; historical migrations/logs retained.
- **Rework:** Browser fixture now resolves the shop before opening signup and handles required-field labels; system Chrome substitutes for missing Playwright browser.
- **Validation:** 102 JS tests, production build (including typecheck), design lint and full mocked browser suite pass. Signup request/duplicate-error coverage and visual review pass in both themes on desktop/mobile using system Chrome outside the sandbox. Hosted signup was not mutated.
- **Design review:** Existing Glazed TextField and tokens retained; both themes reviewed at 1440px and 390px without overflow. No design exceptions.
- **Follow-ups:** Local only; no publication requested.

## Archive Index
- `docs/progress-archive/2026-11.md`

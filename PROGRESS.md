# PROGRESS.md: ERP Project (GSCM 401)

> **Read this file, `README.md` and `design-system/DESIGN_SYSTEM.md` before any edit. Update this file after every edit.** Full rules in README.md §9.
> **Size rules:** no more than 10 entries in Recent Changes and 300 lines. Status sections are snapshots.

## Current Status
**2026-12-01.** POS tax exemption, stockout handling, and supplier numbering are included in this release. Both Supabase projects have all 45 migrations, including checkout, supplier numbering and finance accounts. Team 8 shop operations, customer signup, product photos, and material planning refresh are published. Team 8 historical finance scripts remain available for separately authorized data operations.

## In-flight Work
- No pending application or database work for this release. GitHub Pages publishes from main.

## Next Steps
1. Upload product photos as needed and configure SMTP before staff invitations.

## Open Questions for the User
- The original failed signup response and specific Team 8 order for diagnosis remain unavailable.

## Recent Changes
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

### 2026-11-30: Correct false missing-progress hook reminders (Codex)
- **What:** Replaced command-name edit flags with before/after project-content checks and actual PROGRESS content tracking.
- **Why:** The user repeatedly saw a missing-log block after the required documentation had already been updated.
- **How:** Snapshot tracked/nonignored files with a versioned format, detect script/wrapped-tool log updates, recheck the log at Stop, and keep real unlogged edits pending across reads or commits. Preserve shared provider behavior, pull/fetch exemptions and the UI checklist.
- **Files:** scripts/ai-guard/guard.sh, scripts/verify/ai_guard.test.mjs, README.md, PROGRESS.md and progress archive.
- **Preferences learned:** Recognize completed documentation updates automatically; record rule in README §8.4.
- **Correction sweep:** All four AI integrations use the same corrected guard; searched every hook configuration and reminder implementation.
- **Rework:** npm/redirection heuristics caused false reminders; now used only for the pre-edit gate. Changing fingerprint ordering during the fix left a one-time stale UI flag; versioned snapshots prevent comparisons across format upgrades.
- **Validation:** All 18 isolated hook regression tests pass, covering missing-log enforcement, indirect/wrapped updates, later validation and ignored output, read/touch false acknowledgments, omitted post events, staging/commits, pull exemptions/compound commands, owned README updates, UI checklist, snapshot format upgrades and all four providers. Design lint, shell syntax and whitespace checks pass.
- **Design review:** No application UI files changed and no design exceptions were added. Design lint passes; the UI-review reminder remains active for genuine UI edits.
- **Follow-ups:** Fix active locally; include in next requested Git synchronization. No database/frontend release required.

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

## Archive Index
- `docs/progress-archive/2026-11.md`

# PROGRESS.md: ERP Project (GSCM 401)

> **Read this file, `README.md` and `design-system/DESIGN_SYSTEM.md` before any edit. Update this file after every edit.** Full rules: README.md §9.
> **Size rules:** no more than 10 entries in Recent Changes and 300 lines. Status sections are snapshots.

## Current Status
**2026-12-01:** Team 8 shop-production migration applied to real production (40 migrations). App changes are verified locally; publishing and atomic kitchen-to-shop consolidation remain in flight. Scoped backup and merge rehearsal preserve all history and 30 donuts per flavor at each shop. Other businesses/demo unchanged.

**As of 2026-11-30.** The full pending release is integrated: production/MRP, managed discounts, email/username signup and navigation wording. Both real and demo Supabase projects now have all 39 migrations. All source changes are pushed to main and live on [Glazed](https://skywalkerlb.github.io/ERP-GSCM-401/). Pages run 46571981494 successfully published source/release commit 0d97b08; the release branch retains source commit 9f24eb7 as a safety copy.
- Build, design lint, 113 JS tests, 13 TS tests and the full both-theme/mobile browser suite pass.
- Hosted production/MRP/BOM/discount/access/customer/tenant-isolation rollback suites pass; post-deployment accounting/security checks pass (84 demo, 79 real; real has no seeded stock in the default business). Actual authenticated discount checkout verifies stock, COGS, balanced GL and atomic stale-rate rejection.
- Catalog planning fix resolves fixture timeout: full portal suite is about 4 seconds on demo and 1.4 seconds on real; live demo catalog is 358ms. All six live demo roles and report/discount APIs pass.
- Existing import completed without interruption. Verified private real/demo backups, including real-final.dump after the import, remain in ignored .env.tenancy-backups/20261130-full-release/. Registration remains enabled only on real; SMTP for staff invitations remains deferred.

## In-flight Work
- Team 8 shop consolidation: latest-release integration, rehearsal and publication underway.

## Next Steps
1. Verify latest-compatible shop migration, scoped merger and UI; deploy and verify Team 8.
2. Owners configure their business; configure SMTP before staff invitations. No release deployment work remains.

## Open Questions for the User
- Scope confirmed: Team 8 only; merge history; allow additional shops. No consolidation questions remain. Project due date remains unspecified.

## Recent Changes
### 2026-12-01: Consolidate Team 8 into three shop locations (Codex)
- **What:** Implementing per-shop production and full kitchen-to-shop inventory/history merger for Team 8.
- **Why:** User wants only Provo, Orem and Salt Lake throughout Team 8, with additional shops allowed if needed.
- **How:** Compatible per-business setting, shop production/bake plans/receiving, scoped atomic location remap with accounting/stock preservation and local rehearsal.
- **Files:** Backend migration/admin tooling, affected frontend workflows, contract, README and PROGRESS.
- **Preferences learned:** Team 8 only; merge history; no separate kitchens; permit new shops; preserve other businesses/demo.
- **Correction sweep:** Located kitchen assumptions in production, forecast, purchasing, MRP, stock, settings and copy; update them consistently for Team 8 while keeping legacy businesses compatible.
- **Rework:** Automatic review rejected a cross-business/Auth backup; switched to Team 8-only rows and shared schema metadata, with no Auth records. Integrated newer released kit/report/discount features. Initial hosted migration rolled back on function-owner schema privilege; assign ownership with transaction-local grant restoration.
- **Validation:** Scoped Team 8 backup completed (145,077 rows, no Auth records). Backend migration adds per-business shop mode, shop bake plans, receiving-location replenishment and existing hosted executor permissions. Frontend workflows now use the business production mode; Team 8 ingredient checks are per-shop and receiving defaults follow the selected shop. Local merger preservation assertions passed (costs, stock, journals, sales, 30 donuts per flavor retained); authenticated/legacy workflow SQL tests passed (shop BOM use, isolation, short-stock rollback, bake release/day, selected-shop replenishment, new shops and actor identity). Both-theme browser checks, 113 JS tests, typecheck, production build and design lint pass. Visual review completed; screenshot animations disabled to capture fully opened dialogs. Prior conflict marker text in archive indented for valid Git checks; no production location changes yet. Latest release integration preserves manufactured kits, reporting and discounts.
- **Follow-ups:** Publish the verified frontend, run atomic Team 8 merge and verify live operations.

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

### 2026-11-30: Remove navigation wordmark punctuation (Codex)
- **What:** Changed the top-left navigation brand to "Glazed" on desktop and the mobile drawer.
- **Why:** The user requested removal of the exclamation point.
- **How:** Updated the shared staff shell brand and removed its obsolete design exception.
- **Files:** src/app/AppShell.tsx, README.md, PROGRESS.md and progress archive.
- **Preferences learned:** Navigation branding has no exclamation point, replacing the earlier sidebar exception.
- **Correction sweep:** Searched project branding and exception references; fixed the single UI instance and both current README references. Historical logs retained.
- **Rework:** None.
- **Validation:** Source sweep and design lint; no styling or behavior changes.
- **Design review:** Shared SidebarNav and theme tokens retained for both themes; no design exceptions.
- **Follow-ups:** Local change only; preserve unrelated in-flight work.

### 2026-11-30: Pull GitHub updates and preserve local work (Codex)
- **What:** Fast-forwarded main from 26d21b2 to 31ac53e and reapplied existing local work.
- **Why:** The user requested a git pull.
- **How:** Used Git autostash; reconciled progress-log conflicts by retaining both histories and combining current work snapshots.
- **Files:** PROGRESS.md and docs/progress-archive/2026-11.md; other existing local edits preserved.
- **Preferences learned:** None.
- **Correction sweep:** N/A.
- **Rework:** Autostash application conflicted in two documentation files; resolved without changing feature code.
- **Validation:** Checked Git conflict state, synchronization, whitespace and documentation markers; no application changes authored.
- **Design review:** No UI changes or design exceptions.
- **Follow-ups:** Continue production verification and deferred discount rollout; retain the safety stash until local work is accepted.

### 2026-11-30: Publish supplier scorecard and lead-time improvements (Codex)
- **What:** Removed Suppliers subtitle; added fixed Watch=75/Excellent=90 guides, matching metric windows and fifth Average Actual Lead Time boxes on overall/detail pages with quoted averages underneath.
- **Why:** The user requested these supplier changes and asked to push them to GitHub.
- **How:** Shared Glazed StatCard and 180-day window; individual values use the database scorecard view, overall values average qualifying POs sent to first receipt, weighting each PO equally across active suppliers. Existing PO events invalidate the data query.
- **Files:** Supplier pages/API/helper/metric, generic date filter, supplier/browser checks, README, PROGRESS and archive.
- **Preferences learned:** Database-backed fifth metric, true timeframe, quote context and Title Case names recorded in README §8.1/§8.2.
- **Correction sweep:** Both supplier views share the metric component/window; prior title, guide and timeframe changes included.
- **Rework:** Prepared an independent release from origin/main to preserve deferred discount deployment and unrelated local tooling.
- **Validation:** Implementation build/typecheck/design lint, four focused calculation/window tests and full both-theme/mobile browser suite pass. Exact supplier-only release typecheck, build, design lint, four focused tests and full browser suite also pass. Shared tokens/components retained; Title Case is the documented exception.
- **Follow-ups:** Push main and verify Pages. No database/schema changes are required; discount rollout remains deferred.

### 2026-11-30: Publish per-receipt quantities independently (Codex)
- **What:** Added QTY Recieved to PO Receipt history; each row sums only that receipt’s quantities using Glazed QtyCell with dozen conversion disabled.
- **Why:** The user requested the receipt quantity display and asked to push it while deferring Supabase sign-in for about an hour.
- **How:** Prepared an isolated release from origin/main containing only this column and its documentation. Discount changes and local tooling remain separate; no database migration is needed.
- **Files:** src/features/purchasing/PurchaseOrderPage.tsx, README.md, PROGRESS.md and progress archive.
- **Preferences learned:** Exact heading QTY Recieved (README §8.2; approved §8.1 exception).
- **Correction sweep:** N/A
- **Rework:** None
- **Validation:** Exact receipt-only release typecheck, production build, design lint and whitespace checks pass. No tokens, layout styles or API behavior changed; both themes use shared DataTable/QtyCell styles.
- **Follow-ups:** Verify main push and Pages publication. Discount rollout remains pending user sign-in; no Supabase mutation occurred.

### 2026-11-25: Verify hosted executor access (Codex)
- **What:** Applied executor role membership and tenant policy migrations on demo only.
- **Why:** Hosted Supabase does not permit direct Auth schema usage grants to the custom executor.
- **How:** Demo production, BOM, MRP, access and business-isolation rollback checks passed; customer catalog test timed out and broad legacy assertions returned findings requiring review.
- **Files:** Three executor migrations, security assertion, CONTRACT and PROGRESS; demo migration history.
- **Preferences learned:** None.
- **Correction sweep:** N/A.
- **Rework:** Retained tenant-scoped system behavior and granted the policy access to its boolean system check.
- **Design review:** No UI changes or design exceptions.
- **Follow-ups:** Investigate catalog performance and assertion findings before deploying real database or publishing frontend. Demo report may be incompatible with the published frontend. Private backups retained in .env.tenancy-backups/20261125-production/.

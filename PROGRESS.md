# PROGRESS.md: ERP Project (GSCM 401)

> **Read this file, `README.md` and `design-system/DESIGN_SYSTEM.md` before any edit. Update this file after every edit.** Full rules: README.md §9.
> **Size rules:** no more than 10 entries in Recent Changes and 300 lines. Status sections are snapshots.

## Current Status
**As of 2026-11-30.** The full pending release is integrated: production/MRP, managed discounts, email/username signup and navigation wording. Both real and demo Supabase projects now have all 39 migrations. All source changes are pushed to main and live on [Glazed](https://skywalkerlb.github.io/ERP-GSCM-401/). Pages run 46571981494 successfully published source/release commit 0d97b08; the release branch retains source commit 9f24eb7 as a safety copy.
- Build, design lint, 113 JS tests, 13 TS tests and the full both-theme/mobile browser suite pass.
- Hosted production/MRP/BOM/discount/access/customer/tenant-isolation rollback suites pass; post-deployment accounting/security checks pass (84 demo, 79 real; real has no seeded stock in the default business). Actual authenticated discount checkout verifies stock, COGS, balanced GL and atomic stale-rate rejection.
- Catalog planning fix resolves fixture timeout: full portal suite is about 4 seconds on demo and 1.4 seconds on real; live demo catalog is 358ms. All six live demo roles and report/discount APIs pass.
- Existing import completed without interruption. Verified private real/demo backups, including real-final.dump after the import, remain in ignored .env.tenancy-backups/20261130-full-release/. Registration remains enabled only on real; SMTP for staff invitations remains deferred.

## In-flight Work
- None for this release. All pending application changes and required Supabase updates are deployed and verified.

## Next Steps
1. Retain private backups, release branch and safety stash.
2. Owners configure their business; configure SMTP before staff invitations. No release deployment work remains.

## Open Questions for the User
- None for the completed release. The unrelated import finished without intervention. Project due date remains unspecified.

## Recent Changes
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

### 2026-11-25: Expand production, stocked kits and reporting (Codex)
- **What:** Added active shop production, manufactured-kit stock handling, planned-kit MRP demand, and an all-status production report grouped by item; simplified production forms and added browser and rollback test coverage.
- **Why:** Meet production order requirements while keeping a simple workflow and preventing double consumption or mixed-unit metrics.
- **How:** Added ordered migrations and updated UI, API types, report, architecture, documentation and tests. Build, typecheck, design lint, eight MRP tests and both-theme browser regression pass. Disposable local PostgreSQL rollback suites pass for production kits, production report, BOM consumption, MRP, customer portal and business isolation. The six migrations are applied to demo only; the customer catalog test timed out and legacy assertion findings need review.
- **Files:** Production and MRP features, domain types, six migrations, production kit and report SQL tests, browser verification, README, CONTRACT, architecture, archive and PROGRESS.
- **Preferences learned:** Scrap cost is expensed; ordinary kits are assembled at sale and manufactured kits sell from finished stock. Report range uses creation dates.
- **Correction sweep:** N/A.
- **Rework:** Added manufactured-kit MRP drivers to avoid exploding already-stocked kit sales. Hosted demo rollback testing exposed missing Auth schema usage for the existing executor role; a direct grant was ineffective under hosted schema ownership; role membership and a system-session policy adjustment pass isolation and access tests, but customer catalog verification timed out.
- **Design review:** Existing Glazed controls and tokens retained; browser regression covers both themes. No new design exceptions.
- **Follow-ups:** Demo has migrations 20261125000001–006; real database and frontend remain unchanged. Diagnose catalog timeout and review assertion results before continuing. Private backups are in .env.tenancy-backups/20261125-production/.

### 2026-11-25: Simplify production order entry (Codex)
- **What:** Generalized production location and quantity labels, added explicit defect reason selection and displayed actual issued components.
- **Why:** Support in-house processing beyond donuts and make production records easier to understand.
- **How:** Reused Glazed controls, retained automatic scrap quantities and blocked known shortages.
- **Files:** ProductionPage.tsx, ProductionDetailPage.tsx, PROGRESS.md.
- **Preferences learned:** None.
- **Correction sweep:** N/A.
- **Rework:** None.
- **Design review:** Existing Glazed controls and tokens retained; browser checks cover both themes.
- **Follow-ups:** See integrated production entry above for verification and rollout status.

### 2026-11-20: Implement and deploy independent business registration (Codex)
- **What:** Shipped public owner registration, independent businesses/memberships, switching, shareable shops and a compact login with expandable demo access.
- **Why:** Anyone needs to create their own business from login, with fewer words on the screen.
- **How:** Applied four tenant migrations and deployed People/onboarding to both projects after backup-restore rehearsals and exact original-data/credential fingerprint checks. Enabled real registration only after frontend and isolation validation. 95 JS/13 TS tests, build/typechecks, design lint, both-theme browser regressions and five rollback SQL suites pass; actual SQL covers 216 actor/target/requested-role assignments, 36 self changes and 36 invitation combinations. Live two-business signup/switch/shop privacy, six demo roles and private-channel authorization pass. Pages run `44671980753` successfully published final feature commit `803ffdd`; local main is synchronized.
- **Files:** Tenant migrations/APIs, auth/routes/shop links, shared shell/storage/realtime, reset guards, verification suites, README, architecture, CONTRACT and PROGRESS.
- **Preferences learned:** Independent businesses per login, owner signup without setup code/email verification, concise login and expandable demo; recorded in README §8.1/§8.5.
- **Correction sweep:** Replaced installation-wide owner setup, global credential management and public operational channels across frontend, APIs, SQL, scripts and current docs; preserved legacy shop links and isolated demo access.
- **Rework:** Rehearsal caught signup membership leakage and scoped-reset back-link cycles; fixed before rollout. Added whole-document refresh when a persisted membership is invalidated, matching explicit switching. Integrated concurrent deployment/CLI and authorized-retirement records without dropping source changes.
- **Design review:** Glazed components/tokens, visible labels/focus, one primary action, light/dark desktop/mobile reviewed. Long business/location names remain visible without horizontal overflow at 390px; wrapped staff/shop headers keep selectors usable. No new design exceptions; existing README §8.1 exceptions retained.
- **Follow-ups:** Retain ignored backups. Configure SMTP before real invitations. No automatic demo reset scheduled; no feature work remains.


## Archive Index
- `docs/progress-archive/2026-11.md`

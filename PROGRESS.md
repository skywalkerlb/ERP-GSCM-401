# PROGRESS.md: ERP Project (GSCM 401)

> **Read this file, `README.md` and `design-system/DESIGN_SYSTEM.md` before any edit. Update this file after every edit.** Full rules: README.md §9.
> **Size rules:** no more than 10 entries in Recent Changes and 300 lines. Status sections are snapshots.

## Current Status
**As of 2026-11-30.** Discount Codes is prepared on branch `codex/discount-codes` below Barcode Labels for owners/admins/managers, with create/edit/deactivate and database-backed POS verification: tenant catalog, manager save RPC, cashier resolver, seeded defaults, authoritative rates and stale-preview rejection. Migration and rollback role/tenant suite pass in isolated PGlite with actual application helpers and minimal fixtures; full inventory/accounting sale integration remains untested. Management/POS browser checks (desktop/mobile, both themes), build/design checks and all 106 JavaScript tests pass. No Supabase migration or live-site publication occurred; the feature is being pushed to a review branch because main auto-publishes. Independent business registration remains live on [Glazed](https://skywalkerlb.github.io/ERP-GSCM-401/).
- Permanent `wzsbtfzettxpczgulibd` and disposable demo `wnsimxaopjqwiajbiina` have all 30 migrations and current People/onboarding functions. Registration is enabled only on the real backend; both projects require private-only Realtime channels.
- Existing records, memberships and Auth credentials were preserved. Private backups were restored and migrated locally; fingerprints across all 73 original public/Auth tables matched before/after hosted migration. Backups/proofs are retained in ignored `.env.tenancy-backups/20261119-multibusiness/`.
- Public live signup created two independent businesses, switched between them and verified shop isolation; only temporary fixtures were removed. All six live demo roles pass entry, refresh and exit. Valid private channels subscribe; foreign topics and legacy public channels are rejected.
- 95 JavaScript and 13 TypeScript tests, build/typechecks, design lint, both-theme browser regressions and five rollback SQL suites pass. SQL includes the actual 216-case role matrix, cross-business reads/writes/FKs, signup privacy, scoped reset and stored Realtime topic boundaries.
- Final feature release `803ffdd` published successfully in Pages run `44671980753`, including mobile selectors and safe access-fallback refresh. Former backend was retired by a separate authorized operation; reset guards retain its ID. Staff invitation SMTP remains deferred.

## In-flight Work
- Discount work is prepared for GitHub on `codex/discount-codes`; local package/tooling changes are excluded from the feature commit. Hosted migration/live publication remain pending.

## Next Steps
0. Review/merge `codex/discount-codes` after backend readiness. Before hosted publication, rehearse both discount migrations and `scripts/verify/managed_discounts.sql` against a fully migrated disposable Supabase database; verify complete_sale inventory/accounting integration there.
1. Open Create a business from login, or sign in to an existing business and use the Business selector to create/switch businesses.
2. Owners configure locations, suppliers, items/recipes and opening stock/accounting balances; assign staff in People after SMTP is configured.
3. Retain private migration/cleanup backups. Forecast and usage-based purchasing metrics need real history; demo reset scheduling remains out of scope.

## Open Questions for the User
- No GitHub publishing decisions remain; use a review branch until the backend migrations are applied. No backend discount decisions remain. Codes have no dates/usage limits; checkout rejects stale or forged submitted rates and asks the cashier to reapply. Project due date remains unspecified.

## Recent Changes
### 2026-11-30: Prepare discount changes for GitHub push (Codex)
- **What:** Prepared the complete discount feature, capitalization updates, migration files, tests and docs on `codex/discount-codes`.
- **Why:** The user requested pushing this work to GitHub.
- **How:** Confirmed origin/main matches the local base, retained prior validation and used a review branch because main triggers live publication before pending backend migrations. Excluded unrelated local Supabase CLI/package and runtime launcher changes; used the documented noreply commit email.
- **Files:** Discount feature, POS integration, nav/routes, query helpers, discount verification scripts, migrations, README, CONTRACT, PROGRESS and archive.
- **Preferences learned:** None
- **Correction sweep:** N/A
- **Rework:** None
- **Validation:** Existing build/typecheck/design lint, 106 JS tests, both-theme browser checks and isolated PGlite migration/role tests pass. No implementation changed in this publishing step.
- **Follow-ups:** Apply/rehearse migrations before merging into auto-published main; live Supabase deployment is not part of this push. Existing approved Title Case exception retained.

### 2026-11-30: Add Discount Codes management below Barcode Labels (Codex)
- **What:** Added a manager-level Discount Codes page with add/edit/deactivate, case-insensitive unique codes, percentages and active status; POS now verifies managed codes from the database.
- **Why:** Owners and managers need a place to create codes immediately below Barcode Labels.
- **How:** Shared Glazed page/table/dialog/fields, manager nav/route gate, tenant RLS, executor-owned save/resolve RPCs, three seeded defaults per business, realtime list invalidation and checkout revalidation with stale-rate rejection. Late POS validation responses are ignored after field/reset changes.
- **Files:** src/features/discounts/, POS discount helpers/page, app nav/routes, query keys/topics, migration 20261130000002, managed SQL/access/browser/totals checks, README, CONTRACT, PROGRESS and archive.
- **Preferences learned:** Discount Codes sits directly below Barcode Labels for owner/admin/manager access; Title Case names retained (README §8.1/§8.2/§8.5).
- **Correction sweep:** Replaced the fixed browser code whitelist with database resolution; legacy SQL entry delegates to the managed rollback suite.
- **Rework:** Preserved earlier discount/manual-override implementation and local tooling. Added stale-rate rejection to avoid charging a rate changed since POS preview.
- **Validation:** Build/typecheck/design lint, 106 JS tests and full browser suite pass; browser covers manager creation/edit/activation/custom-code checkout, owner/admin/manager access and cashier route denial. Desktop/mobile and both themes visually reviewed. Actual new migration and rollback suite pass in isolated PGlite using real tenant/role/event helpers with minimal Auth/profile fixtures and a stubbed sale-posting dependency.
- **Design review:** Glazed tokens/components, labels/focus, semantic statuses and one primary action retained. Approved Title Case exception extended to management page/nav; no other deviations.
- **Follow-ups:** Rehearse complete Supabase chain and sale inventory/accounting integration before applying both discount migrations/publishing. Concurrent lock contention remains untested. No hosted data, schema or deployments changed.

### 2026-11-30: Capitalize discount control names (Codex)
- **What:** Renamed both manual fields to Manual Discount Override; capitalized Discount Code, Discount Type, Percent Off and Dollars Off.
- **Why:** The user requested capitals in names consistently.
- **How:** Updated visible source labels and matching browser selectors; recorded the Title Case preference and approved sentence-case exception in README.
- **Files:** POS page, browser selectors, README.md, PROGRESS.md and progress archive.
- **Preferences learned:** UI names use Title Case (README §8.2); discount label exception recorded in §8.1.
- **Correction sweep:** Searched the entire project; updated all five discount label spellings, including both manual-entry controls and browser references. Historical changelogs retained.
- **Rework:** Corrected sentence-case discount labels from the previous implementation.
- **Validation:** Text-only update with shared Glazed controls and both-theme styles preserved; no colors, sizes or behavior changed. Typecheck, design lint and whitespace checks pass.
- **Follow-ups:** Existing discount migration/publication steps remain.

### 2026-11-30: Add verified POS discount codes and manual override labels (Codex)
- **What:** Added Employee Discount (20%), Black Friday (25%) and National Donut Day (10%) code entry; renamed manual controls.
- **Why:** The user wants verified codes instead of typing routine discount amounts.
- **How:** Case-insensitive catalog, explicit apply/remove, no manual stacking, checkout/reset integration and authoritative SQL validation retaining cashier/tenant boundaries.
- **Files:** POS page/styles/discount catalog, domain types, new migration, discount tests/SQL, README, CONTRACT, PROGRESS and archive.
- **Preferences learned:** Three specified codes/rates and “Manual discount override” labeling (README §8.5).
- **Correction sweep:** Searched POS discount fields; renamed both order and per-item manual entry. Existing receipt/refund discount totals remain intact.
- **Rework:** None
- **Validation:** Six unit/parity tests, build, design lint and full browser regressions pass, including codes, invalid-code payment blocking, removal/reset and both themes at desktop/mobile. Visually reviewed screenshots. Checkout requests carry each verified code/rate, contain no manual line discount, and preserve state after a declined payment. SQL suite authored but not executed (no local PostgreSQL test connection). Glazed components/tokens, visible labels/focus and one primary action retained; no design exceptions.
- **Follow-ups:** Run the SQL suite on a migrated test database and apply migration before frontend publication; no hosted changes made.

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

### 2026-11-19: Retire unused Supabase backend (Codex)
- **What:** Permanently deleted only `eaphbcbklbcadokfcewc`; real and public-demo projects remain healthy.
- **Why:** User explicitly approved retirement and requested implementation.
- **How:** Verified exact paused project/organization, local environment/CLI link and all 81 published JS assets; Management API DELETE returned 200 and project disappeared. Exactly two Glazed projects remain ACTIVE_HEALTHY. Both Auth/settings and onboarding status return 200 with setup closed; Pages returns 200.
- **Files:** README.md, supabase/CONTRACT.md, PROGRESS.md and progress archive; hosted project deletion.
- **Preferences learned:** Permanently retire former backend; retain its ID in reset-protection guards. No additional backup requested.
- **Correction sweep:** Updated current retained/paused wording in README and contract; preserved historical logs and reset guards.
- **Rework:** Published-site network check required sandbox escalation.
- **Follow-ups:** Documentation changes are local. No UI/API/schema changes or design exceptions.

### 2026-11-19: Synchronize local main with GitHub (Codex)
- **What:** Updated local `main` to GitHub's latest `main` at `8adfa19`.
- **Why:** The user asked to pull all changes from GitHub.
- **How:** Fetched the remote, preserved the two local commits on `pre-github-sync-20261119`, then synchronized `main` to `origin/main` without merging the older divergent snapshot.
- **Files:** `PROGRESS.md`, `docs/progress-archive/2026-11.md`
- **Preferences learned:** None
- **Correction sweep:** N/A
- **Rework:** None
- **Follow-ups:** Review the preserved local setup commits before reapplying any changes to current main.

### 2026-11-19: Deploy current main to GitHub and Supabase (Codex)
- **What:** Synchronized latest GitHub main and redeployed People/onboarding to permanent and public-demo Supabase projects.
- **Why:** User requested all current changes deployed to Git and Supabase.
- **How:** Verified all 26 local migration versions already applied to both projects, deployed both functions using API bundling and retained existing configuration. Verified real/demo onboarding returns 200 with setup closed and People rejects unauthenticated access with 401. No seeds, resets, account edits or data changes.
- **Files:** PROGRESS.md and archive; hosted Edge Function deployments.
- **Preferences learned:** None.
- **Correction sweep:** N/A.
- **Rework:** Integrated concurrent GitHub synchronization and local Supabase CLI config updates; retained both deployment records.
- **Follow-ups:** Verify endpoint responses and final Pages deployment; owner configures real business. No UI changes or new design exceptions.

### 2026-11-19: Update Supabase CLI configuration compatibility (Codex)
- **What:** Updated the CLI config for v3.2.0, confirmed all 26 migrations already match production, and redeployed `people` and `onboarding`.
- **Why:** The user asked to deploy to Supabase and GitHub.
- **How:** Replaced the obsolete `inbucket` section with `local_smtp`; migration status showed no pending schema changes. Deployed both current functions to `wzsbtfzettxpczgulibd` with the CLI.
- **Files:** `supabase/config.toml`, Supabase functions, `PROGRESS.md`, `docs/progress-archive/2026-11.md`
- **Preferences learned:** None
- **Correction sweep:** N/A
- **Rework:** None
- **Follow-ups:** Review the preserved older CLI setup commits before reapplying any of their changes to current main.


### 2026-11-19: Prepare real-business location setup (Codex)
- **What:** Added owner/admin location create/edit dialog, active-location selection and empty-business guidance; About distinguishes real records from demo history.
- **Why:** A clean business needs a way to create real shops without reopening owner registration.
- **How:** Glazed components/tokens, save_business_location RPC, preserved inactive history and cleared stale stored location IDs. Typecheck, design lint, production build, 364 JavaScript checks and both-theme browser regressions pass.
- **Files:** Settings location UI, location provider, app shell, About and PROGRESS.
- **Preferences learned:** Empty permanent business; preserve genuine accounts and public demo.
- **Correction sweep:** N/A.
- **Rework:** None.
- **Design review:** Final design lint passed. Reviewed Glazed component props, light/dark screenshots, one primary action per view/dialog, semantic status tones, sentence-case voice, field labels, shared focus rings, dialog focus trap/return and close-button aria-label. No new deviations. Existing README §8.1 exceptions retained: Barcode Labels capitalization and sidebar Glazed! punctuation.
- **Follow-ups:** Backend/UI integrated; both themes visually reviewed and browser tested. No design exceptions.

## Archive Index
- `docs/progress-archive/2026-11.md`

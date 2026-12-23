# EventReg v0.10.1 — Workspace UI refresh

This is a complete replacement source package based on EventReg v0.10. The redesign is an original, minimal dark-navigation/neutral-surface workspace with teal accents. It is inspired by the broad Linear onboarding aesthetic, not a replica of the proprietary interface. The Refero flow was gated, so its actual screens were not visible.

## Upgrade from v0.10
1. Keep your existing Supabase project, records, Vercel environment variables and GitHub repository.
2. Back up your current source and deployment. Extract this ZIP into a new working directory, then replace the application source in your repository. Keep your own local environment configuration; never commit secret keys.
3. Commit and push. Vercel should build the application using the existing project configuration.
4. Sign in with the same individual Event Coordinator account and verify each workspace module.

**No SQL migration or new environment variable is required if v0.10 is already installed.** This package includes existing migrations and schema for new installations or upgrades from older versions. Do not rerun schema.sql on an existing database; follow the applicable historical migration steps below.

### What changed
- Dark, labelled navigation with active-event selector, current-page indicator, event-specific awardee/trainee label, user profile, and collapsible mobile navigation.
- Module-oriented header and overview with live registration/attendance counts, category totals, and direct access to existing modules. No check-in rate or combined processing-rate indicator has been added.
- Consistent forms, tables, button widths, status colors and accessible focus indicators, including the public registration and account login pages.
- No change to the existing API routes, authentication rules, role permissions, database schema, guest allocation logic, scanner handling or ticket/seating logic.
- A lockfile and development test dependencies are included for repeatable installation and testing.

### Validation
Run `npm ci`, `npm run build`, `npm run test:access`, and `npm run test:api`. An optional mocked browser smoke test is available via `npm run test:ui` while the app is running at port 3010 (set APP_URL for another address). Install a compatible browser with Playwright or provide CHROMIUM_PATH. It uses fictional data only; it does not connect to your actual Supabase database. Real scanner devices, production deployment and live database workflows should be verified by the event team before operational use.

---

# EventReg v0.10 — Individual accounts and role-based access

**Upgrade from v0.09 (important: authentication changes).** Back up the database and keep the previous deployment available for rollback. Apply every earlier required migration, then run `migration_v0.10.sql` in the same Supabase project used by Vercel. Fresh installations use the updated `schema.sql`. Deploy the complete source package to the existing GitHub repository. No new runtime dependencies or Supabase project are required. Enable Email/password authentication in Supabase Authentication > Providers; verify the settings in your project's dashboard. Supabase Auth manages password hashing and access tokens; the existing server-only SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are used. Never expose the service-role key to client code.

## First Event Coordinator

1. Keep the existing high-entropy EVENTREG_ADMIN_SECRET Vercel variable. Open the updated application's root URL (not a public registration or station link).
2. The first-time setup form requires name, username, email, a password of at least 12 characters and the existing coordinator secret. Submit it once to create the first Event Coordinator. The database bootstrap function prevents a second setup, and a database trigger prevents disabling/removing the last active coordinator.
3. Sign in with the username/email and password. The old shared coordinator login and the shared EVENTREG_COUNTER_SECRET login are no longer accepted. The latter environment variable may remain but is ignored. Do not remove the setup secret until initial setup succeeds. Additional Event Coordinator accounts can be created under User Management.
4. In User Management, add personnel with an email (verify ownership yourself; the coordinator provisions and confirms accounts), username, temporary password, role, event, and applicable counter/usher/zone assignment. Distribute the temporary password privately. They must change it before using event modules. Expiry uses the entered local-device date/time converted to UTC. Non-coordinators have one assigned event. The password reset is coordinator-assisted; no automatic recovery email flow is included.
5. Role & Permissions creates custom event-scoped roles with supported View/Create/Edit/Delete operations. Built-in roles are fixed; copy them to a custom role to customise permissions. Event Coordinator is the sole global role and cannot be altered. Unavailable operations are disabled in the matrix; a layout/template edit encompasses its component edits. System management and cross-event layout reuse remain coordinator-only.

## Operational access

Registration Personnel must have a managed counter assignment; they use the v0.09 scanner/manual attendance interface with their own account. Usher users must have an active usher station; optionally restrict them to a configured zone. Registration IC can manage the assigned event's roster, guests, counters and attendance; Usher IC can manage layout, allocations and ushers, and choose a station if unassigned. Observer and Control Centre use aggregate, read-only dashboards. Scoped reports omit personal outstanding-name lists and provide summary exports; the coordinator's original report tools remain. The Guest Registry and Attendance modules retain scoped exports where permitted. Existing personalised ticket generation/export and QR archive issuance are coordinator-only. Custom-role permissions are checked on every API request; some compound editor controls may remain visible, but server-side access checks deny unsupported writes. Counter and usher link generation requires station management and relevant operational authority.

Existing event records, guest QR codes, registration forms, saved seating layouts and station links are retained. User Management includes a per-event setting to disable temporary counter/usher bearer links. When disabled, individual assigned accounts still work. Re-enabling links restores old credentials unless rotated/revoked. Link-based actions are attributed to stations, not individual users; disable links if individual attribution is mandatory. A counter/usher must exist before assigning its account. An archived counter or revoked usher cannot be used for assigned account operations.

Accounts can be disabled, reassigned, given an expiry, password reset or have sessions revoked. Accounts are retained rather than permanently deleted to preserve attribution. Access tokens are held in memory only, without refresh tokens or browser persistent storage. Refreshing the page or token expiry requires sign-in again. Sign-out revokes the account's existing sessions; password change/reset, reassignment and session revoke invalidate older tokens at the next authenticated request. Allow a second or two before signing in after a revoke/password change. In-flight requests may still complete, and a disconnected sign-out may not reach the server. Supabase Auth token expiry follows project settings. Profile status/permissions are rechecked server-side on each request; the UI refreshes account status every 15 seconds. Never distribute the setup key or service role key to personnel.

Basic recent account activity is available under User Management (latest 200): actor, event, action, outcome and optional record identifier. Successful HTTP requests are logged best-effort, not transactionally; failed HTTP requests and link/public activity are not individually attributed. Detailed, immutable audit logging is planned for v0.11.

## Verification and remaining checks

`npm run test:access` runs eight pure role-model tests. `node tests/api-access.mock.cjs` runs twelve mocked route scenarios (requires TypeScript available for the test harness only, e.g. install TypeScript as a development tool locally; no runtime dependency added). All 15 app JS/JSX files passed syntax parsing; both test suites passed. The mocked database and fake test tokens do not establish live Supabase authentication, RLS or concurrency correctness. Full Next.js/Vercel compilation, SQL execution, actual account creation/login, password reset, concurrent last-coordinator protection, real browser rendering and scanning have not been verified. Test on a staging project and dummy event before live operational use. The service-role API performs permission checks; new account tables have RLS enabled and direct access revoked from anon/authenticated. A broader security review, login abuse/rate-limit testing, session lifecycle testing and load testing remain necessary. Supabase Auth supplies its own authentication rate limits; no additional application-level login throttling or MFA has been added.

Suggested commit: `v0.10 - Event Coordinator and Role-Based Access Control`.

---

Previous release notes below are historical. Their shared-key login instructions are superseded by v0.10.

# EventReg v0.05.4 – Hide remaining guest allocation

Replace app/page.js and package.json. The public registration form no longer displays the remaining guest-place count. Allocation enforcement, add-guest limits and allocation-exhausted message remain unchanged. No new SQL migration is required; previous migrations still apply.

# EventReg v0.04 – Advanced e-ticket and QR management

Update from v0.03: replace app/page.js, app/ticket.js, app/style.css and package.json. No new migration or environment variables.

New: duplicate ticket page, copy/paste confirmed QR placement, draft readiness checks against current loaded guest records, actual saved-ticket preview, selection controls and PDF ZIP exports for all/current/selected guests. Bulk failures are recorded in FAILED_TICKETS.json and do not abort successful exports. No QR tokens are changed. Readiness check is advisory, not a guarantee of scan quality; reopen editor to refresh its guest snapshot. Test with dummy records before production.

# v0.01.7 update

Replace app/page.js, app/style.css and package.json. No database migration or new dependencies. The ticket viewer uses a drag-responsive shaded paper curl, swipe and arrow navigation, and a green circled check with Successful! on registration. Browser/device testing is required.

# v0.01.6 update

Replace app/page.js, app/style.css and package.json. No new SQL or environment variables. Public inviter label follows event configuration. Ticket preview shows one page at a time, with horizontal swipe, arrow buttons and keyboard navigation. PDF still contains all pages. Browser testing required.

# EventReg v0.01.3 patch

Upgrade from v0.01.2: replace app/page.js, app/ticket.js, app/style.css, app/api/eventreg/route.js, package.json and README.md in GitHub. No new SQL migration or environment variables are required.

- Event configuration: Organisation and Inviter type share a separate row; category override controls removed. Saving event settings clears old category overrides and restores the existing automatic category rules (General for self-registration or Trainee Guest for inviter registration if present; otherwise first configured category). Until settings are saved, existing overrides remain in force. Existing guest categories are unchanged.
- Ticket designer: No QR displays original artwork and is visually selected; Enable QR placement adds a preview; Confirm QR placement commits adjusted position; save all pages persists. A template still requires one attendance QR somewhere.
- Guest register: linked trainee/awardee name is resolved server-side from existing trainee_id; unlinked records show a dash. Search and Excel export include inviter names. No inferred matching or record changes.

Test on a dummy event before live use. Full Vercel and Supabase integration not tested here.

---

# EventReg v0.01.1

## Upgrade an existing v0.01 installation
1. Back up your Supabase database. In its SQL Editor, run the entire `migration_v0.01.1.sql` file once. It adds columns, a template table and a new quota-enforcing function; it does not delete existing event, guest, trainee or attendance records. It also grants server-role table permissions.
2. Extract this ZIP and replace the corresponding files in your existing private GitHub repository. Include the new `app/ticket.js`, `package.json`, `schema.sql`, migration and README. Do not replace or commit actual environment secrets. If your repository contains a package-lock.json, regenerate it with npm install and commit the updated lockfile, or remove the old lockfile and let Vercel install dependencies again.
3. Commit the files and let Vercel deploy. The same four environment variables are required: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, EVENTREG_ADMIN_SECRET, EVENTREG_COUNTER_SECRET. No new environment variables. Use the existing Vercel domain.
4. Sign in as coordinator, choose an event, and save its configuration. Set the inviter type (Trainee or Awardee), organisation field mode, guest categories, registration category for each public link, default quota, and custom fields. Import the inviter nominal roll (Name, optional Quota), or add inviters manually. Existing trainee rows are retained and serve as the inviter list for either label.
5. In QR Generator, upload blank page 1 (Admit One) and page 2 (event information) PNG/JPEG artwork. Keep the course booklet QR in the artwork, and reserve a separate blank area for the attendance QR. Remove any sample person's name before uploading. Click the preview to move the attendance QR or use the X/Y/size sliders. QR and optional guest-name placement are saved per event. Both template pages are required to enable PDF export. Uploaded artwork is flattened/resized to max 1600 pixels and compressed as JPEG; the generated attendance QR is rendered separately onto the canvas with a white quiet zone. Test printed QR readability before use.
6. Download either public registration QR from QR Generator. Both links open the event's form directly; select inviter, enter guest name(s) and any configured fields, and submit. No individual private code required. Both links share the same inviter allocation. The server locks the inviter row during registration and checks quota atomically. Admin can use Edit quota to change the total allocation for any inviter. Blank override reverts to event default. Lowering quota does not delete previously registered guests.
7. After registration the guest can download an individual QR PNG and a two-page PDF (when both artwork pages are saved). Admin can also download PDFs for imported guests and awardees individually or as a ZIP for the current category tab. Page 1 is admission; page 2 is event information. The attendance scanner uses the existing guest UUID, not the booklet link.

## New installation
Run `schema.sql` (includes the migration) in a new Supabase project. Set the same four server-only environment variables in Vercel or `.env.local` (see `.env.example`). Run `npm install`, then `npm run dev` for local testing, or deploy via your private GitHub repository in Vercel. External scanners must use HID keyboard mode with Enter suffix. Camera mode needs HTTPS.

## Acceptance test (use dummy data)
- Save custom categories without `Trainee Guest`, and confirm both links register into the configured categories.
- Import an inviter with quota 2, register one guest via each link, then verify a third is rejected; repeat from two devices simultaneously.
- Edit quota to 3 and register the third guest. Switch event label to Awardee and verify public form and dashboard labels.
- Test hidden, optional and required organisation; test custom text, paragraph, dropdown, multiple choice, checkbox, number and date fields. Verify required fields and choice validation.
- Save a two-page template, reload the app, and check positions persisted; register a dummy guest, download the PDF, verify page order, name, and scan the actual attendance QR. Verify existing booklet QR is not used for check-in.
- Scan same attendance QR on two counters; only one succeeds. Verify SITREP and existing Excel/PNG exports.

## Limitations and safety
Starter update; syntax checked, but not built or tested with a live database in this environment. Existing v0.01 shared admin/counter passwords remain, with no individual staff accounts. Public inviter selection exposes inviter names and opaque IDs, so this is unsuitable for a confidential nominal roll, and anyone with a registration link can consume another inviter's quota. Use dummy data until access control, abuse protection (rate limits/CAPTCHA), identity verification where appropriate, data retention and independent operational/security testing are complete. Public forms register guests linked to inviters; direct attendee/trainee/awardee registration independent of an inviter is not implemented as a separate workflow. Admin may import such attendees and issue their passes. No offline mode; keep a printed contingency nominal roll. Template artwork must be blank, as the app does not remove existing text or QR codes. Browser PDF download is offered after successful registration; email delivery and later self-service recovery are not implemented.

## v0.01.2 upgrade (from v0.01.1)
Back up the database, run `migration_v0.01.2.sql` in Supabase SQL Editor, then replace the app source and package.json in GitHub. No new environment variables. Keep old migrations for history; new installs use schema.sql. Existing two-page tickets remain downloadable until the new template is saved.

QR Generator → Multi-page e-ticket designer: add 1–30 pages, reorder as needed, and choose Fixed or Personalised for each. Fixed accepts one image; Personalised accepts multiple PNG/JPEG files. Name the images after the inviter (trainee/awardee) or ticket holder, depending on the selected matching mode. Case, spaces, underscores and hyphens are normalised; no fuzzy matching. Uploading a file with the same normalised name replaces the reference in that draft page. Review missing/unmatched files. Click the preview to set the QR top-left, adjust width if needed, and confirm once for each applicable page. Choose No QR for fixed information pages. Save all ticket pages. The system never adds a name overlay to the new template; names must already appear in personalised artwork. Each ticket receives its own attendance token, even when multiple guests share an inviter's artwork. The actual QR is rendered at download time. Keep source artwork dimensions and layout consistent. Missing matches cause an explicit download error; QR PNG remains available. Imported trainees/awardees need a guest/attendance record to have a ticket token. Public downloads fetch only the artwork resolved for their token. Uploaded but unused assets remain in the private database; manual retention/cleanup is not included. Images are resized/compressed for storage. Maximum 30 pages and 5,000 artwork references per page; very large templates or PDFs may hit hosting/browser limits. Existing shared-secret and public registration security limitations remain. Test with dummy data before operational use.

## v0.01.4
Replace app/page.js, app/style.css, app/api/eventreg/route.js and package.json. No migration required. Register toolbars have equal-sized controls. Delete All targets the entire selected event, not filters, with two confirmation steps. Guest deletion invalidates the pass and clears the guest's allocation; attendance log foreign keys become null. Inviter deletion is restricted by the existing foreign key when linked guests exist (including bulk deletion, which fails atomically). Export current tab exports filtered guest rows; Export allocations now includes remaining places and guest names.

## v0.01.5 update from v0.01.4

1. Back up the database and run `migration_v0.01.5.sql` in Supabase SQL Editor before deploying. It adds the event-scoped `save_admin_guest` RPC and preserves existing rows.
2. Replace `app/page.js`, `app/style.css`, `app/ticket.js`, `app/api/eventreg/route.js`, `package.json`, `schema.sql`, `README.md`, and add the migration. No new environment variables.
3. Deploy and test with dummy data. Manual Add/Edit supports optional inviter selection; assigning a new inviter consumes quota, even for simultaneous public registrations. Raise quota in the nominal roll for extra guests. Excel imports are unchanged.
4. The single registration link uses `form=guest`. Both legacy URLs resolve to the same page and accept registration when either legacy open flag is enabled; the single settings checkbox changes both flags. Existing categories are not rewritten. Public registration still requires an inviter.
5. Successful registration displays the actual generated ticket pages in sequence and a PDF download button above them. No public PNG download. If no artwork is configured, a basic one-page PDF with a unique QR is provided. Missing personalised artwork triggers a retry/error, not an incorrect ticket. Admin PNG exports remain.
6. Test old and new registration links, manual guest creation/edit and quota exhaustion, 4th December 2026 date display, mobile PDF download, multi-page preview and scanner check-in. Syntax checks only; live Vercel/Supabase and mobile browser testing pending.

## v0.02 — Control Centre and Event Management

New coordinator Overview (default after sign-in), active event summary, registration status, attendance and allocation metrics, six module shortcuts, searchable event directory with Open/Closed filters, active event highlighting, and separate create/configure sections. Counter users start at Attendance. The existing database schema, API, public registration and e-ticket rendering are unchanged. No migration or new environment variables. Replace app/page.js, app/style.css and package.json. Use npm install to refresh the lockfile if present, then deploy. Test event selection and switching, directory filters, settings save, counters, public registration and PDF download with dummy data. JavaScript/JSX parsing checked; full build and live database not tested.

## v0.02.1
Replace app/page.js, app/style.css and package.json. Active Event dropdown now includes Create Event for admins; selecting an existing event opens Event Overview, which contains configuration. Removed redundant Events tab. No SQL migration or environment changes.

## v0.02.2
Back up Supabase and run migration_v0.02.2.sql before deploying. Replace app/page.js, app/api/eventreg/route.js, package.json, schema.sql and README.md; add the migration. Active Event includes admin-only Delete Event, listing events with individual permanent Delete buttons and double confirmation. The database function deletes guests first and cascades to remaining event-owned tables atomically. Existing data is unchanged until deletion. Sidebar order updated; Registration Forms & Link contains registration link, event configuration, ticket designer and personalised passes in that order. No environment or dependency changes. Test using dummy events, including an event with registered guests and artwork, and verify another event remains unaffected. Live database and browser tests pending.

## v0.02.3
Replace app/page.js, app/ticket.js, app/style.css, app/api/eventreg/route.js and package.json. No SQL migration or environment changes. Guest Registry displays columns for saved custom fields, including blank cells for earlier records. Labels support multiline text up to 500 characters. Existing answers remain keyed by exact question label; renaming a question does not migrate previous answers. Quota label follows the actual Trainee/Awardee setting. Ticket toolbar stays on one horizontally scrollable line with accessible arrows and red Delete.

## v0.03 — Advanced registration form builder
Replace app/page.js, app/api/eventreg/route.js and package.json. No SQL migration: existing JSON fields/details support stable IDs. On first settings save legacy questions acquire IDs and preserve their original label as a lookup fallback. Rename, reorder, duplicate, descriptions, registry column names and live preview are supported. New submissions use IDs. Deleted questions are hidden; old responses remain until a guest record is subsequently edited (which rewrites active answers). Test with dummy data before production. No live build or database testing performed.

## v0.04.1
Removed duplicate page and copy/paste QR placement controls. Basic artwork upload, page ordering, fixed pages and QR placement remain. Default personalised matching uses trainee/awardee full names; existing holder matching templates remain supported. New administrator sidebar E-Ticket Readiness Check reads the saved template and fresh nominal roll/guest data, with refresh and a shortcut to artwork settings. No SQL migration or environment changes. Replace app/page.js, app/ticket.js, app/ticket-model.js, package.json and optionally README.md. Checks are configuration/filename checks, not physical scan verification.

## v0.05 – Advanced nominal roll
Back up Supabase, then run `migration_v0.05.sql` before deploying this release. Existing data is retained. Replace app/page.js, app/roster.js (new), app/api/eventreg/route.js, package.json and schema.sql in GitHub. No new environment variables.

Nominal roll supports editing, custom text columns, search/status filters, bulk quota changes (up to 500), guest links opening the existing guest editor, and filtered allocation Excel export. Import preview skips duplicates and invalid rows; update existing records manually. Registration SITREP is coordinator-only and counts allocated slots, not attendance. Zero quota counts as completed. Renaming a custom column does not migrate its values. Renaming a trainee requires updating artwork filenames. Duplicate full names are rejected by the API on new edits/imports; simultaneous imports have not been concurrency tested. Existing duplicates are not removed.

Syntax parsed using TypeScript JSX parser; no full Next.js build, live SQL or browser tests performed.

## v0.05.1
Run migration_v0.05.1.sql after v0.05. Assign an optional Artwork number in the nominal roll or import using the Number column. Numbers are unique per event and leading zeros are ignored (001 and 1 are equivalent). Select Trainee / Awardee number as the matching method on personalised pages, upload numeric filenames and save. Existing full-name templates are unchanged. Guests without a linked inviter cannot receive number-matched artwork. Check readiness before distributing registration links.

## v0.05.2 — Import confirmation repair
- Both nominal roll and Guest Registry show the preview above the list, with a visible Confirm import button and row validation results.
- Server preview and confirmation share validation; invalid rows are skipped when confirmed, and changed validation or database errors are shown in the preview. Recheck or cancel as needed.
- Artwork numbers are checked for invalid formats and duplicates (including leading zeros). Full Name and Artwork Number headers are accepted alongside Name and Number.
- First worksheet, maximum 500 data rows per file. Guest imports retain the existing unlinked guest behaviour; link via Edit afterwards. Repeated guest imports can create duplicates.
- No new SQL migration; prior migrations through v0.05.1 must already be applied.


## v0.05.3 — Schema repair
Run migration_v0.05.3.sql in the Supabase project used by SUPABASE_URL before deploying. It safely adds the missing artwork_number column if absent, restores the number format constraint and unique index, and refreshes PostgREST. Existing conflicting values can cause the transaction to fail; resolve them rather than deleting records. Earlier migrations remain required. The API now reports actionable schema-upgrade guidance.

## v0.06 — Advanced Attendance Management
Apply migration_v0.06.sql in Supabase SQL Editor before deploying, after backing up and applying earlier migrations. It adds event contact mappings, arrival method and atomic check-in/undo RPCs; existing arrival records are retained with unknown method blank. Replace app/page.js, app/style.css, app/api/eventreg/route.js, package.json, schema.sql; add app/attendance-model.js and migration_v0.06.sql. Attendance has QR Scanner (external HID with Enter suffix or camera), Manual Attendance and Attendance Records. Coordinators can map phone/car plate fields, register walk-ins, undo and export; counters can scan and manually check in. Contact fields are visible to authenticated counter personnel. Blank car plates remain blank. Walk-ins are registered first, then checked in manually. Existing shared access keys remain. Browser audio and camera require browser permissions/support. Live database and build not tested. Existing 2-second polling retained; validate concurrent counters before use.

## v0.07 – Registration Counters
Apply migration_v0.07.sql after all earlier migrations, then deploy the updated source. The Registration Counters admin tab supports create/edit/archive, personnel, category selection, remote status, 5-second heartbeat polling and counts of currently arrived guests. No throughput/rate metrics. Generate/copy an access link or access QR when creating or rotating a counter; the raw credential is shown only in the current page session and stored hashed in the database. Rotating revokes the previous link. A counter link is a bearer credential; distribute privately. Counter access is scoped to the event and assigned categories, with an atomic database check of counter status and guest arrival. Shared counter-key scans are blocked for events with active managed counters; coordinators can still check in directly. Historical legacy check-ins without counter IDs remain in existing attendance totals, not managed-counter totals. Removed counters are archived to preserve history. A network failure does not count as confirmed attendance; reconnect and inspect the guest status before retrying. Live deployment and database tests are required.

## v0.07.1 – Compact counter cards
Counter name, assigned personnel and operating status appear in one desktop row; connection status remains visible. Guest total uses a rectangular tile, with last activity and categories side by side. Mobile layout wraps. Existing counter actions and access controls are unchanged. No new SQL migration required after v0.07.

## v0.07.2 – Two-row counter summary
Guest total, last activity and categories now share the second desktop row. Smaller screens wrap for readability. No changes to counter actions, access credentials or database. No new SQL migration required.

## v0.08 — Advanced SITREP Management
Back up Supabase and apply migration_v0.08.sql after earlier migrations. Replace app/page.js, app/counters.js, app/style.css, app/api/eventreg/route.js, package.json, schema.sql and README.md; add app/sitrep.js, app/sitrep-model.js and migration_v0.08.sql. No new dependencies or environment variables. SITREP includes Registration, Attendance and admin-only Settings, per-event saved report configuration, Singapore-time reports, category/counter totals, outstanding lists, text/Excel exports and full-screen dashboard. Guest data refresh uses existing two-second polling and counter metadata refreshes every five seconds. Unassigned/legacy arrivals are separately counted. No processing-rate metrics. Template toggles affect generated reports, not the operational dashboard. The Reports archive retains its previous standard exports; use SITREP for customised reports. The timestamp represents report generation, not database snapshot time. Full-screen requires browser support, with expanded view fallback. Syntax and report calculations tested; full Next.js build, browser and live Supabase tests pending. Test on a dummy event before operational use.

## v0.09 – Custom venue layouts and usher navigation

Upgrade from v0.08: back up Supabase, run `migration_v0.09.sql` in SQL Editor, then deploy this source. No new dependencies or environment variables. Apply all previous migrations first. Fresh installations use schema.sql.

Seating Management > Layout Editor: choose individual seats, zones, mixed or free seating. Upload a PNG/JPEG/WebP background (converted to compressed JPEG, maximum 2400 px). Convert PDF/SVG to an image externally. Add seats or generate a straight row from two clicks; draw zone corners and finish the polygon. Add entrance and waypoint markers, connect them by clicking pairs, then select each target and assign its access waypoint. Select a pathway to block it, mark stairs or delete. Preview routes from each entrance, and validate walkable paths and accessibility in person. The route stops at the configured access point, not live indoor GPS. Use JSON export/import or copy a saved layout from another event. Save the layout before allocations. Release allocations before removing or blocking occupied targets or reducing capacity.

Allocations: select guests and a seat/zone, or auto-allocate unassigned guests (nearest available target to the previous member of a trainee group; best effort, not guaranteed contiguous). Reserved targets are excluded from automatic allocation; blocked targets cannot be allocated. Excel export provides ID and Allocation columns for reimport; blank Allocation releases a guest. A batch is atomic, maximum 1000 distinct guests. Seating SITREP is inside Seating Management. Guest Registry and attendance display managed target labels in the existing Seat column. Legacy free-text seats are not automatically migrated to targets. Existing guest QR codes are unchanged.

Usher Management: create a private event-scoped access link and optionally assign a starting entrance. Copy it before leaving the page; rotate or revoke if needed. Usher Dashboard uses existing QR tokens through external scanner/manual input or camera (HTTPS and camera permission required), or searches guest/inviter/seat. QR lookup does not change attendance. Mark as seated requires a checked-in guest and a managed allocation. The route is based only on coordinator-configured graph edges; no route is shown if there is no connected path. Usher responses omit phone/car plate and registration custom details for privacy. No live indoor positioning. Verify actual layouts, access routes and camera behavior before operational use.

Validation: JS/JSX syntax parsing and seven pure-model assertions (capacity, duplicate target, blocked and accessible route handling, auto-allocation). Live Supabase SQL execution, production build, browser and camera testing have not been performed. Seating SITREP is not integrated into the existing SITREP template builder in this release. No direct PDF/SVG upload or dedicated zoom controls; browser zoom/scroll can be used. Existing event directory reads still retrieve layout data from Supabase before omitting it from the HTTP response.

## v0.11 — Attendance desk
- Apply `migration_v0.11.sql` once before upgrading an existing database. Existing registrations, artwork, accounts, QR tokens and seating data are retained.
- Attendance now has reusable participant and guest searches by name/contact, linked guest checkboxes, QR scanning, a school leader desk (configure a category named **School Leader**), non-RSVP registration and attendance records. Configure nominal roll columns such as Contact Number, UG, Designation, Area/Div, Unit, Awards, Team Award Rep, Promotion and RSVP in Trainees.
- Search returns candidate matches; staff confirm the correct person before recording attendance. Walk-ins linked to inviters must respect the existing quota. RSVP is independent of attendance: absent RSVP details display as Not recorded.
- Restrict counters using event categories. For roster participants, the UG/Category/Organisation field must match an assigned category; unrestricted counters see all.
- Usher UI and station API are suspended; seat assignment and existing usher data are retained for a future rebuild.

## v0.11.1 — Reusable attendance configuration
Apply `migration_v0.11.1.sql` to existing databases. In **Attendance → Configure attendance for this event**, load an HTC, CLTC or OTC template, or build a custom configuration. The template only changes after saving; no attendee records are removed. New categories are appended to the existing guest categories. A fallback guest group covers all categories not explicitly mapped. Turn participant check-in off when a nominal roll exists only for guest invitations. The SITREP counts only enabled participants and configured guest groups. Group membership is determined by guest category (not attendee name).
HTC participant confirmation fields are editable; staff can confirm the configured information before marking attendance. Event Coordinators can download participant QR PNGs as a ZIP from the nominal roll; participant QR scans select the matching participant for review, while existing guest QR scans check in and open the corresponding guest group. Existing registration forms and e-tickets are unchanged. No usher components are re-enabled.

## v0.11.2 — Dark workspace
The screen UI adopts the StageLine dark visual style: near-black workspace, charcoal surfaces, light primary buttons and lavender accents, with high-contrast attendance states. Public registration, counter workspaces and SITREP use the same theme. QR artwork, ticket PDFs and the venue map retain their source colours. No database migration is required.

## v0.12 — Configurable Event Workspace
Apply `migration_v0.12.sql` to existing databases before upgrading. The Event Coordinator can choose a type when creating an event (HTC, CLTC, OTC or Custom), or change an existing event under **Workspace Settings**. A new non-custom event receives both the corresponding workspace and attendance templates. For existing events, applying a workspace template does not alter attendance unless the coordinator explicitly opts in when saving.

Enable, hide, rename and reorder event modules. Event Overview and Workspace Settings remain accessible to the coordinator; account management remains global and role permissions are not altered. The CLTC and OTC recommended workspaces hide seating management and e-ticket readiness by default, but the modules can be restored; the HTC and Custom workspaces retain the full workspace. Hidden modules retain all data and settings. This is a presentation preference, not feature revocation or a security control: existing public registration and temporary counter links remain active according to their own settings. Refresh other staff browsers to load newly saved workspace preferences.


## v0.13 — Unified event configuration

No new migration is needed after v0.12. Event creation opens Workspace Settings. The coordinator can select a template, set Trainee/Awardee, enable or disable participant and guest attendance groups, choose verification fields (including Awards, Team Award Representative and Promotion), choose SITREP sections, enable guest allocation columns/controls and QR tools, and arrange the workspace. A single save updates the selected event's existing JSON configuration fields and participant label; required verification/report columns are appended to the nominal roll, never removed. The HTC template starts with awards and promotion reporting enabled; CLTC and OTC start with these off. Existing events retain their current configurations until saved.

Enabled attendance groups determine live desk tabs, attendance reporting and new check-ins. Disabled groups keep all their records; their attendees are omitted from live attendance counts. Award/promotion breakdowns group participants by the exact recorded value, not individual awards when a cell contains several awards. SITREP section switches apply to the displayed dashboard and report output. Guest allocation management being hidden does not change existing guest quotas or registration rules. QR tools off hides admin generation and readiness, and new public registrations complete without an e-ticket; previously issued QR tokens and tickets remain valid. Hiding a navigation module does not revoke access links or change account permissions. Other staff should refresh after workspace configuration changes. Test with a sample event before operational use.


## v0.14 — Configurable award ceremony workflow
Run `migration_v0.14.sql` after v0.12 before deploying. It adds a service-role-only, security-invoker atomic guest import function; existing event data and prior QR tokens are retained.

Workspace Settings → Awards & promotions: enable the module, create the corps/group names and their separate lists of individual/service awards, promotions and team awards. Load HTC example NPCC/NCDCC lists as a starting point; review them against the event's approved list and add the actual team award names. Existing events keep their current configuration until the coordinator saves a new one.

Awardee nominal roll: a managed UG selection and multi-select awards, promotions, team memberships and representative assignments are available. Representatives must be members of the selected team. More than one eligible representative per team is supported; all are shown. An awardee can have multiple awards and teams. Import the generated template: Name, UG, Contact Number, Designation, Area / Division, Unit, RSVP, Awards, Promotion, Team Awards, Team Award Representative and optional Number/Quota. Use semicolons or | between multiple items. Names are matched case-insensitively to the configured master list. Unknown/ambiguous names or ineligible representatives are reported in import preview. Old free-text data is retained; review it when enabling the catalog, because it is not silently recategorised.

Guest Registry import accepts Name, Category, Inviter Name (or Awardee/Trainee), Contact Number, UG, RSVP and existing custom fields. Import awardees first. Empty inviter name leaves a guest unlinked. Exact normalized name matching, event scoping, category validation and quota checks apply to the import preview and atomic database commit. Unlinked guests can be assigned a configured UG at import; linked guests inherit their inviter's corps. Repeat imports can still create duplicate guests. Existing public registration, tickets and guest quotas are unchanged.

Registration Check In: search both awardees and guests by name or contact, or use existing QR codes; review award/promotion/team details and required confirmations. Select physically present linked guests, then use Check in Awardee + guests. The party operation is a sequence of existing idempotent check-ins (not one database transaction), and reports partial failures for retry. A guest can also arrive independently or be registered and checked in as a walk-in under an enabled group.

SITREP: separate corps boards display counts for each configured award, promotion, team members, team reps, guests, and all participants; zero counts are shown. Team representative statuses indicate no representative, absent or present. Individuals are counted once per award or team category, not once across overlapping categories; use the overall count for unique attendance. Multiple representatives are supported. Staff summaries expose names only to roles with nominal-roll or attendance access. Physical scanner and simultaneous on-site check-in should be tested before the event.

## v0.14.1 — Configured groups and QR consistency
No additional Supabase migration is required after v0.14.
- Workspace Settings → Guest categories: edit categories for the active event. A category used by a guest or counter cannot be removed until those records are reassigned. Additional check-in groups inherit the group name as category when no category is specified.
- Enabled additional check-in groups get dedicated nominal rolls; all of their records remain accessible from the master Guest Registry. Individual deletions and scoped imports are available in group views; global Delete All is available only in the master registry.
- The optional attendance breakdown uses configured check-in groups, rather than default raw guest categories. Turn it off in the SITREP dashboard settings.
- Nominal-roll Artwork No. identifies a personalised e-ticket artwork filename, not a contact number. Hidden when QR tools are disabled; saved numbers remain unchanged.
- Excel templates include reference sheets with the configured corps, awards, promotions and team awards. Fill the first Records sheet using exact configured values; the reference sheets are not imported.
- QR scanner controls and QR check-in endpoints are disabled when QR tools or the registration module are disabled. Manual name and phone search remains available; existing QR tokens are retained for re-enabling.

## v0.15 — Native Excel dropdowns and unified version
No database migration is required.
- The app version is shared by the login, temporary-password and workspace headers, derived from package.json.
- Download a fresh nominal-roll template after saving the awards configuration. Select UG first, then the Awards, Promotion, Team Awards and Team Award Representative cells offer only that corps' configured choices. Guest template also offers category and UG dropdowns.
- Dropdowns are native Excel data validation, using worksheet ranges for long and special-character options; rows 2–501 support one 500-record import batch. Reference worksheets remain visible. Excel selects one item at a time; semicolon or pipe-separated multi-value entries may be typed manually, with a warning. Import validates each item and representative eligibility as before.
- Old templates will remain unchanged; download the new one after the release is deployed.

### v0.15 — spreadsheet registry revamp
Apply `migration_v0.15.sql` before deploying. This additive migration provides registry revisions and a service-role-only atomic guest save, without deleting or altering existing attendee information. Attendance-only operations do not increment registry revisions.
- Awardee/Trainee, Guests and additional check-in-group nominal rolls default to Spreadsheet. Classic list remains available.
- Insert multiple rows, double-click or press Enter to edit, paste a tab-delimited range directly from Excel/Google Sheets, select ranges using Shift or mouse drag, copy, fill down, undo/redo unsaved changes, search, filter, sort and resize columns.
- Configured choice fields use dropdowns, with multi-select for awards/team awards/representatives. Computed allocation and attendance columns are read-only.
- Save changes explicitly or enable Auto-save. Draft validation and server errors identify rows that need attention. New rows can be imported in batches of up to 500; existing rows are saved individually. Revision checks reject stale edits; discard the stale draft, review the refreshed row and reapply intended changes.
- Delete selected requires confirmation and uses the selected record revisions. Saving clears undo/redo history; persisted deletions are not undoable.
- Import Awards Matrix remains an optional workflow for marked award columns; it can join details from a companion nominal roll using exact normalized names. It does not overwrite existing awardees automatically.

### v0.16 — configurable SITREP and integrated nominal rolls
- Coordinator: open SITREP → Edit layout. Reorder corps panels, metric cards within each corps, and team representative cards within each corps. Save applies the arrangement to this event; Reset restores the catalogue ordering.
- Spreadsheet: small row-selection checkboxes, borderless worksheet, multiline list display. Existing pipe-separated award data and copy/paste continue to work.
- RSVP: Yes/No dropdowns; common legacy values such as Y/N are displayed canonically and Yes is green at the check-in desk. Unrecorded entries remain unrecorded.
- Workspace Settings: add organisation lists (NPCC Area/Unit, NCDCC Division/Unit, St John District/Corps or custom labels). Add areas and paste unit names one per line; save to enable the sidebar editor and nominal roll dropdowns. Existing records are not deleted when list entries change. Existing unlisted entries remain visible.
- No database migration is required; settings use the existing event JSON and attendee details fields.

### v0.17 — SITREP card swapping
In SITREP → Edit layout, drag a metric or team representative card onto another card in the same group. The destination highlights, then the two cards exchange positions on drop; cards in between stay unchanged. Corps panels swap using their drag handles. Save layout retains the changes per event. No database migration is required.

### v0.17.1 — multiple awards on separate lines
Award, promotion, team award and team representative cells now display each saved entry on its own line in both spreadsheet and classic list, including legacy/free-text award columns when the catalogue is disabled. Rows grow to fit the list; pipe, semicolon and newline delimiters are interpreted for display only. Import, export and stored values are unchanged.

### v0.18 — Awardee and guest check-in
- Awardee counters show each award, team award and promotion on its own line. Review visually, select physically present linked guests and press Check In. Other participant types retain their configured verification controls.
- Awardee guest registries open in Simplified mode: Full Name, Contact Number, RSVP and Awardee, plus attendance and any explicitly required configuration fields. Show additional fields restores the full registry; existing values and category assignments are retained.
- The existing public guest registration link uses the selected awardee's nominal-roll ID, enforces invitation quotas and captures guest contact details. Awardee RSVP itself remains separately editable in the nominal roll; public selection of a name is not proof of identity.
- Guest-only desks display the linked awardee's name, UG, designation, area/division and unit from the current nominal roll, including when the awardee is assigned to another counter. No new database migration is required.

### v0.19 — Empty spreadsheet data cells
- Only blank Contact Number, Area / Division / District, Unit / School / Corps and RSVP cells in shared spreadsheet registries are highlighted with `#ffcbd1`. Equivalent configured field names are recognised. Other blank cells retain the normal spreadsheet appearance. The highlight updates during editing and pasting; zero, false and recorded RSVP responses are not treated as blank.
- No database migration or environment variable changes.

### v0.20 — Username-based user creation
- Creating a user or the initial Event Coordinator no longer requires an email address. The server creates a unique internal authentication alias on the reserved `eventreg.invalid` domain; it is not a mailbox or shown in the account interface.
- Existing email/username sign-in remains compatible. New personnel sign in with their username and temporary password, and change it on first login. Password resets remain coordinator-managed. No database migration or new environment variable is required.

### v0.21 — Super Admin and scoped Event Coordinators
- Super Admin manages all events, accounts, roles and coordinator assignments. Event Coordinators can create events (automatic access), manage assigned events, and manage non-administrator personnel within those events. Only Super Admin can assign or remove coordinator event access or administer roles. Existing user passwords are unchanged.
- Upgrade: apply `migration_v0.21.sql` before deploying. Insert `SELECT set_config('eventreg.initial_super_admin', 'CHOSEN_EXISTING_USERNAME', true);` immediately after `BEGIN;` with your approved active coordinator username. Other legacy coordinators receive no automatic access; assign events in User Management. Fresh installs use the updated schema. Sign in again after upgrading. The old application will temporarily reject the promoted account until v0.21 is active.

### v0.22 — Ceremony-style staff login
- Uses the same full-width dark entry layout as the owner’s Stage Management system, with an EventReg-specific heading, username/password form and a tilted illustrative registration workspace. The mobile layout stacks the intro and login. The example preview contains only fictional data. Existing account and event authorization, password handling and public guest registration are unchanged. No database migration required.


### v0.23 — Counter ordering, check-in loading, editable report preview
- Registration counters sort by name using natural numeric order. Check-in waits for the actual event configuration instead of displaying a default participant type.
- Super Admin, Event Coordinator and Registration IC can edit and rearrange an attendance/registration report snapshot, then copy or export it as text. Reset restores live report text; edits are not shared or saved to attendance data. Structured Excel exports remain based on live data. No migration required.

### v0.24 — Shared live SITREP formats
- Super Admin, Event Coordinator and Registration IC can rearrange wording and insert live fields in separate Attendance / Registration SITREP templates. Save shares the format with authorised report viewers for the same event. Counts and timestamps are generated from current data; reset restores the default format. Report edits never alter attendance data. Formats reside in the existing event SITREP settings JSON; no migration needed. Other settings saves preserve the formats.

### v0.25 — Registration operations and dedicated counter accounts
- Apply migration_v0.25.sql before deployment. Existing event records and personnel accounts remain intact.
- Active existing counters are provisioned automatically when an authorised manager opens Registration Counters for their event; Provision counter accounts retries provisioning. Newly created counters get a dedicated registration-only login. Generic credentials are encrypted using server-side AES-256-GCM; only Super Admin, assigned Event Coordinator and Registration IC can reveal or regenerate. Password regeneration disables the account during update and revokes existing sessions; if the server service key changes, regenerate unreadable credentials. Existing links remain available.
- Individual attendance reset for the same three roles is event-scoped, logged, and available on present guest/participant rows. Counter activity remains accessible; redundant bars are removed. Attendance check-in group percentages and clearer invitation totals are displayed; zero expected displays —.

### v0.26 — Attendance summaries
- Attendance SITREP has aligned present and expected rows, following configured enabled check-in groups. The counter breakdown panel and default report section are removed; Registration Counters and explicitly saved report templates remain intact.
- Every nominal roll shows Expected, Present and Outstanding from saved records, independent of search filters. Guests are scoped to the fallback group rather than counting separately configured groups twice. Other groups retain their own nominal rolls. Bulk all-event guest deletion is not offered on a scoped group page; use spreadsheet selection to delete selected records.
- No database migration is required.

### v0.27 — Counter accounts and user management
- Registration IC counters use named Registration IC accounts. Super Admin / Event Coordinator can assign enabled IC users already belonging to the event from Registration Counters or User Management. Existing counters named Registration IC are converted by the migration; their generic login and bearer links are disabled. Existing named users are not automatically reassigned based on names.
- New generic accounts use a unique nine-character username (c plus eight hexadecimal characters) and a twelve-character random password. Regenerate credentials converts legacy long usernames while rotating passwords and revoking sessions. Other existing credentials remain valid until deliberately regenerated.
- Super Admin and assigned Event Coordinators can permanently delete eligible user accounts. Own account, Super Admin accounts, and generic counter accounts are protected; archive a counter to disable its generic account. Event records and audit history are retained.
- Apply migration_v0.27.sql before running v0.27 in production.

### v0.28 — Visual SITREP editor and obsolete counter login cleanup
- Edit reports using a reorderable line list rather than raw template syntax. Drag or use arrows, change wording and headings, search and add live fields singly or in batches, split group/award summaries into separate lines, and undo/redo edits. Existing shared saved formats remain compatible; live counters are resolved at view/copy/export time.
- Retire and delete only disabled managed generic logins where the named Registration IC counter has an enabled, unexpired, individually assigned IC user. The actual staff account is retained. Assignment through User Management or the counter page triggers cleanup.
- No schema change. For existing disabled retired accounts, a tightly scoped one-time cleanup may delete the Auth identity and cascading profile only after confirming a valid named replacement.

### v0.29 — Four-row attendance SITREP
- Attendance SITREP now aligns Present, Expected, Outstanding and Percentage across all enabled check-in groups. Percentages use actual present / expected figures (one decimal place); groups with zero expected attendees display an em dash.
- Removes the redundant Attendance by Check-in Group table from admin and scoped staff SITREP views; registration category tables and the Event Overview remain unchanged.
- The default live report and summary export include the new metrics, while existing saved custom report format keys remain compatible. No database migration.

### v0.30 — Rename awards without re-entering nominal rolls
In Workspace Settings → Awards & promotions, choose an existing name, enter its replacement, click Rename, then Save workspace. Renaming is event- and corps-specific and updates individual awards, promotions, team awards and team representatives in the nominal roll. Apply migration_v0.30.sql before deployment. Catalog and assignments save atomically; attendance and linked guests are unchanged.

### v0.30.1 — Fix award rename screen crash
Correct the embedded attendance settings category input so that pending structured award renames are not passed to string trimming. No database migration is required.

### v0.31 — Multi-line report editing
Shift-click selects a range; Ctrl/Command-click toggles separate lines. Drag any selected handle to move the group as a floating stack with a count and insertion indicator. Live tokens and relative line order remain intact, and Undo restores the prior order. Existing report-save permissions are unchanged. No database migration.

# EventReg v0.01 — functional starter

Multi-event registration with a shared Supabase database. Includes guest and trainee forms, private trainee invitation codes and transactional quotas, Excel imports, real QR PNGs and ZIP export, external HID scanner / camera / manual check-in, atomic duplicate protection, polling SITREP and Excel audit reports.

## Setup
1. Create a new Supabase project (do not reuse an existing production database). Run `schema.sql` in SQL Editor.
2. Copy `.env.example` to `.env.local`. Set the Supabase URL, server-only service role key, and two distinct long random access keys (admin and counter). Never commit `.env.local`. Generate random keys with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
3. Install Node.js 22 LTS, open a terminal in this folder, run `npm install`, then `npm run dev`. Open http://localhost:3000. For actual mobile/public registration use an HTTPS deployment, not localhost.
4. For Vercel: upload this folder to a new private GitHub repository, import it into Vercel as Next.js, set all four environment variables in Vercel project settings and deploy. The app does not need the Supabase anon key. Keep the service role key server-only.
5. Sign in with the admin key, create an event, configure categories (keep `Trainee Guest` for trainee registration), custom fields and quota. Import guest/trainee Excel templates. Generate QR codes after deploying so links use the correct domain. Distribute trainee private codes individually.
6. At each counter open the same deployed URL and sign in using the counter key. Assign a distinct counter name. Set the 2D scanner to HID keyboard mode with Enter suffix. Scan a personalised QR (UUID). Camera mode requires HTTPS and permission. Manual search is also supported.
7. Verify on two devices: scan the same pass concurrently; only one should be successful. Test quota by submitting twice, wrong-event QR, required fields, closed registrations and bulk downloads. SITREP polls every two seconds; actual latency depends on network.

## Excel format
First sheet only, headers `Name`, `Category`, `Organisation`, `Seat`, plus any custom field labels. Trainees: `Name`, optional `Quota`. Maximum 500 rows per import; split larger imports. Import is append-only; do not import the same file twice. Category tabs are filtered views of one shared dataset.

## Scope and limitations
This is a starter source package, not a deployed or load-tested service. Shared access keys provide basic role separation, not per-user identity. Before handling real personal data, implement per-user authentication, event-specific permissions, rate limiting/CAPTCHA, retention policies, stronger public registration duplicate/capacity controls, independent security review, and operational testing. Public forms are intentionally simple text fields; custom field types, email delivery, seating maps, counter online presence, undo/cancellation, PDF exports, offline sync and automatic archival are future work. Reports currently provide XLSX, TXT and ZIP. QR customization is client-side and not persisted. A counter can view the nominal roll for every event; this is not suitable for unrelated organisations sharing one deployment. The supplied Google Sheet was not available, so the tabs and SITREP are generic until it is provided. Do not use real guest data until the deployment is secured and tested. For connectivity outages use a printed nominal roll and reconcile manually.

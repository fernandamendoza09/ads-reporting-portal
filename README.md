# White-label advertising portal

A Next.js portal for music releases. The public demo at `/report/demo` uses fictional Meta Ads data for two accounts. Live reports require sign-in and an explicit release assignment. The administrator can create releases and client logins, assign synced campaigns, and grant or revoke access from `/admin`.

## Run the demo locally

With Node.js 22 or newer, run `npm ci` and `npm run dev`. Open http://localhost:3000/report/demo. The demo runs without a database or Meta credentials.

## Deploy to Railway

1. Push the source to a private GitHub repository. Create a Railway project, deploy the repository as a web service, and generate a public domain in the service's networking settings. Set its Start Command to `npm start` and healthcheck path to `/api/health`. The service listens on Railway's `PORT`.
2. Add a PostgreSQL service named `Postgres` in the same project and environment. On the web service, set `DATABASE_URL` to the Postgres service's private connection variable, commonly `${{Postgres.DATABASE_URL}}`. Set the web service's **Pre-deploy Command** to `npm run migrate` and redeploy. Alternatively, run the migration from an environment that can reach your database.
3. On the web service, set `ADMIN_EMAIL`, a unique `ADMIN_PASSWORD` of at least 12 characters, and `SESSION_SECRET` (use `openssl rand -hex 32` to generate it). Sign in at the homepage and open **Manage reports**. Configure `BRAND_NAME`, optional `BRAND_LOGO_URL` (an HTTPS image you control), and `BRAND_ACCENT` (hex color). You can put the web service on a custom domain in Railway's networking settings.
4. In the same project, add a second service for the same repository and set its Start Command to `npm run sync`. Set its Cron Schedule to `0 14 * * *` for **14:00 UTC** (08:00 in Mexico City) and its restart policy to Never. It exits after all listed accounts have been attempted. Keep this service private. Set `DATABASE_URL`, `META_ACCESS_TOKEN`, `META_API_VERSION` (an active Graph API version supported by your Meta app), and `META_AD_ACCOUNT_IDS` (comma-separated ad account IDs). The token needs read access for every listed account. Complete the web migration before launching the job. Optional `META_LOOKBACK_DAYS` defaults to seven closed days and supports 1–90 for a backfill.
5. Check the sync logs. Assign the imported campaigns to a release under **Manage reports**. Create a client login, grant the release, and verify the client sees only assigned releases. Share login information through your existing secure channel. Allow the next scheduled run to complete and compare an account's closed day with Ads Manager before sending a live report.

## Reporting behavior

- Each sync replaces only the queried account's lookback window after the full response is fetched. Campaign assignments and older days are retained. Failed accounts keep their previous data and timestamp. Other configured accounts are still attempted.
- Dates are based on each ad account's local calendar. Spend and cost per LPV are shown per currency. Link clicks use Meta's inline link clicks. LPV is unavailable when Meta omits that action, and its aggregate is shown as unavailable when any included row has missing LPV data.
- Meta is the first live integration. The schema keys accounts and campaigns by platform so additional platform jobs can be added later.

# FormOS — Handover / Ops Manual

The operational source of truth: infrastructure, deploys, environment, runbooks, gotchas.
Engineering conventions live in [`CLAUDE.md`](CLAUDE.md), migrations in
[`DEPLOYMENT.md`](DEPLOYMENT.md), product spec in
[`FORMOS_SYSTEM_DOCUMENTATION.md`](FORMOS_SYSTEM_DOCUMENTATION.md).

**Rule:** any change to infra, deploy or env updates this file in the same PR.

---

## 1. At a glance

| Thing | Value |
| --- | --- |
| Repo | `DigiMediaCode/FormOs`, default branch `main` |
| Prod | https://formos.com.au |
| Dev | https://dev.formos.com.au |
| Sender email | `info@formos.com.au` (Lark Mail) |
| Host | Hostinger VPS, app at `/opt/FormOs` |
| Runtime | Docker container `formos` (image `formos:latest`), Node **22.23.4** (pinned in `Dockerfile`) |
| Reverse proxy | Containerized **Caddy** on the shared Docker network `evolara-production_backend`, routing to `formos:3001` by container name |
| Database | Supabase PostgreSQL (external). Prisma 7 via `@prisma/adapter-pg` |
| File storage | Google Drive / Dropbox, per-owner OAuth. Nothing stored on the VPS |
| Billing | Stripe (subscriptions, trials, portal, signature-verified webhooks) |

The container is **stateless**: the DB and uploads are both off-box, so the VPS can be rebuilt
without data loss. The only irreplaceable thing on the box is `/opt/FormOs/.env`; keep a copy
somewhere safe.

> **Open question:** the workflow deploys a single container named `formos`, and the Caddy
> example in `docker-compose.yml` routes `dev.formos.com.au`. Document here exactly which
> Caddy site blocks (prod, dev, or both) point at this container.

---

## 2. Deploy

**Deploy = merge to `main`.** `.github/workflows/deploy.yml` then:

1. SSHes to the VPS (secrets `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY`, optional `VPS_PORT`).
2. `cd /opt/FormOs && git fetch --all --prune && git reset --hard origin/main`
   (untracked files, including `.env`, are left alone).
3. `docker compose build --pull`. `--pull` refreshes the Node base image.
4. `docker compose up -d --wait --wait-timeout 300`. This waits for the healthcheck and dumps
   container logs and fails the run if the app doesn't come up healthy.
5. `docker image prune -f`, `docker compose ps`.

Manual re-run: GitHub → Actions → *Deploy to VPS* → **Run workflow**.

### Never do this

- **Never deploy through the Hostinger Docker Manager UI.** It runs compose without
  `/opt/FormOs/.env`, so the container boots with no secrets and login breaks.
  Deploy only via the GitHub Actions workflow, or by SSH (section 5).
- Never `prisma db push` against prod. Migrations only (see `DEPLOYMENT.md`).

### What happens where

| Stage | Does | Needs |
| --- | --- | --- |
| `docker build` (`Dockerfile`) | `npm ci`, `prisma generate`, `next build` | `DATABASE_URL`, `DIRECT_URL` as **build args** (sitemap and template pages prerender from the DB), `NEXT_PUBLIC_APP_URL` (inlined into the client bundle) |
| Container start (`docker-entrypoint.sh`) | `prisma migrate deploy`, then `npm start` → `next start -p 3001` | Full `.env` via `env_file` |
| Healthcheck | `fetch('http://127.0.0.1:3001/api/health')` must return < 500. That route never touches the DB (it runs every 30s, so it must not cost Supabase egress). It proves the server is up, not that the DB is reachable | — |

The DB URLs exist only in the throwaway build stage, not the final image.
Changing `NEXT_PUBLIC_APP_URL` requires a **rebuild**, not just a restart.

---

## 3. Environment (`/opt/FormOs/.env`)

Real values live only in the VPS `.env`, GitHub Actions secrets, and vendor consoles. **Never
commit secrets.** `.env.example` lists every key:

- **DB:** `DATABASE_URL` (Supabase pooled, port 6543, runtime), `DIRECT_URL` (Supabase direct,
  port 5432, Prisma CLI/migrations; `prisma.config.ts` throws without it).
- **Auth:** `AUTH_SECRET`. **Never change it in place.** It signs the `formos_session` cookie,
  so changing it logs every user out. Rotate it only deliberately, and expect the logouts.
- **Email:** `EMAIL_PROVIDER`, `LARK_APP_ID`, `LARK_APP_SECRET`, `LARK_SENDER_EMAIL`,
  `LARK_REDIRECT_URI`. **Keep `LARK_USER_ACCESS_TOKEN` EMPTY.** If it's set, it shadows the
  auto-refreshing token stored in the DB, and email stops when that static token expires.
- **OAuth sign-in:** `GOOGLE_AUTH_*`, `MICROSOFT_AUTH_*`, `FACEBOOK_AUTH_*`, `APPLE_AUTH_*`.
- **Storage:** `GOOGLE_CLIENT_ID/SECRET`, `GOOGLE_DRIVE_REDIRECT_URI`, `DROPBOX_APP_KEY/SECRET`,
  `DROPBOX_REDIRECT_URI`.
- **Stripe:** `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_BILLING_PORTAL_RETURN_URL`.
- **URLs:** `NEXT_PUBLIC_APP_URL`, `APP_URL`.

After editing `.env`, run `docker compose up -d --force-recreate` on the VPS. A plain restart
does not re-read `env_file`. If you changed `NEXT_PUBLIC_APP_URL` or the DB URLs, also add
`--build`.

---

## 4. Node.js version policy

- Node is pinned to an exact version in `Dockerfile` (`FROM node:X.Y.Z-bookworm-slim`), in
  `.nvmrc`, and as a floor in `package.json` `engines`. Keep all three in sync.
- **Why exact:** a floating tag (`node:22-…`) stays cached on the VPS, so rebuilds silently keep
  an old Node. That is how prod sat on a vulnerable Node 22 until Oct 2026.
- **On every Node security release** (https://nodejs.org/en/blog/vulnerability): bump the three
  pins, merge, and confirm the deploy is green.
- Node 22 maintenance ends **April 2027**. Plan the move to Node 24 LTS before then.

---

## 5. Runbooks

### Rotate Stripe keys (e.g. after a suspected exposure)
1. Stripe Dashboard → Developers → API keys → **Roll** the secret key. Use the expiry option so
   the old key keeps working a few minutes while you swap it.
2. Developers → Webhooks → the FormOS endpoint → **Roll signing secret**.
3. On the VPS, update `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` in `/opt/FormOs/.env`, then
   run `docker compose up -d --force-recreate`.
4. Verify: send a test webhook from Stripe (expect 200), and open the billing portal from
   `/dashboard/settings/billing`.
5. Check Developers → Logs for API calls you don't recognise.

### Email stopped (Lark Mail)
**How the token works:** a Super Admin connects the sender mailbox once, at Settings →
Integrations → Lark Mail. FormOS stores the OAuth tokens in the `UserIntegration` table (provider
`LARK_MAIL`). The access token lasts about 2h. The refresh token lasts about **7 days** and is
**single-use**: each renewal returns a new one and invalidates the old one. Lark also forces a full
re-authorization **365 days** after the original connect.

**Past incidents (Oct/Nov 2026):** FormOS only renewed the token when it sent an email. A quiet
week let the refresh token expire, and email stopped silently while the settings page still said
"Connected". Fixed by a keepalive (`lib/integrations/lark-mail/keepalive.ts`, started from
`instrumentation.ts`). It checks every 6h and renews when the refresh token is within 3 days of
expiry. The settings page now shows **Reconnect needed** with the last error.

**If email stops:**
1. Settings → Integrations → Lark Mail. If it shows *Reconnect needed*, click **Reconnect** and
   authorize `info@formos.com.au`. That fixes it immediately.
2. Logs: `docker compose logs formos | grep formos:lark`. Look for `token refresh failed`
   (it includes Lark's error code) or `Lark email API returned an error`.
3. Check `/opt/FormOs/.env`: `LARK_USER_ACCESS_TOKEN` must be **empty**, and
   `LARK_SENDER_EMAIL=info@formos.com.au` must be spelled exactly (a dev log once showed
   `info@formso.com.au`).
4. Lark error codes: 20037 means the refresh token expired, 20064 revoked, 20073 already used,
   20010 the user lost app permission. Every one of them needs a Reconnect.

### Junk signups / vulnerability scanners
**What it looks like:** many `USER` accounts named `pHqghUme` (Acunetix's test name) with emails like
`'.print(md5(31337)).'`, `|echo ...` or `bxss.me/...` (Dec 2026 incident). These are automated probes
for command injection, PHP injection and XSS. FormOS has no shell, `eval` or raw-SQL sinks, so those
payloads can't execute.

**Defences in code** (`lib/auth/signup-validation.ts`, `app/(auth)/actions.ts`):
- Strict server-side email format and name checks. Names can't contain markup, braces or links.
- A hidden honeypot field (`formos_hp_check`). Bots that fill it see "Account created", but nothing is
  created.
- 5 signup attempts per IP per hour (in-memory, so it resets on deploy).
- Every value placed in an HTML email is escaped (`lib/email/templates.ts`).

**If it happens again:**
1. Find the attacker's IP: `docker compose logs formos | grep "formos:security"`, or Caddy's access
   log.
2. Block the IP in the Caddyfile, then reload Caddy:
   ```
   @blocked remote_ip 203.0.113.7
   respond @blocked 403
   ```
   If Cloudflare sits in front, block it there instead (Security → WAF → Tools → IP Access Rules),
   because Caddy only sees Cloudflare's IPs.
3. Remove the junk accounts. **Easiest:** Admin → Users → **Show N suspicious signups**. Every
   account with an invalid email or the scanner's name is listed and ticked. Then click **Delete
   selected**. Super Admins, your own account, and users with forms or active billing are always
   skipped. You can also tick any users by hand and bulk delete them (500 max per click).
   Alternatively, in the Supabase SQL editor, run the SELECT, check every row, then run the DELETE:

```sql
-- FormOS: junk signups from the Dec 2026 scanner attack.
-- Run the SELECT first, check every row, then run the DELETE in the same transaction.
-- A junk account = invalid email OR the scanner's test name, AND no forms,
-- no workspace content, no subscription, not a Super Admin.
BEGIN;

CREATE TEMP TABLE junk_users ON COMMIT DROP AS
SELECT u.id, u.email, u."firstName", u."createdAt"
FROM "User" u
WHERE (
    u.email !~* '^[a-z0-9.!#$%&''*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,63}$'
    OR u."firstName" = 'pHqghUme'
    OR u."lastName" = 'pHqghUme'
  )
  AND u.role <> 'SUPER_ADMIN'
  AND NOT EXISTS (SELECT 1 FROM "Form" f WHERE f."ownerId" = u.id)
  AND NOT EXISTS (SELECT 1 FROM "UserSubscription" s WHERE s."userId" = u.id AND s."stripeSubscriptionId" IS NOT NULL);

SELECT count(*) AS junk_count FROM junk_users;
SELECT * FROM junk_users ORDER BY "createdAt";

-- When the list above is right, run these two lines. Otherwise run ROLLBACK;
DELETE FROM "User" WHERE id IN (SELECT id FROM junk_users);
COMMIT;
```

### Supabase egress over quota
Supabase Free includes **5 GB egress per month**. Egress is every byte the database sends to the
app, so it grows with page views. Known heavy paths and fixes (Jan 2027):
- The submissions list used to load every signature image, office data and form snapshot for every
  row: about 3.5 MB per view with 100 submissions. It now fetches only what the list shows
  (`lib/forms/submissions.ts`).
- The Docker healthcheck used to render the homepage every 30s. It now hits `/api/health`, which
  makes no DB calls.
- `getPlatformSettings()` is deduped to one query per request with React `cache()`.

**Where to look:** Supabase → Organization → Usage → Egress. The daily chart shows whether a spike
lines up with an event, and you can filter by project. Watch for new queries without a `select` that
pull `formSnapshot`, `signatures` or `data` for many rows, or without a `take`.

### Look at the running app (SSH)
```bash
cd /opt/FormOs
docker compose ps                      # health status
docker compose logs -f --tail=200 formos   # [formos:*] structured logs
docker exec formos node -v             # confirm the Node version actually running
```

### Manual deploy / rollback (SSH)
```bash
cd /opt/FormOs
git fetch --all --prune
git reset --hard origin/main           # or a known-good commit SHA to roll back
docker compose build --pull
docker compose up -d --wait --wait-timeout 300
```
A rollback does **not** undo DB migrations. Migrations must stay backward compatible, or be
reverted with a new forward migration.

---

## 6. Gotchas

- `.dockerignore` excludes `*.md`, `plugins/`, `.env*`, so none of these end up in the image.
- The rate limiter (`lib/security/rate-limit.ts`) is in-memory. That's fine with one container,
  but it is per-instance if you ever scale out.
- Caddy needs `request_body { max_size 20MB }`. Server actions accept up to 15 MB of uploads and
  signatures.
- `VPS_MIGRATION.md` is historical (PM2/Nginx plan). Don't follow its runtime steps.
- No CI runs on pull requests yet. The first build of a change happens on the prod VPS.

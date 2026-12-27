# Launch checklist (December 2026)

What to do on the Lightsail server to ship the current `main`, and what differs between the Windows laptop
and the Linux server. The full first-time setup is in `deploy/README.md`; this list covers the changes since
then (PayU code, security headers, error pages, SEO, polish).

## 1. Settings: `/var/www/nammawedding/shared/.env`

`sudo nano /var/www/nammawedding/shared/.env`. New lines are marked **new**; check the others are right.

| Setting | Value on the server | Notes |
|---|---|---|
| `APP_URL` | `https://nammawedding.com` | Exactly this: https, no `www`, no trailing slash. Used in emails, PayU return URLs, the sitemap, canonical links and share images. |
| `DATABASE_URL` | (written by `create-database.sh`) | The `namma_app` MySQL user, never root. |
| `JWT_SECRET` | (written by `create-database.sh`) | Must differ from the laptop's. |
| `TOTP_ENCRYPTION_KEY` **new** | (written by `create-database.sh`; run it again **before** the next deploy, `update.sh` stops without it) | Encrypts the admins' authenticator secrets. Must differ from the laptop's. Never change it, and keep a copy with your other secrets: with another key every admin has to set up the authenticator again. |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `MAIL_FROM` | Gmail: `smtp.gmail.com`, `465`, the Gmail address, the app password | In production the site **cannot** register anyone without working SMTP (no console fallback). |
| `STORAGE_DRIVER` | `local` | |
| `UPLOAD_DIR` | `/var/lib/nammawedding/uploads` | Outside the code folder, so deploys never delete photos. |
| `PAYMENT_PROVIDER` | `mock` | Keep `mock` until PayU or Paytm sends **live** keys (then see README section 14 or 15). |
| `ALLOW_MOCK_PAYMENTS` | `false` | Checkout then says "Online payments are opening soon". |
| `PAYU_KEY` **new** | empty for now | Live key from the PayU dashboard, later. |
| `PAYU_SALT` **new** | empty for now | Live salt, later. Never put it anywhere but this file. |
| `PAYU_MODE` **new** | `live` | Only used once `PAYMENT_PROVIDER="payu"`. |
| `PAYTM_MID` / `PAYTM_MERCHANT_KEY` **new** | empty for now | Live MID and merchant key from the Paytm dashboard, later (README section 15). Never put the key anywhere but this file. |
| `PAYTM_WEBSITE` **new** | `DEFAULT` | The live website name. |
| `PAYTM_MODE` **new** | `live` | Only used once `PAYMENT_PROVIDER="paytm"`. |
| `PAYTM_HOST` **new** | empty | Only if Paytm support names another host than `https://secure.paytmpayments.com`. |
| `PAYTM_TEST_HOST` **new** | empty | Automated tests only; ignored in production. |
| `TEST_PRICE_RUPEES` **new** | empty | Set `"1"` only for the ₹1 live test (README section 15), then empty it again. |
| `ADMIN_EMAIL` | the admin login | `ADMIN_PASSWORD` should already be deleted after the first seed. |
| `SMS_ENABLED` **new** | `false` | Until DLT approval. Mobile numbers are saved at registration, not verified. |
| `SMS_PROVIDER` **new** | `mock` | Switch to `msg91` together with `SMS_ENABLED="true"` (the site refuses to send with `mock` in production). |
| `MSG91_AUTH_KEY` **new** | empty for now | From the MSG91 dashboard, once the account is set up. |
| `MSG91_TEMPLATE_ID` **new** | empty for now | The MSG91 OTP/Flow template (its text uses `##otp##`). |
| `MSG91_SENDER_ID` **new** | empty for now | The 6-letter DLT sender ID (header). |
| `MSG91_DLT_ENTITY_ID` **new** | empty for now | Your DLT principal entity ID. |
| `MSG91_DLT_TEMPLATE_ID` **new** | empty for now | The DLT template ID of the OTP message. |
| `ALLOW_MOCK_SMS` **new** | `false` (or leave out) | Testing only. Never `true` on the live site. |

## 2. Deploy the code

```bash
# from your PC, only if files in deploy/ changed (nginx.conf did): copy the deploy folder again (README step 6)
sudo -iu nammawedding bin/update.sh
```

`update.sh` does a fresh clone, `npm ci`, **`prisma migrate deploy`**, `next build`, then reloads PM2 and
rolls back by itself if the new version does not answer.

**Migrations it will apply** (check with `cd /var/www/nammawedding/current && npx prisma migrate status`):

| Migration | What it does |
|---|---|
| `20261214100000_order_is_test` | Adds `Order.isTest` (marks test-gateway payments so revenue leaves them out) and marks earlier mock orders as tests. |
| `20261215090000_live_profiles_no_preapproval` | Profiles and photos go live without pre-approval; member reports (from the previous release, if not yet deployed). |
| `20261215120000_showcase_phone_admin_log` | Public preview settings on `Profile` (off for everyone), `User.isDemo` (set for `@example.test` accounts), `User.phoneVerifiedAt`, a unique index on `User.phone`, and the `AdminAction` log table. **If two accounts share a phone number**, the newer account's number is cleared first (the oldest keeps it); check with the query below before deploying. |
| `20261227120000_super_admin_role` | Adds the `SUPER_ADMIN` role and makes every existing admin a super admin. After this, rolling the code back to an older release stops those logins working (older code does not know the role) until you deploy forward again. |
| `20261227180000_admin_two_factor_and_panel` | Admin authenticator (sessions, secrets, backup codes, known devices), login history, private notes, new bell entries; keeps the admin's email on each `AdminAction`. Every admin is logged out by this release and sets up the authenticator at the next login. |
| `20261227200000_matches_and_stories` | Matches (one per accepted interest), their status history and notes, and success stories. Interests that were already accepted become matches; those where a member blocked the other or deleted the account are marked as ended. Nobody is notified about these old matches. |

Earlier migrations (`init`, `plan_badge_and_feature_flags`, `profile_consent`) should already be applied.
All of them use the exact table names (`Order`, `Profile`, …): MySQL on Linux treats `order` and `Order` as
different tables, and this was checked for every migration.

## 3. Nginx (security headers moved into the app)

The app now sends Content-Security-Policy, X-Frame-Options, X-Content-Type-Options, Referrer-Policy and
Permissions-Policy itself; nginx keeps only HSTS (so no header is sent twice). Install the new config:

```bash
sudo cp ~/deploy/nginx.conf /etc/nginx/sites-available/nammawedding.conf
sudo nginx -t && sudo systemctl reload nginx
curl -sI https://nammawedding.com | grep -iE 'strict-transport|content-security|x-frame|x-content-type'
```

Each of the four headers should appear **once**.

## 4. One-time items still open from earlier

- Re-run `sudo bash ~/deploy/setup-server.sh` once if you have not since 13 December (nightly photo backups).
- Keep Lightsail automatic snapshots on.

## 5. Check the live site (10 minutes, on your phone)

1. Home, Plans, About, Contact, Privacy, Terms, Refund pages open; `/anything-wrong` shows the branded 404.
2. Register a real account with your own email: the code arrives, verification works, profile setup opens.
3. Publish that profile: it is live at once. Log in as the admin: it is under **New profiles**. Log in as the member: search and matches work.
4. Checkout says "Online payments are opening soon" (mock is off). No GST anywhere.
5. `https://nammawedding.com/robots.txt` and `/sitemap.xml` open; sharing the home link on WhatsApp shows
   the Nammawedding preview image.
6. Run https://pagespeed.web.dev on the home and plans pages (mobile). Local runs gave 86–94 for these
   (simulated); the real server with HTTP/2 and gzip is usually a little faster.
7. Google Search Console: add the domain and submit `https://nammawedding.com/sitemap.xml`.

## 6. Windows laptop vs Linux server: what differs

| Area | Laptop (Windows) | Server (Linux) | What protects us |
|---|---|---|---|
| Table names | MySQL ignores case | `Order` ≠ `order` | Migrations checked; if `prisma migrate dev` on Windows writes lowercase names, fix them before committing. |
| File names | `Logo.png` = `logo.png` | Different files | TypeScript rejects wrong-case imports; image paths in `public/` were checked. Keep file names lowercase. |
| Line endings | CRLF possible | Scripts need LF | `.gitattributes` forces LF for `*.sh` and `nginx.conf`. |
| Native packages | Windows builds of `sharp`, Prisma | Linux builds | Never copy `node_modules` or `.next`; `update.sh` installs and builds on the server. |
| Fonts | | | `next/font` downloads Google Fonts at build time: the server needs internet while building. |
| Memory | 8 GB | 2 GB | `setup-server.sh` adds 2 GB swap; `update.sh` limits the build's memory. |
| Email | Console when `SMTP_HOST` is empty (dev) | SMTP required | Registration shows "could not send the email" if SMTP breaks: check `pm2 logs`. |
| Cookies | http://localhost works | Secure cookies: HTTPS only | Always use https://nammawedding.com, never the bare IP. |
| Photos | `./storage/uploads` | `/var/lib/nammawedding/uploads` | `UPLOAD_DIR`; nightly backup. |
| Client IP (rate limits) | `unknown` locally | From nginx | nginx overwrites `X-Forwarded-For`; don't put another proxy in front without updating it. |
| Time zone | IST | Usually UTC | The database stores UTC; pages and emails show Asia/Kolkata time. Backups run on server time. |
| Process | `npm run dev` | One PM2 process | Keep one process (the data cache lives in memory). |

Before deploying `20261215120000_showcase_phone_admin_log`, see whether any phone number is used twice
(the migration clears it on the newer accounts, who can add a new number in My profile):

```sql
SELECT phone, COUNT(*) FROM User WHERE phone IS NOT NULL GROUP BY phone HAVING COUNT(*) > 1;
```

## 7. Not in this release (decide before or soon after launch)

- **SMS verification**: built and switched off (`SMS_ENABLED="false"`). After DLT approval, fill in the MSG91
  settings, set `SMS_PROVIDER="msg91"` and `SMS_ENABLED="true"`, reload PM2, and test with your own number first:
  the MSG91 connection has not been tried against a real account yet.

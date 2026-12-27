# Deploying Nammawedding to AWS Lightsail

From a brand-new server to **https://nammawedding.com**. Follow the steps in order. Commands in
`PowerShell` blocks run on your Windows PC; `bash` blocks run on the server (over SSH).

Replace these placeholders wherever they appear:

| Placeholder | Meaning |
|---|---|
| `SERVER_IP` | the Lightsail **static IP** (step 3) |
| `YOUR-GITHUB-USERNAME` | your GitHub user (or organisation) name |
| `C:\keys\nammawedding.pem` | where you saved the Lightsail SSH key (step 2) |

**How it is laid out on the server**

| What | Where |
|---|---|
| Code (one folder per deploy) | `/var/www/nammawedding/releases/<date>`; the live one is `/var/www/nammawedding/current` |
| Settings and secrets | `/var/www/nammawedding/shared/.env` (only the app user can read it) |
| Member photos (uploads) | `/var/lib/nammawedding/uploads`, **outside the code**, so deploys never delete them |
| Database backups | `/var/backups/nammawedding/mysql` (daily at 02:30, last 7 days) |
| Photo backups | `/var/backups/nammawedding/photos`, one dated folder per day (same run, last 7 days). Photos already in the previous day's folder are hard links, so each day only adds the new photos' size. |
| App logs | `/var/www/nammawedding/logs`, or `pm2 logs` |
| Nginx site | `/etc/nginx/sites-available/nammawedding.conf` |

The app runs as a separate user, `nammawedding` (not root, not `ubuntu`), on `127.0.0.1:3000`. Nginx is the
only thing the internet talks to.

---

## 1. Put the code on GitHub (private)

On your PC, in the project folder (`E:\Hubballi clients\Namma Wedding`):

```powershell
git init -b main
git add -A
git status            # check: NO .env, NO storage/ or uploads/ in the list
git commit -m "Nammawedding v1"
```

Create an **empty private** repository on GitHub: github.com → **New repository** → name `nammawedding` →
**Private** → do *not* add a README, .gitignore or licence → **Create**. Then:

```powershell
git remote add origin https://github.com/YOUR-GITHUB-USERNAME/nammawedding.git
git push -u origin main
```

(If you have the GitHub CLI: `gh repo create nammawedding --private --source . --push` does both.)

Every later change: `git add -A`, `git commit -m "what changed"`, `git push`, then deploy (step 13).

## 2. Create the Lightsail instance

1. lightsail.aws.amazon.com → **Create instance**.
2. Region: **Mumbai (ap-south-1)** (closest to your members).
3. Platform **Linux/Unix** → **OS Only** → **Ubuntu 24.04 LTS**.
4. SSH key: keep the default key and **Download** it. Save it as `C:\keys\nammawedding.pem`.
5. Plan: **2 GB RAM** (or bigger).
6. Name: `nammawedding-prod` → **Create instance**.

Make the key usable by Windows' SSH (it refuses keys that other users can read):

```powershell
icacls C:\keys\nammawedding.pem /inheritance:r
icacls C:\keys\nammawedding.pem /grant:r "$($env:USERNAME):(R)"
```

## 3. Static IP

Instance → **Networking** → **Attach static IP** (or *Networking → Create static IP*), attach it to
`nammawedding-prod`. Note the address: this is `SERVER_IP`. It never changes, even after a reboot.

## 4. Lightsail firewall

Instance → **Networking** → **IPv4 Firewall**. Make the rules exactly:

| Application | Protocol | Port |
|---|---|---|
| SSH | TCP | 22 |
| HTTP | TCP | 80 |
| HTTPS | TCP | 443 ← **add this one**, it is not there by default |

Do the same under **IPv6 Firewall** (or switch IPv6 networking off). For extra safety you can restrict SSH to
your own IP address. The server also runs its own firewall (ufw) with the same three ports.

## 5. GoDaddy DNS

GoDaddy → **My Products** → `nammawedding.com` → **DNS** → **DNS Records**:

| Type | Name | Value | TTL |
|---|---|---|---|
| A | `@` | `SERVER_IP` | 600 seconds |
| CNAME | `www` | `nammawedding.com` (or `@`) | 1 hour |

- **Edit** the existing `A @` record (GoDaddy's "Parked" record) rather than adding a second one; there must be
  only one `A @` record.
- Delete any `AAAA @` record (the parked page's IPv6).
- If **Domain forwarding** is switched on for the domain, turn it **off**.
- Leave the `MX`/`TXT` records alone if you use email on this domain.

Check from your PC (it can take 5 minutes to a few hours):

```powershell
nslookup nammawedding.com
nslookup www.nammawedding.com
```

Both must show `SERVER_IP` before step 10.

## 6. Prepare the server

Copy the `deploy` folder to the server and log in:

```powershell
cd "E:\Hubballi clients\Namma Wedding"
scp -i C:\keys\nammawedding.pem -r deploy ubuntu@SERVER_IP:~/
ssh -i C:\keys\nammawedding.pem ubuntu@SERVER_IP
```

(Type `yes` the first time.) On the server:

```bash
sudo bash ~/deploy/setup-server.sh
```

This takes 5–10 minutes. It installs Node.js 22 LTS, PM2, MySQL 8, Nginx and Certbot, adds 2 GB of swap,
turns on the firewall (22/80/443), creates the `nammawedding` user and folders, and installs the daily
backup. It is safe to run again.

## 7. Database and settings (.env)

```bash
sudo bash ~/deploy/create-database.sh
```

This creates the `namma_wedding` database and a **dedicated MySQL user `namma_app`** (only allowed on this
database, only from this server) with a random 41-character password. It writes the connection string and
a random `JWT_SECRET` and `TOTP_ENCRYPTION_KEY` (for the admins' authenticator) into `/var/www/nammawedding/shared/.env`. No password is shown on screen. The SQL it
runs is in `deploy/mysql-create-user.sql`. Every step prints a ✔ line and the script ends with a list of
the settings in the file (names only); if the `.env` already exists, its other values are kept. It ends
with `✔ Done` or a list of values still to fill in. If it stops, the last `✖` line says why.

Now fill in the remaining values:

```bash
sudo nano /var/www/nammawedding/shared/.env
```

- `SMTP_PASS`: a Gmail **App password** for nammawedding.help@gmail.com: Google Account → Security →
  turn on **2-Step Verification** → **App passwords** → create one named "Nammawedding" → paste the 16
  letters (no spaces). The normal Gmail password will **not** work.
- `ADMIN_EMAIL`: the admin login email.
- `ADMIN_PASSWORD`: a strong password (12+ characters). You will delete this line after step 9.

Save with `Ctrl+O`, `Enter`, exit with `Ctrl+X`.

## 8. Let the server download the code (GitHub deploy key)

```bash
sudo -iu nammawedding
ssh-keygen -t ed25519 -C "nammawedding-server" -f ~/.ssh/id_ed25519 -N ""
cat ~/.ssh/id_ed25519.pub
```

Copy the line it prints. GitHub → your `nammawedding` repo → **Settings** → **Deploy keys** → **Add deploy
key** → title `lightsail`, paste the key, leave **Allow write access unticked** → **Add key**. Back on the
server (still as `nammawedding`):

```bash
ssh -T git@github.com          # type "yes"; it should say "successfully authenticated"
echo 'REPO_URL="git@github.com:YOUR-GITHUB-USERNAME/nammawedding.git"' > ~/shared/deploy.conf
exit
```

## 9. First deploy and seed

```bash
sudo -iu nammawedding bin/update.sh
```

It downloads the code, installs packages, creates the database tables (`prisma migrate deploy`), builds the
site, and starts it with PM2. The first run takes several minutes. It ends with `✔ Deployed`.

Create the admin account and the membership plans (no demo profiles):

```bash
sudo -iu nammawedding bash -c 'cd current && npm run db:seed:prod'
sudo -iu nammawedding pm2 save
```

Then remove the admin password from the settings file (it is only needed for seeding):

```bash
sudo sed -i '/^ADMIN_PASSWORD=/d' /var/www/nammawedding/shared/.env
```

Check the app answers locally: `curl -I http://127.0.0.1:3000` should show `HTTP/1.1 200 OK`.

## 10. HTTPS certificate (Let's Encrypt)

DNS must already point to the server (step 5).

```bash
sudo certbot certonly --nginx \
  -d nammawedding.com -d www.nammawedding.com \
  -m nammawedding.help@gmail.com --agree-tos --no-eff-email \
  --deploy-hook "systemctl reload nginx"
```

Certificates renew automatically (a systemd timer runs twice a day). Test renewal:
`sudo certbot renew --dry-run`.

## 11. Nginx site

```bash
sudo -iu nammawedding bash -c 'cat current/deploy/nginx.conf' | sudo tee /etc/nginx/sites-available/nammawedding.conf >/dev/null
sudo ln -sf /etc/nginx/sites-available/nammawedding.conf /etc/nginx/sites-enabled/nammawedding.conf
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

`nginx -t` must say `syntax is ok` and `test is successful`. The site sends `www` and `http://` to
`https://nammawedding.com` (301), allows uploads up to 10 MB, gzips text, and caches build files for a year.

## 12. Check everything

- https://nammawedding.com loads with a padlock.
- http://nammawedding.com and https://www.nammawedding.com both end up at https://nammawedding.com.
- Register a test account: the OTP email arrives (check Spam the first time).
- Log in as admin → scan the QR code with Google Authenticator, save the backup codes → you land on `/admin`.
- Backups: `sudo /usr/local/sbin/nammawedding-backup-mysql`. It prints one line for the database and one for
  the photos. Then check `sudo ls -lh /var/backups/nammawedding/mysql` and `sudo ls /var/backups/nammawedding/photos`.
  The nightly runs log to `/var/log/nammawedding-backup.log`.
- Reboot test: `sudo reboot`, wait a minute, and the site comes back by itself (PM2 starts on boot).

**Recommended:** in Lightsail, instance → **Snapshots** → turn on **Automatic snapshots** (daily copy of the
whole disk, including photos and the backup folder). The database and photo backups are on the same disk
as the site, so a lost server loses them too: keep automatic snapshots on, and download a database backup now and then: `scp -i C:\keys\nammawedding.pem ubuntu@SERVER_IP:/tmp/x.sql.gz .` after
`sudo cp /var/backups/nammawedding/mysql/<latest>.sql.gz /tmp/x.sql.gz && sudo chmod 644 /tmp/x.sql.gz`
(delete `/tmp/x.sql.gz` afterwards).

---

## 13. Everyday tasks

**Deploy a new version** (after `git push` from your PC):

```bash
sudo -iu nammawedding bin/update.sh
```

If the build fails, the live site keeps running the previous version. If the new version does not answer,
the script switches back automatically.

**Undo the last deploy:** `sudo -iu nammawedding bin/update.sh --rollback`. Code only: database migrations
are not undone.

**Logs:** `sudo -iu nammawedding pm2 logs nammawedding --lines 100` · Nginx:
`sudo tail -f /var/log/nginx/nammawedding.error.log`

**Restart the app:** `sudo -iu nammawedding pm2 restart nammawedding`

**Status:** `sudo -iu nammawedding pm2 status` · `free -h` (memory) · `df -h` (disk)

**Change a setting** in `.env`: `sudo nano /var/www/nammawedding/shared/.env`, then
`sudo -iu nammawedding bin/update.sh` (values such as `APP_URL` are baked in at build time, so redeploy
rather than just restarting).

**Restore a backup** (overwrites the current data). Use the database file and the photo folder from the
**same night** (same date and time in their names), so photos and the database match:

```bash
sudo ls /var/backups/nammawedding/mysql /var/backups/nammawedding/photos
gunzip -c /var/backups/nammawedding/mysql/<file>.sql.gz | sudo mysql namma_wedding
# Photos: make the uploads folder exactly like the snapshot (the trailing slashes matter)
sudo rsync -a --delete /var/backups/nammawedding/photos/<same date_time>/ /var/lib/nammawedding/uploads/
sudo chown -R nammawedding:nammawedding /var/lib/nammawedding/uploads
sudo -iu nammawedding pm2 restart nammawedding
```

To get back just one member's photos, restoring the database alone is not needed: copy the files named in their
`Photo` rows (`storageKey` + `.lg.webp` / `.th.webp`) from a snapshot into the same place under `uploads/`.

**Change the database password:** `sudo bash ~/deploy/create-database.sh --rotate`, then redeploy.

**Updated deploy files** (`setup-server.sh`, `backup-mysql.sh`): copy the `deploy` folder again (step 6) and
re-run `sudo bash ~/deploy/setup-server.sh`. Your server needs this once to start backing up photos (added 13 December 2026). `update.sh` refreshes itself on every deploy. `nginx.conf`
changes: repeat step 11.

## 14. Online payments with PayU (only once the live keys arrive)

The site runs with `PAYMENT_PROVIDER="mock"` until PayU sends the **live** key and salt. Do **not** set
`PAYMENT_PROVIDER="payu"` on this server with test keys: test payments activate memberships for free.

1. **PayU Dashboard → Developers → API keys** (live mode): copy the **Key** and the **Salt**.
2. **PayU Dashboard → Developers → Webhooks → Create Webhook**: Type **Payments**, URL
   `https://nammawedding.com/api/v1/payments/webhook/payu`. Create one for the event **Successful** and
   one for **Failed**. Do not add Refund or Dispute webhooks (they are unsigned, so the site refuses them).
3. In PayU's settings, make sure **no convenience / internet handling fee** is added for the customer. The
   site promises "Final price, no hidden charges". (PayU's shared test merchant adds one, so test pages
   show it; the live account must not.)
4. On the server: `sudo nano /var/www/nammawedding/shared/.env` and set
   ```
   PAYMENT_PROVIDER="payu"
   PAYU_KEY="<live key>"
   PAYU_SALT="<live salt>"
   PAYU_MODE="live"
   ALLOW_MOCK_PAYMENTS="false"
   ```
   then `sudo -iu nammawedding pm2 restart nammawedding --update-env`.
5. Buy the cheapest plan yourself with a real UPI payment, check the receipt, the "membership is active"
   email and Admin → Payments (PayU ID, status *captured*). Refund it from the PayU dashboard if you like.

How it is protected: the browser's return from PayU is never trusted on its own. PayU's signature (hash,
made with the secret salt) must match, and a success only counts once PayU's Verify Payment API confirms
it server to server, or a signed webhook arrives. Each order can turn into a membership only once. If a
member closes the tab after paying, the webhook (or their next visit to the order page) still activates it.

If Admin → Payments shows **"2 successful payments: check and refund extras"**, PayU took money twice
for one order: refund the extra payment from the PayU dashboard (search by the PayU ID).

## 15. Online payments with Paytm (only once the live keys arrive)

Same rule as PayU: the site runs with `PAYMENT_PROVIDER="mock"` until Paytm activates the **live** account. Never set
`PAYMENT_PROVIDER="paytm"` with `PAYTM_MODE="test"` on this server: test payments activate memberships for free.
Only one gateway is active at a time (`PAYMENT_PROVIDER`); orders already paid through another one keep working.

1. **Paytm dashboard → Developers → API keys** (live / production mode): copy the **MID** and the **Merchant Key**
   (16 characters). The live *website name* is normally **DEFAULT** (shown next to the keys).
2. **Webhook:** Paytm dashboard → **Developers → Webhooks** (or *Settings → Webhooks*) → **Payment Status** →
   URL `https://nammawedding.com/api/v1/payments/webhook/paytm`. Paytm only calls port 443, so it must be the https
   address. If the dashboard has no webhook option, ask Paytm support to enable the *Payment Status* webhook on that
   URL. Do not add refund or other webhooks. The site checks the CHECKSUMHASH of every webhook and then asks
   Paytm's Transaction Status API before it activates anything.
3. Make sure Paytm adds **no convenience fee** for the customer (Dashboard → Settings → Payment / Convenience fee,
   or ask Paytm). The site promises "Final price, no hidden charges".
4. On the server: `sudo nano /var/www/nammawedding/shared/.env` and set
   ```
   PAYMENT_PROVIDER="paytm"
   PAYTM_MID="<live MID>"
   PAYTM_MERCHANT_KEY="<live merchant key>"
   PAYTM_WEBSITE="DEFAULT"
   PAYTM_MODE="live"
   PAYTM_HOST=""
   PAYTM_TEST_HOST=""
   ALLOW_MOCK_PAYMENTS="false"
   TEST_PRICE_RUPEES="1"
   ```
   then `sudo -iu nammawedding pm2 restart nammawedding --update-env`. Check the keys first with
   `cd /var/www/nammawedding/current && sudo -u nammawedding npm run paytm:check` (it creates an unpaid ₹1 order on
   Paytm and prints Paytm's answer; "RESULT: OK" means the live keys work). `PAYTM_HOST` stays empty unless Paytm
   support gives you another host.
5. **₹1 live test:** with `TEST_PRICE_RUPEES="1"` every order charges ₹1 (the admin dashboard shows a red
   *Test price is on* warning). Buy a plan with a real UPI payment. Check: the receipt shows the *Paytm transaction
   ID*, the "membership is active" email has the same ID, and Admin → Payments shows *Paytm*, `01 Txn Success` and
   *Test price*. In `pm2 logs`, look for `[payments] paytm … signature did not verify` warnings (there should be none).
   Then test a failure (close Paytm's page): *Payment not completed* and *Try again*.
6. **Turn the test price off:** delete the `TEST_PRICE_RUPEES` line (or set it to `""`) and restart as in step 4.
   The red warning on the admin dashboard disappears. Refund the ₹1 payments from the Paytm dashboard if you like.
   Then delete the test membership from Admin → Members if it should not stay active.

How it is protected: the merchant key never leaves the server and is never logged. The browser's return from
Paytm (callback) and the webhook both need a valid CHECKSUMHASH, made with the merchant key, and a success
only counts once Paytm's **Transaction Status API** confirms it server to server with the exact order amount.
Each order can turn into a membership only once. If a member closes the tab after paying, the webhook (or their
next visit to the order page) still activates it. A "success" webhook that Paytm's status API does not confirm
yet stays open, so Paytm's retry is checked again.

## Troubleshooting

**`npm ci` / `prisma generate` says `DATABASE_URL` is missing:** run
`sudo bash ~/deploy/create-database.sh` (it adds `DATABASE_URL`, `JWT_SECRET` and `TOTP_ENCRYPTION_KEY` without touching the
other values). If you created the `.env` yourself with `sudo nano`, it belongs to root and the app user
cannot read it; the script fixes the owner, or by hand:
`sudo chown nammawedding:nammawedding /var/www/nammawedding/shared/.env && sudo chmod 600 /var/www/nammawedding/shared/.env`.

| Problem | Check |
|---|---|
| Admin lost their phone and has no backup codes | Another super admin: **Team → Reset authenticator**. Otherwise `sudo -iu nammawedding`, `cd /var/www/nammawedding/current`, `npm run admin:reset-2fa -- <admin email>`. |
| Admin login says "not set up on the server yet" | `TOTP_ENCRYPTION_KEY` is missing from the `.env`: run `sudo bash ~/deploy/create-database.sh`, then deploy again. |
| `502 Bad Gateway` | App not running: `sudo -iu nammawedding pm2 status` / `pm2 logs`. |
| Checkout says "We could not reach the payment gateway" (Paytm) | `pm2 logs` shows `[payments] paytm could not start order … refused: <code> <message>`. Check `PAYTM_MID`, `PAYTM_MERCHANT_KEY`, `PAYTM_WEBSITE` and `PAYTM_MODE` belong together (live keys with `DEFAULT` and `live`), then run `npm run paytm:check` and send its output to Paytm support. |
| Certbot fails | DNS not pointing yet (`nslookup`), or port 80 closed in the Lightsail firewall. |
| Site not loading at all | HTTPS 443 missing in the Lightsail firewall (step 4). |
| OTP emails not arriving | `SMTP_PASS` must be a Gmail App password; see `pm2 logs` for SMTP errors. |
| Build killed / very slow | Memory: check `free -h` shows 2 GB swap; close other work; retry. |
| `Permission denied (publickey)` on deploy | Deploy key missing on GitHub, or `REPO_URL` uses https instead of `git@github.com:`. |

# Testing free vs paid members

Step-by-step checks for search, profile privacy, checkout, contact views, interests, photos and the admin tables.

**Automated tests:**
- `npm test` runs the photo processing, storage and PayU hash checks. No server is needed.
- `npm run test:e2e:payu` checks the PayU security rules against a running local app in PayU test mode (see section 3b).
- `npm run test:e2e:photos` runs the full photo flow against a running local app. Set `BASE_URL` if it isn't on port 3000. It uses and resets the demo members, so it refuses to run against the live site.
Payments use the **test gateway**: no money moves, and every receipt says "Test payment".

## Setup

**Locally**

1. Run `npm run db:seed`. This creates the admin from `ADMIN_EMAIL` / `ADMIN_PASSWORD` in `.env`, the plans, and 30 test members.
2. Start the app with `npm run dev`. If `SMTP_HOST` is empty, emails, including OTP codes, are printed in the terminal.

**On the live server**

1. Set `ALLOW_MOCK_PAYMENTS="true"` in `.env` and restart with `pm2 restart all`.
2. Test with your own accounts. The demo members are not created in production.
3. When you are done, set it back to `"false"` and restart. Until the real gateway is added, checkout then says "Online payments are not open yet".

**Test members** (password `TestUser123`)

| Email | Profile ID | Gender |
|---|---|---|
| test01@example.test | NW900001 | Female |
| test02@example.test | NW900002 | Male |
| test03@example.test | NW900003 | Female |
| test04@example.test | NW900004 | Male |

- Odd numbers are women and even numbers are men.
- test06, test12, test18, test24 and test30 are *Hidden* by the team, so they never appear in search.
- Use two browsers, or one normal and one private window, so you can be a man and a woman at the same time.

## 1. Free member: browse and search

Log in as **test02** (free, male).

1. Open **Search**. Only **live women** appear, 12 per page. Each card shows a photo placeholder, first name, age, profile ID, city, religion and mother tongue.
2. Try each filter: age from/to, religion (Hindu / Muslim / Christian / Other), marital status, city and education. Every result should match. Clear the filters to get everything back.
3. If there is more than one page, move between pages. The filters should stay applied.
4. Open **Matches**. These are suggestions based on test02's partner preferences. If no one fits, a message suggests widening the preferences.
5. Search for test12 by city or browse all pages: a *Hidden* profile never appears.

## 2. Free member: profile view

Still logged in as test02, open **NW900001**.

1. **Visible:** photo placeholder, first name, age, city, religion, mother tongue and profile ID.
2. **Locked:** About, Basic details, Education & career, Family, Lifestyle and Horoscope show blurred bars with an **Upgrade to view** button.
3. **Contact details:** locked, with **Upgrade to view**. **Interest:** shows **Upgrade to send interest**.
4. **Server check, the important one.** Locked values must not be in the page at all:
   - Right-click → *View page source* and search for `Rao` (Ananya's last name), `example.test` or `+91`. **None should be found.**
   - Or open `/api/v1/profiles/NW900001`: `details` is `null`, `contact.state` is `"LOCKED"`, and there is no phone or email.
5. Open `/profile/NW900004`, another man: the page says the profile is not available.
6. Open your own ID, `/profile/NW900002`: it takes you to **My profile**.

## 3. Checkout with the test gateway

Still logged in as test02.

1. Go to **Plans** and choose **Gold**. Checkout shows the plan, the price (₹1,815), the validity, the contact views, and "Memberships are non-refundable once activated". **There is no GST anywhere.**
2. Click **Pay now**. The *Test payment* page opens with **Payment succeeds** and **Payment fails**.
3. Click **Payment fails**. You see "Payment did not go through" with **Try again**. The account page still shows **Free**.
4. Try again and click **Payment succeeds**. You see **Payment successful** and a receipt with:
   - business name and address (Anupama Arcade, Hubballi), phone and email
   - order ID, payment ID and date
   - member name and profile ID
   - plan, validity and contact views
   - total ₹1,815, no GST
   - **Print or save as PDF** works.
5. A **"Your Gold membership is active"** email arrives. Locally, it is printed in the terminal.
6. Refresh the receipt page or press Back. Nothing is charged or activated twice.
7. Admin → **Payments** shows both orders: one FAILED and one PAID, marked *Test payment*.

## 3b. Checkout with PayU in test mode (local only)

Uses PayU's own test page; no money moves. Never do this on the live server.

1. In `.env` set `PAYMENT_PROVIDER="payu"`, `PAYU_MODE="test"`, `PAYU_KEY="gtKFFx"` and
   `PAYU_SALT="4R38IvwiV57FwVpsgOvTXBdLE4tHUXFW"` (PayU's public test merchant), then restart `npm run dev`.
2. Log in as a member without a plan, choose **Gold** and click **Pay ₹1,815**. PayU's checkout opens
   (merchant "Testpayu"). It may add an *Internet Handling Fee*: that is the shared test merchant's setting.
3. **UPI success:** UPI → *Enter Any UPI ID* → `anything@payu` → Apply → Proceed. Click the *"Click"* link
   (it opens PayU's simulator) and press **Success**. You come back to **Payment successful** with the PayU
   payment ID, *Paid by UPI* and no GST, and the "membership is active" email is printed in the terminal.
   - If the browser shows a connection error on `testtxncdn.payubiz.in`, that is PayU's test server. Just open
     `http://localhost:3000/checkout/<Transaction Id shown on PayU's page>` (it is our order ID): the order
     page asks PayU's Verify API and activates the membership.
4. **UPI failure:** same, but choose a failure in the simulator. You see **Payment not completed** with the
   bank's reason and **Try again**. No membership.
5. **Cards:** test card `5123 4567 8901 2346`, 05/30, CVV 123, OTP 123456. PayU's *shared* test merchant
   currently declines cards ("Preferred Gateway not set", error E800), so this only shows the failure page.
   Your own PayU test keys may allow cards.
6. **Cancel:** press PayU's **Back** and cancel. You see **Payment not completed** and **Try again**.
7. Admin → **Payments** shows each order with *PayU*, the status, and the PayU ID.
8. Run `npm run test:e2e:payu`. It checks that a tampered or merely signed browser return never activates
   anything, that webhooks need PayU's hash and never activate twice, that wrong amounts are refused, and
   that other members and non-admins can't see the payments.
9. Set `PAYMENT_PROVIDER="mock"` again when you are done.

## 3c. Checkout with Paytm in test mode (local only)

Uses Paytm's staging servers; no money moves. Never do this on the live server with test keys.

1. In `.env` set `PAYMENT_PROVIDER="paytm"`, `PAYTM_MODE="test"`, `PAYTM_WEBSITE="WEBSTAGING"`, and `PAYTM_MID` /
   `PAYTM_MERCHANT_KEY` from the Paytm dashboard (*Developers → API keys*, **test** mode). Optional:
   `TEST_PRICE_RUPEES="1"` so every order charges ₹1 (checkout, receipt and Admin → Payments say *Test price*).
   Restart `npm run dev`.
   First run `npm run paytm:check` (or `npm run paytm:check -- --all` to try every known Paytm staging host). It
   sends one ₹1 Initiate Transaction exactly as the app does and prints Paytm's full answer, ready to send to Paytm
   support (add `-- --show-mid` to print the MID in full; the key and signature are never printed). Use the host it
   reports as working in `PAYTM_HOST` if it is not the default.
2. Log in as a member, choose **Gold** and click **Pay**. The app calls Paytm's *Initiate Transaction* API and
   your browser opens Paytm's staging payment page. If you see "We could not reach the payment gateway" instead,
   the server log has Paytm's whole answer (`[payments] paytm could not start order … refused <code> … → HTTP … | body: …`).
3. Pay with Paytm's staging test instruments:
   - **Wallet:** mobile `7777777777`, password `Paytm12345`, OTP `489871`.
   - **Card:** any Visa or Mastercard number, any future expiry, CVV `123`, OTP `489871`. You then pick
     success or failure on Paytm's test bank page.
   - **UPI:** collect request to `7777777777@paytm`, then approve or decline it in Paytm's UPI test app.
   - **Net banking:** pick any bank, then success or failure on Paytm's test bank page.
4. **Success:** you come back to **Payment successful** with the *Paytm transaction ID*, *Paid by* and no GST.
   The "membership is active" email (printed in the terminal) shows the same Paytm transaction ID.
5. **Failure:** you see **Payment did not go through** with the bank's reason and **Try again**.
   **Closing Paytm's page** (Back / cancel): **Payment not completed** and **Try again**. No membership either way.
6. **Pending** (Paytm still confirming): **Your bank is still confirming** with **Check again**. Pressing it asks
   Paytm's Transaction Status API again and activates the membership once Paytm says it succeeded.
7. Admin → **Payments**: filter *Gateway = Paytm*. Each order shows *Paytm*, the status with Paytm's code
   (e.g. `01 Txn Success`, `141 User has not completed transaction`), the *Paytm txn* ID, *Test, no money* and
   *Test price* when it applies. The CSV export has the same columns.
8. Automated: `npm run test:e2e:paytm` (commands at the top of `tests/e2e/paytm.e2e.mts`). It runs the app against
   a stand-in Paytm gateway that checks every signature with Paytm's official checksum library, and proves:
   a callback or webhook only counts with a valid CHECKSUMHASH; a success only activates once the Transaction
   Status API agrees (even from a correctly signed webhook); a wrong amount, even 1 paisa, never activates;
   one order never activates twice; an unreachable status API makes the webhook answer 503 so Paytm retries;
   the failed / cancelled / pending pages; receipt, email and admin show the Paytm transaction ID; other members
   and non-admins see nothing; and, in a real Chrome, Pay → Paytm's page → receipt (and Fail → Try again).
   `npm test` includes checksum unit tests against an independent implementation of Paytm's algorithm.
9. Set `PAYMENT_PROVIDER="mock"` again (and empty `TEST_PRICE_RUPEES`) when you are done.

## 4. Paid member: full profile and contact views

Logged in as test02, now Gold with 50 contact views.

1. **Account** → the Membership card shows **Gold**, **Valid until** (3 months from today) and **Contact views left 50 of 50**.
2. Open **NW900001**. All sections are filled in, including the full name. Contact shows **View contact**, but the phone and email are **not** in the page source yet.
3. Click **View contact**. The phone and email appear, and the count drops to **49 of 50**.
4. Refresh and click again on the same profile: it's still 49. Seeing someone you already unlocked is free.
5. **Limit:** when views left reaches 0, **View contact** on a *new* profile says "You have used all 50 contact views in your plan". Already-unlocked profiles still open.
   - To test quickly, the admin can run this on the database:
     `UPDATE Subscription SET contactViewsUsed = contactViewLimit WHERE userId = '<test02 user id>';`

## 5. Interests

1. **test02 (paid)** opens NW900001 → **Send interest** with an optional message. The box changes to "Interest sent. Waiting for a reply." Sending again isn't possible.
2. **test01 (free)** gets an email *"…is interested in your profile"*. Under **Interests → Received**, she sees Arjun with **Accept** / **Decline**.
3. test01 clicks **Accept**. test02 gets an email *"…accepted your interest"*. Both see **Accepted** in their Interests lists.
4. test01 cannot send interests herself. On any profile she sees **Upgrade to send interest**.
5. Repeat with **test03** and click **Decline**. test02 sees **Declined** under *Sent*.
6. A paid member whose own profile is not published (or is hidden) cannot send interests. They're asked to publish their profile first.

**Unlimited contacts for accepted interests.** Gold Plus, Diamond Plus and both Platinum plans include this.

1. **test04** buys **Gold Plus** and sends an interest to **test03**. test03 accepts.
2. test04 opens NW900003. The contact box says "You and Divya are connected, so viewing these details is free on your plan". **View contact** does not change the count (75 of 75).
3. test04 opens NW900001, which has no accepted interest. **View contact** uses one view (74 of 75).

## 6. Renewal and upgrade

test02 buys Gold again while the first plan is still running.
- The new plan **starts when the current one ends** (renewing: the same plan, or one that costs the same or less).
- The dashboard's membership card says "Gold starts … and runs until …" under the current plan.
- Admin → **Active memberships** lists both, ending soonest first.

test02 then buys **Diamond Plus** (costs more: an upgrade).
- The checkout page explains it first: "starts today… your current plan ends today".
- After paying, Diamond Plus starts **now**. The old Gold ends today (status CANCELLED), its unused days and contact views are not carried over, and the queued Gold renewal moves to after Diamond Plus, keeping its length.
- The rules are explained on **/plans → Renewing and upgrading**.

## 7. Admin

Set `TOTP_ENCRYPTION_KEY` in `.env` first (see `.env.example`); without it admins cannot log in.

**Roles.** The login from `ADMIN_EMAIL` is a **super admin** and can do everything. A normal **admin** has no Plans, no
Team and no downloads (403 from the API). The last super admin cannot be disabled, removed or demoted.

**Authenticator (all admins).**

1. Log in with the password. The first time you see a QR code and a key: scan it with Google Authenticator, enter the
   code, save the 10 backup codes (shown once). Until then every admin page and API is closed.
2. Log out and in again: password, then the 6-digit code. The same code does not work twice; 5 wrong codes stop you for a while.
3. "Lost your phone? Use a backup code": each works once.
4. A login from a new browser sends an email and a bell entry.
5. Leave the panel for 30 minutes: you are logged out (the bell's own checks do not count as activity).
6. A fresh code is asked for before: deleting a member, every download, saving a plan, adding / changing / removing an admin,
   new backup codes, resetting an authenticator.
7. Lost phone without backup codes: another super admin uses **Team → Reset authenticator**, or on the server:
   `npm run admin:reset-2fa -- admin@example.com`.

**Dashboard:** total members, sign-ups (7 days), active members (logged in within 30 days), paid members, revenue (real
payments only), open reports, a 30-day sign-ups chart and the funnel registered → verified → live → paid (real payments only).

**Members:** tabs All, New today, Email not verified, Profile incomplete, Live, Paid, Expired, Hidden, Disabled, Inactive 30+
days, Deleted, each with a count. Search by name, email, phone or profile ID; filter by gender, city, plan, real / demo and joining date.
A member's page has every profile detail, contact, all photos (private and removed too), plan and payments, interests, reports
for and against (a reported message is shown; other messages never are), login history and private notes. **Opening it is logged.**

- **Disable account** asks for a reason: the member is logged out everywhere, leaves search and gets the reason by email.
  **Activate account** brings back login and profile (a profile the team had hidden stays hidden) and sends an email.
- **Reset login limits**, **Resend verification email** (only while unverified), **Delete account** (soft delete, needs a code;
  the email and phone number are freed, payment records are kept).

**Photos:** tabs All, New (7 days), Reported members, Removed. Tap a photo for full size; **Remove** asks for a reason. Files come only
from `/api/v1/admin/photos/...`, which needs a finished admin login.

**Bell:** checked every 8 seconds. Unread reports stay on top and open that report. Also: profile auto-hidden, new member,
new payment, failed payment, new-device login. Mark one or all as read.

**Team (super admin):** add an admin, change the role, disable / enable, reset authenticator, remove; never your own access.

**Plans (super admin):** **Add a plan**, or open a plan to edit name, price (whole rupees, the real price — there is no "was"
price), duration, contact views, badge, extra features (one per line), what is included, order and Active.
Changes show on /plans at once; members who already bought a plan keep what they paid for.

**Automated** (a dev server with emails in its log; the suites make their own throwaway admins and never touch yours):

```bash
SMTP_HOST= PAYMENT_PROVIDER=mock npx next dev -p 3100 > e2e-server.log 2>&1
BASE_URL=http://localhost:3100 EMAIL_LOG_FILE=e2e-server.log npm run test:e2e:2fa
BASE_URL=http://localhost:3100 EMAIL_LOG_FILE=e2e-server.log npm run test:e2e:superadmin   # run this one alone
```

**Payments & memberships:** filter by date (IST), status, gateway and real/test, then **Export CSV** (super admin only; opens in
Excel). Memberships: Running / Ended, also exportable.

**Action log:** every admin action with the admin and the time, including opening a member's page and every download.
There is no way to change or delete entries in the panel.

1. **Payments:** date, member, plan, amount, status (PAID / FAILED / PENDING), *Test payment* badge, order ID and payment ID.
2. **Active memberships:** member, plan, valid from–to, and contacts used out of the limit.
3. **Paid members** counts test memberships too, but **Revenue** leaves out test payments (mock or PayU test mode).
4. A PayU row shows *PayU*, the payment status and PayU's own status (*captured*, *userCancelled*…), the method,
   and **PayU ID** (PayU's transaction ID, the "mihpayid"). Our order ID is also PayU's *txnid*.
5. The admin opening /search, /matches or a profile is sent back to /admin.

## 7b. Matches (accepted interests)

You need two members, one with a paid plan (it can send interests), and an admin.

1. The paid member sends an interest, the other **accepts** it. The admin's bell shows *New match: Name (NW…) and
   Name (NW…)*; tapping it opens the match. No email per match: one summary a day after 9 am (IST), only on days
   with new matches. To send it now: `POST /api/v1/admin/jobs/match-summary` as an admin.
2. **/admin/matches:** both members side by side, who sent the interest, both dates and the status. Search by name or
   profile ID; filter by status (also *Ended*), city, religion and date. **Download (CSV)** is for super admins, with a
   fresh authenticator code.
3. **Open a match:** contact details, photos, full details, timeline (chat started yes/no, last active) and private notes.
   Chat messages are never shown. Each opening is in the **Action log** as *Viewed match details*.
4. **Change the status** with a comment. *Status history* shows who, when, from and to.
5. **"We're getting married!"** Both members see it on **Account → Interests** and on each other's profile. One presses it:
   the other is asked to confirm (and the first can take it back). When both have confirmed, the status is **Engaged**, super
   admins get a bell entry, and each member can hide their **own** profile from search.
6. **Success story** (after that): write a text, add a photo, and see that the consent box is **not ticked**. Save without it:
   the story is not published. Both members tick their own box, then the admin gets *A success story is ready to review* and
   approves it on the match page. It appears on the home page with first names and cities.
7. **Edit** the story: it leaves the home page and needs both members and an admin again. **Withdraw story** (either
   member): the story and photo are deleted and gone from the home page at once.
8. **Block** the other member: the match shows *Ended: one member blocked the other*, and the story is deleted. Unblocking
   resumes the match (not the story). Deleting an account ends it for good.

Automated: `BASE_URL=http://localhost:3100 EMAIL_LOG_FILE=e2e-server.log npm run test:e2e:matches` (start the server as in
"Automated tests for messages" below).

## 8. Access rules

1. Logged out, open `/search`, `/profile/NW900001` or `/checkout?plan=GOLD`. You're sent to **Log in**, and after logging in you're taken back to the same page.
2. A **blocked** member cannot log in, and their profile disappears from search.
3. A member can never open another member's receipt (`/checkout/<order id>`). They get *not found*.

## 9. Photos

Use a phone for the camera steps and a computer for drag-and-drop.

**Upload (test01, My profile → Photos)**

1. Click **Add photos** and choose a JPG.
   - It shows upload progress, then appears straight away (no approval). test02 sees it on Ananya's card at once.
   - The first photo is the **Main photo**.
2. Drag 2 or 3 photos from your computer onto the Photos box. Each uploads in turn.
3. On a phone, **Take a photo** opens the camera. An iPhone photo (HEIC) works too.
4. These are refused with a clear message:
   - a file over 5 MB
   - a GIF or PDF
   - a text file renamed to `.jpg` (the server checks the real contents, not the name)
   - a tiny image under 300 × 300 pixels
5. After 6 photos, the **Add** box disappears. A 7th upload is refused.

**Arrange**

1. Use **Move earlier** and **Move later**, or drag a photo onto another, to change the order. The order stays after a refresh.
2. Tap the star on another photo to make it the **Main photo**.
3. Delete the main photo. The next one becomes the main photo.

**Spot-check and remove (admin, /admin/photos)**

1. New photos appear here, newest first. They are already live.
   - test02 (a man) sees them on Ananya's search card and profile page.
   - test03 (a woman) never sees them.
2. **Remove photo** on one, pick or type a reason, then **Remove and email member**.
   - test01 sees **Removed by our team** with the reason under the photo, and can delete it.
   - test01 gets an email titled "One of your photos was removed".
   - Other members no longer see the photo. If it was the main photo, the next live photo becomes the main photo.
3. **Hide** / **Block** on a photo card act on that member's whole profile (see section 10).

**Privacy**

1. test01 → Photos → **Paid members only**. The profile stays live.
2. test02 as a **free** member:
   - Search and the profile show a blurred lock panel, "Photos for paid members", with **Upgrade to see photos**.
   - View page source: no photo address appears at all.
3. test02 buys a plan. The photos appear.
4. Switch back to **All members**.

**Photos can't be opened by guessing links**

1. Copy a photo's address (`/api/v1/photos/<id>/lg`) and open it in a private window. The answer is *log in* (401).
2. Open it as a same-gender member, or after the team removed it. The answer is *not found*.
3. Only `lg` (1200 px) and `th` (400 px) exist. The original upload is never stored, so it can't be served.
4. Download a served photo and check its properties. It's a WebP with no camera details and no GPS location.

**Where photos appear**

- the member's own dashboard and My profile
- search and matches cards, and the profile page gallery
- the admin New photos list, the reports queue and the Newest members table

## 10. No pre-approval: publishing, reports and moderation

Automated: with `npm run dev` running, `npm run test:e2e:moderation` checks all of this against the demo members.

**Publish (a new member)**

1. Finish profile setup and tick both boxes → **Publish my profile**. The profile is **Live** at once and appears in
   search for members of the other gender. An email *"Your profile … is live"* arrives.
2. In **Edit profile**, put a phone number, an email (also "name at gmail dot com") or a website into About me,
   occupation or partner notes, then save. The field shows *"Please remove phone numbers…"* and nothing is saved.
   "B.Com", "ASP.NET", years like 2015-2019 and heights are fine.
3. Clear About me on a live profile and save: refused, a live profile must stay complete.
4. Women under 18 and men under 21 cannot register, and cannot publish.

**Report (as members)**

1. test02 opens NW900005 → **Report this profile** → choose a reason → **Send report**. "Thank you…" appears.
   Reporting again is refused. *Something else* needs details.
2. test04 and test08 report NW900005 too. After the third member, NW900005 is **hidden automatically**: it
   disappears from search, and opening it gives *not found*. The support inbox gets an email for each report.

**Moderate (admin, /admin)**

1. **Reported profiles**: NW900005 is first, marked hidden, with the 3 reports. **Restore** puts it back live and
   dismisses the reports; **Keep live** does the same for a reported profile that is still live.
2. **New profiles (last 7 days)**: one-click **Hide** (out of search; the member is emailed) and **Block** (asks once;
   the account is blocked and signed out; they cannot log in). **Restore** / **Unblock** undo them.
3. A hidden member sees *"Your profile is hidden from other members"* on their account and cannot republish it.

## 11. Public preview for visitors

Automated: `npm run build`, then `npx next start -p 3100` (with `ALLOW_MOCK_PAYMENTS=true`), then
`BASE_URL=http://localhost:3100 npm run test:e2e:showcase`.

In development the demo members appear in the preview (two in three of them opted in). **In production, demo /
test accounts (`isDemo`, every `@example.test` account) never appear**, so the preview starts empty and fills as
real members opt in.

1. Logged out, the home page shows **Recently joined** (brides and grooms mixed, newest first) and the menu has
   **Browse profiles**. The hero search opens **/browse** with your choices.
2. /browse: *I am* Male → brides only (and the other way round), *Religion*, *City*, 12 per page. Cards show only
   first name, age, city, religion, occupation and profile ID.
3. Photos are **blurred** unless the member ticked *Show my photo clearly to visitors* (and their photos are for
   all members). Clicking a card → a preview with **Register free to see full profile**. The register form opens
   with the opposite gender and, after verifying, the member's first search keeps religion and city.
4. Preview pages are `noindex`; /browse is in the sitemap. Logged in, /browse goes to /search and a preview to the
   full profile.
5. Profile setup: *Public preview (optional)* is **unticked**. My profile → *Public preview* turns it on or off at any
   time; it leaves the home page and /browse at once.
6. Hidden, blocked or deleted members and admins never appear.

## 12. Mobile number and SMS verification

1. Registration needs a 10-digit Indian mobile number (+91 is shown). One account per number: a number already in
   use gives *"This mobile number is already registered"*.
2. With `SMS_ENABLED="false"` (now): the number is saved but not verified, nobody is asked for a code, and members
   use the site as before. Phone numbers never appear in the preview, page source or free-member responses.
3. With SMS on (after DLT approval; locally: `SMS_ENABLED=true SMS_PROVIDER=mock`): after verifying the email,
   members are asked for the 6-digit code sent to their mobile (in development it prints in the server console).
   They can change the number there. Resend after 60 seconds, 5 tries per code. Paid members cannot send interests
   until the number is verified.

Automated (SMS on, mock provider):

```bash
npm run build
SMS_ENABLED=true SMS_PROVIDER=mock ALLOW_MOCK_SMS=true npx next start -p 3100 > sms-server.log
BASE_URL=http://localhost:3100 SMS_LOG_FILE=sms-server.log npm run test:e2e:sms
```

## 13. Messages

Members chat only after an interest is **accepted**, and a **paid** member must write first.
1. test04 (paid, Gold) sends an interest to test03; test03 accepts.
2. test03 (free) opens **Messages**: the chat says a paid member has to start it; the box is disabled.
3. test04 opens test03's profile → **Message Divya** → writes "Namaskara". The bottom-nav **Messages** badge and the bell on test03's side update within ~20 seconds; the chat polls every 4 seconds.
4. test03 replies. Phone numbers, email addresses, links and social IDs are refused for free members with a clear message ("Please remove …"); paid members may share them.
5. test04 sees **Seen** under his last message once test03 has opened the chat.
6. Report a message: hover (desktop) or tap the flag next to a received message → reason. It shows up in **Admin → Reports** with the message text. Three different members reporting the same person hides the profile automatically.
7. Block: **Block** in the chat header or on the profile. Both sides disappear for each other (search, matches, profile, chat). Unblock in **Account settings → Blocked members**.

Emails: at most **one new-message email per conversation per hour**, never containing the message text, and none if the member read the chat in the last 2 minutes.

## 14. Notifications

The bell (top right) shows unread notifications for: interest received, interest accepted, new message, profile viewed (paid members only), membership ending in 7 days, and membership ended. **Mark all as read** clears the count. Each also goes by email unless turned off in **Account settings → Email notifications**.

## 15. Who viewed my profile

**Dashboard → Who viewed me** (or /account/visitors).
- Free members see only the number of views in the last 90 days, over blurred cards, with an upgrade button. The API never sends who it was.
- Paid members see the members (latest first, with "Viewed 2 hours ago" and a visit count), get a bell line, and at most one "viewed your profile" email a day.
- Members on **Platinum Private** (private browsing) are never recorded.

## 16. Plan perks

- **Featured** (Diamond Plus and above): shown first in search and matches, with a gold border and a "Featured" badge, while the plan runs.
- **Open contact** (Diamond Plus and above): any member who can see the profile, free members included (their own profile must be live and not hidden), can view the contact without using a view. Free members are limited to 20 a day.
- **Accepted matches free** (Gold Plus and above): contacts of members whose interest was accepted (either way) do not use a view.
- **Contact views** per plan, with the counter on the dashboard membership card.

## 17. Membership lifecycle

- Plans end automatically at their end date (access stops at once; a job marks them EXPIRED every 15 minutes).
- 7 days before the end: a bell line, an email, and an "Ends in N days" warning on the dashboard, unless a renewal is already queued. When a plan ends: a bell line and an email.
- To test without waiting: move a plan's `endsAt` in the database, then **POST /api/v1/admin/jobs/membership** as admin (or wait up to 15 minutes).

## 18. Account settings

**/account/settings**:
- **Change password**: needs the current one; every other device is signed out; an email confirms it.
- **Change email**: a 6-digit code goes to the new address; after it is confirmed, the old address gets a notice.
- **Hide my profile for now**: out of search, matches, the public preview and photos; interests and messages are kept, but the member cannot send any until they show it again.
- **Download my data**: a JSON file of the account, profile, interests, messages, payments, memberships, contact views, visits, blocks, reports and notifications.
- **Delete account** (password + type DELETE): signed out everywhere, out of search, name and personal details anonymised, photos and the member's sent messages removed, memberships ended, payment records kept. The email can register again.

## Automated tests for messages, notifications, perks and account settings

They use demo members test13–test21 and throwaway `e2e-*@example.test` accounts (removed afterwards), and read emails from the dev server's console output:

```bash
SMTP_HOST= PAYMENT_PROVIDER=mock npx next dev -p 3100 > e2e-server.log 2>&1
BASE_URL=http://localhost:3100 EMAIL_LOG_FILE=e2e-server.log npm run test:e2e:messages
BASE_URL=http://localhost:3100 EMAIL_LOG_FILE=e2e-server.log npm run test:e2e:perks
BASE_URL=http://localhost:3100 EMAIL_LOG_FILE=e2e-server.log npm run test:e2e:account
```

They refuse to run against production.

## Logout (real browser, production build)

Every logout (member header, dashboard tile, admin header, **Settings → Log out of all devices**) ends with a full
page load of the home page. If the API call fails or takes over 8 seconds, the browser falls back to a plain form post that
clears the cookie and redirects home. Log out of all devices instead shows an error and keeps you signed in, so you can retry.

```bash
npm run build
npx next start -p 3100
BASE_URL=http://localhost:3100 npm run test:e2e:logout
```

It drives the installed Google Chrome through `playwright-core` (set `CHROME_PATH` for another Chrome/Chromium).

## Clean up after testing locally

Delete the test data for the demo members in the database. **Never** run this on the live server with real members.

Photos: delete them from **My profile → Photos**, which also removes the files. Or delete the rows below and empty `storage/uploads/`.

```sql
DELETE ph FROM Photo ph JOIN Profile p ON p.id = ph.profileId JOIN User u ON u.id = p.userId WHERE u.email LIKE '%@example.test';
DELETE cv FROM ContactView cv JOIN User u ON u.id = cv.viewerId WHERE u.email LIKE '%@example.test';
DELETE i FROM Interest i JOIN User u ON u.id = i.senderId WHERE u.email LIKE '%@example.test';
DELETE s FROM Subscription s JOIN User u ON u.id = s.userId WHERE u.email LIKE '%@example.test';
DELETE p FROM Payment p JOIN `Order` o ON o.id = p.orderId JOIN User u ON u.id = o.userId WHERE u.email LIKE '%@example.test';
DELETE o FROM `Order` o JOIN User u ON u.id = o.userId WHERE u.email LIKE '%@example.test';
DELETE c FROM Conversation c JOIN User u ON u.id = c.userAId OR u.id = c.userBId WHERE u.email LIKE '%@example.test';
DELETE n FROM Notification n JOIN User u ON u.id = n.userId WHERE u.email LIKE '%@example.test';
DELETE v FROM ProfileVisit v JOIN User u ON u.id = v.viewerId OR u.id = v.viewedId WHERE u.email LIKE '%@example.test';
DELETE b FROM UserBlock b JOIN User u ON u.id = b.blockerId OR u.id = b.blockedId WHERE u.email LIKE '%@example.test';
```

# Testing free vs paid members

Step-by-step checks for search, profile privacy, checkout, contact views, interests and the admin tables.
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
- test12, test18, test24 and test30 are *In review*, so they never appear in search.
- Use two browsers, or one normal and one private window, so you can be a man and a woman at the same time.

## 1. Free member: browse and search

Log in as **test02** (free, male).

1. Open **Search**. Only **approved women** appear, 12 per page. Each card shows a photo placeholder, first name, age, profile ID, city, religion and mother tongue.
2. Try each filter: age from/to, religion (Hindu / Muslim / Christian / Other), marital status, city and education. Every result should match. Clear the filters to get everything back.
3. If there is more than one page, move between pages. The filters should stay applied.
4. Open **Matches**. These are suggestions based on test02's partner preferences. If no one fits, a message suggests widening the preferences.
5. Search for test12 by city or browse all pages: an *In review* profile never appears.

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
6. A paid member whose own profile is still *In review* cannot send interests. They're asked to wait for approval.

**Unlimited contacts for accepted interests.** Gold Plus, Diamond Plus and both Platinum plans include this.

1. **test04** buys **Gold Plus** and sends an interest to **test03**. test03 accepts.
2. test04 opens NW900003. The contact box says "You and Divya are connected, so viewing these details is free on your plan". **View contact** does not change the count (75 of 75).
3. test04 opens NW900001, which has no accepted interest. **View contact** uses one view (74 of 75).

## 6. Renewal

test02 buys Gold again while the first plan is still running.
- The new plan **starts when the current one ends**.
- The account card keeps showing the current plan's count.
- Admin → **Active memberships** lists both, ending soonest first.

## 7. Admin

Log in as the admin and open **/admin**.

1. **Payments:** date, member, plan, amount, status (PAID / FAILED / PENDING), *Test payment* badge, order ID and payment ID.
2. **Active memberships:** member, plan, valid from–to, and contacts used out of the limit.
3. The dashboard totals (paid members, revenue) include the test payments.
4. The admin opening /search, /matches or a profile is sent back to /admin.

## 8. Access rules

1. Logged out, open `/search`, `/profile/NW900001` or `/checkout?plan=GOLD`. You're sent to **Log in**, and after logging in you're taken back to the same page.
2. A **blocked** member cannot log in, and their profile disappears from search.
3. A member can never open another member's receipt (`/checkout/<order id>`). They get *not found*.

## Clean up after testing locally

Delete the test data for the demo members in the database. **Never** run this on the live server with real members.

```sql
DELETE cv FROM ContactView cv JOIN User u ON u.id = cv.viewerId WHERE u.email LIKE '%@example.test';
DELETE i FROM Interest i JOIN User u ON u.id = i.senderId WHERE u.email LIKE '%@example.test';
DELETE s FROM Subscription s JOIN User u ON u.id = s.userId WHERE u.email LIKE '%@example.test';
DELETE p FROM Payment p JOIN `Order` o ON o.id = p.orderId JOIN User u ON u.id = o.userId WHERE u.email LIKE '%@example.test';
DELETE o FROM `Order` o JOIN User u ON u.id = o.userId WHERE u.email LIKE '%@example.test';
```

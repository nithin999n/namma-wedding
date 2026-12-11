# Namma Wedding — Project Spec

Online matrimony platform (like Shaadi.com / BharatMatrimony), focused on **Karnataka** but open to all of India.
Domain: **nammawedding.com**. Web app first; a mobile app (React Native / Expo) will reuse the same API later.
Deadline: **2 weeks** for v1. Prefer working, shippable features over half-done extras.

---

## Tech stack (do not change without asking)

- **Framework:** Next.js (latest stable, App Router) + **TypeScript** (strict)
- **Styling/UI:** Tailwind CSS + shadcn/ui components
- **Animation:** Framer Motion (page transitions, scroll reveals, micro-interactions) + Lenis for smooth scrolling. Respect `prefers-reduced-motion`.
- **Database:** MySQL 8 via **Prisma ORM** (database name: `namma_wedding`)
- **Validation:** Zod for every API input and form
- **Auth:** custom email-OTP + JWT (using `jose`), stored in an httpOnly secure cookie for web; the same endpoints also accept `Authorization: Bearer <token>` so the future mobile app can use them
- **Passwords:** bcrypt (cost 12)
- **Email:** Nodemailer over SMTP (dev: log OTP to console if SMTP not set; prod: AWS SES or another SMTP provider)
- **Images:** `sharp` to resize/compress and convert to WebP; storage behind a `StorageProvider` interface (local disk in dev, S3-compatible / Lightsail object storage in prod)
- **Payments:** behind a `PaymentProvider` interface. Build a `MockPaymentProvider` now. **Cashfree** will be added later when the account is approved — do not hard-code any gateway.

## Secrets / config

- All secrets live in `.env` (never commit it). Keep `.env.example` updated with placeholder values only.
- Required vars: `DATABASE_URL`, `JWT_SECRET`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`, `APP_URL`, `STORAGE_DRIVER`, `PAYMENT_PROVIDER`.
- Never print secrets in logs or put them in code or this file.

## API design

- All backend logic under `/app/api/v1/...` as REST route handlers returning JSON `{ success, data, error }`.
- Business logic in `/src/server/services/*`, not inside route files, so the mobile app and web share it.
- Every endpoint: Zod validation, auth check, role check where needed, consistent error codes.
- Rate-limit OTP send/verify and login (per email + per IP).

## Core features for v1

### 1. Auth
- **Register:** name, email, password, gender, date of birth (must be 18+ for women / 21+ for men, per Indian marriage law), "profile created for" (self/son/daughter/brother/sister/relative/friend).
- Send a **6-digit email OTP** → verify → account active. OTP expires in 10 min, max 5 attempts, resend cooldown 60s. Store OTPs hashed.
- **Login:** email + password. **Forgot password** via email OTP.
- Roles: `USER`, `ADMIN`.

### 2. Profile (multi-step wizard with progress bar + animations)
- Basic: name, gender, DOB, height, marital status, mother tongue (Kannada default), religion, caste/sub-caste (optional), gothra (optional)
- Location: state, district/city (Karnataka districts first in the list), country
- Education & career: highest education, field, occupation, employer, annual income range
- Family: father's/mother's occupation, siblings, family type, family values
- Lifestyle: diet, smoking, drinking
- Horoscope (optional): rashi, nakshatra, manglik status
- About me (free text)
- Partner preferences: age range, height range, religion, caste, education, location, marital status
- **Photos:** up to 6, one primary. Resize/compress; strip EXIF data.
- Profile status: `DRAFT → PENDING_REVIEW → APPROVED / REJECTED`. Only approved profiles appear in search.

### 3. Free vs paid (enforce on the SERVER, never just hide in the UI)
- **Free (any logged-in user):** photos, first name, age, city, mother tongue, a profile ID like `NW123456`.
- **Paid members only:** full name, all detailed fields, horoscope, family details, contact details (phone/email), and the ability to send interests.
- The API must **not send locked fields** to non-paid users at all.
- Membership plans (admin-editable): e.g. Silver / Gold / Platinum with duration + price + contact-view limit.

### 4. Search & matches
- Browse/search with filters (age, height, religion, caste, city, education, income, marital status, mother tongue).
- "Recommended matches" based on partner preferences.
- Pagination + DB indexes on all filter columns.
- Shortlist profiles. Send / accept / decline interest (paid users can send).

### 5. Admin panel (`/admin`, ADMIN role only)
- Dashboard: total users, new signups, pending approvals, paid members, revenue.
- Approve / reject profiles and photos (with a reason).
- Manage users: search, view, block/unblock, delete.
- Reported profiles queue (users can report fake/abusive profiles).
- Manage membership plans.
- View payments / transactions.

### 6. Payments (pluggable)
- `PaymentProvider` interface: `createOrder`, `verifyPayment`, `handleWebhook`.
- `MockPaymentProvider` for now (a test page that simulates success/failure).
- Tables: `Plan`, `Order`, `Payment`, `Subscription`. Activate membership only after payment is verified server-side (webhook or verify call).

### Later (v2, not now)
- Real-time chat, mobile app, Kannada language UI, phone OTP, horoscope matching, profile verification badges.

## Landing page (top priority for visual quality)

Must look premium and **unique, not a template copy of Shaadi.com/BharatMatrimony**. Direction:
- Rooted in **Karnataka culture** with modern design: Mysore silk / temple-gold accents, subtle Kasuti or rangoli-inspired line patterns, warm ivory + deep maroon + gold palette, elegant serif headings with a clean sans-serif body.
- Hero: strong headline, animated background, quick-search box (looking for bride/groom, age, mother tongue, city) → "Find matches".
- Sections: how it works (3 steps, animated), why Namma Wedding (trust, verified profiles, privacy), success stories (placeholder content clearly marked for the client to replace), membership plans, communities/districts, FAQ, footer.
- Smooth scroll, scroll-triggered reveals, tasteful hover effects. Fast: Lighthouse performance 90+, optimized images, no layout shift.
- Fully responsive (most users will be on mobile).
- Do not use real people's photos without permission; use illustrations or clearly placeholder images.

## Privacy & safety
- Users can choose photo visibility (all members / paid members only).
- Never expose email/phone in public pages, page source, or API responses to unauthorised users.
- Pages required: Privacy Policy, Terms, Refund/Cancellation Policy, Contact Us (also needed for payment gateway approval).

## Code conventions
- Folder layout: `app/` (routes), `src/components/`, `src/server/services/`, `src/server/providers/` (storage, payment, email), `src/lib/`, `prisma/`.
- Small, typed, reusable components. No `any`.
- Run `npm run lint` and `npx tsc --noEmit` before saying a task is done.
- After schema changes: create a Prisma migration with a clear name.
- Seed script: one admin user (credentials from `.env`), sample plans, and ~30 fake profiles for testing.

## Deployment (later in week 2)
- AWS Lightsail Ubuntu instance (2 GB RAM or more), Node LTS, PM2, Nginx reverse proxy, Let's Encrypt SSL.
- MySQL on the server with a **dedicated non-root user and a strong password**.
- Domain nammawedding.com on GoDaddy → point A record to the Lightsail static IP.

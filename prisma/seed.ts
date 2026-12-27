/**
 * Seed: one super admin (from ADMIN_EMAIL / ADMIN_PASSWORD) and membership plans —
 * safe in any environment. Plus 30 clearly fake test profiles (@example.test),
 * which are NEVER created when NODE_ENV=production (even with --demo).
 *
 *   npm run db:seed              → admin + plans (+ demo profiles outside production)
 *   npm run db:seed -- -- --no-demo → admin + plans only (Prisma 7 needs the extra --)
 * Safe to re-run: everything is upserted.
 */
import "dotenv/config";
import { db } from "../src/server/db";
import { hashPassword } from "../src/server/auth/password";
import type { Gender, IncomeRange, MaritalStatus, Diet } from "../src/generated/prisma/enums";

async function seedAdmin() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password || password.length < 10) {
    throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD (10+ chars) in .env before seeding.");
  }
  const passwordHash = await hashPassword(password);
  await db.user.upsert({
    where: { email },
    update: { role: "SUPER_ADMIN", status: "ACTIVE" },
    create: {
      email,
      passwordHash,
      role: "SUPER_ADMIN",
      status: "ACTIVE",
      emailVerifiedAt: new Date(),
      // No profile: admins run the site and never appear in search or matches.
    },
  });
  // Older seeds gave the admin a matrimony profile; remove it if present.
  const removed = await db.profile.deleteMany({ where: { user: { email } } });
  console.log(`✔ admin: ${email}${removed.count ? " (removed old matrimony profile)" : ""}`);
}

/** Membership plans. Prices are FINAL (client-confirmed, 11 Dec 2026) and are the full amount paid — no GST is added. */
const PLANS = [
  {
    code: "GOLD", name: "Gold", pricePaise: 1_815_00, durationDays: 90, contactViewLimit: 50,
    description: "Full access for 3 months.",
    badge: null, unlimitedForAccepted: false, highlightProfile: false, letMatchesContact: false, privateBrowsing: false,
  },
  {
    code: "GOLD_PLUS", name: "Gold Plus", pricePaise: 1_946_00, durationDays: 90, contactViewLimit: 75,
    description: "More contacts, with no limit once a match accepts.",
    badge: null, unlimitedForAccepted: true, highlightProfile: false, letMatchesContact: false, privateBrowsing: false,
  },
  {
    code: "DIAMOND", name: "Diamond", pricePaise: 2_281_00, durationDays: 180, contactViewLimit: 100,
    description: "Six months to find the right match.",
    badge: null, unlimitedForAccepted: false, highlightProfile: false, letMatchesContact: false, privateBrowsing: false,
  },
  {
    code: "DIAMOND_PLUS", name: "Diamond Plus", pricePaise: 2_787_00, durationDays: 180, contactViewLimit: 100,
    description: "Stand out in search and let matches reach you.",
    badge: "Recommended", unlimitedForAccepted: true, highlightProfile: true, letMatchesContact: true, privateBrowsing: false,
  },
  {
    code: "PLATINUM_PLUS", name: "Platinum Plus", pricePaise: 5_321_00, durationDays: 365, contactViewLimit: 200,
    description: "A full year, 200 contacts and a highlighted profile.",
    badge: null, unlimitedForAccepted: true, highlightProfile: true, letMatchesContact: true, privateBrowsing: false,
  },
  {
    code: "PLATINUM_PRIVATE", name: "Platinum Private", pricePaise: 6_746_00, durationDays: 365, contactViewLimit: 200,
    description: "Everything in Platinum Plus, plus private browsing.",
    badge: "Most features", unlimitedForAccepted: true, highlightProfile: true, letMatchesContact: true, privateBrowsing: true,
  },
] as const;

async function seedPlans() {
  // Re-running the seed resets these plans (matched by code) to the values above.
  for (const [i, p] of PLANS.entries()) {
    const data = { ...p, features: [], isActive: true, sortOrder: i + 1 };
    await db.plan.upsert({ where: { code: p.code }, update: data, create: data });
  }
  console.log(`✔ plans: ${PLANS.map((p) => p.code).join(", ")}`);

  // Retire plans that are no longer offered (e.g. the provisional SILVER/GOLD/PLATINUM set).
  // Plans that were ever ordered are kept for the payment history, just hidden.
  const codes = PLANS.map((p) => p.code as string);
  const old = await db.plan.findMany({
    where: { code: { notIn: codes } },
    select: { id: true, code: true, _count: { select: { orders: true, subscriptions: true } } },
  });
  for (const plan of old) {
    if (plan._count.orders + plan._count.subscriptions === 0) {
      await db.plan.delete({ where: { id: plan.id } });
      console.log(`  removed old plan ${plan.code}`);
    } else {
      await db.plan.update({ where: { id: plan.id }, data: { isActive: false } });
      console.log(`  deactivated old plan ${plan.code} (has orders)`);
    }
  }
}

const MALE_NAMES = ["Arjun", "Rahul", "Karthik", "Vinay", "Suresh", "Pradeep", "Manjunath", "Naveen", "Sachin", "Abhishek", "Kiran", "Rohit", "Shreyas", "Darshan", "Harsha"];
const FEMALE_NAMES = ["Ananya", "Divya", "Kavya", "Sneha", "Pooja", "Rashmi", "Shwetha", "Bhavana", "Meghana", "Deepa", "Chaitra", "Spoorthi", "Nayana", "Akshatha", "Sahana"];
const LAST_NAMES = ["Rao", "Hegde", "Gowda", "Shetty", "Bhat", "Kulkarni", "Patil", "Naik", "Joshi", "Murthy"];
const CITIES: Array<[string, string]> = [
  ["Karnataka", "Bengaluru"], ["Karnataka", "Mysuru"], ["Karnataka", "Hubballi-Dharwad"], ["Karnataka", "Mangaluru"],
  ["Karnataka", "Belagavi"], ["Karnataka", "Shivamogga"], ["Karnataka", "Udupi"], ["Karnataka", "Davanagere"],
  ["Maharashtra", "Pune"], ["Telangana", "Hyderabad"],
];
const EDUCATION = ["B.E / B.Tech", "M.Tech", "MBA", "B.Com", "MBBS", "M.Sc", "B.Sc", "CA"];
const OCCUPATIONS = ["Software Engineer", "Doctor", "Teacher", "Business", "Chartered Accountant", "Bank Officer", "Civil Engineer", "Designer"];
const RELIGION_CASTE: Array<[string, string | null]> = [
  ["Hindu", "Lingayat"], ["Hindu", "Vokkaliga"], ["Hindu", "Brahmin"], ["Hindu", "Kuruba"], ["Hindu", "Bunt"],
  ["Other", null], ["Christian", null], ["Muslim", null],
];
const TONGUES = ["Kannada", "Kannada", "Kannada", "Tulu", "Konkani", "Telugu"];
const INCOMES: IncomeRange[] = ["L3_TO_5L", "L5_TO_10L", "L10_TO_15L", "L15_TO_25L", "L25_TO_50L"];
const DIETS: Diet[] = ["VEGETARIAN", "NON_VEGETARIAN", "EGGETARIAN"];

const pick = <T,>(arr: T[], i: number): T => arr[i % arr.length]!;

async function seedProfiles(count = 30) {
  const passwordHash = await hashPassword("TestUser123");
  for (let i = 0; i < count; i++) {
    const gender: Gender = i % 2 === 0 ? "FEMALE" : "MALE";
    const firstName = gender === "FEMALE" ? pick(FEMALE_NAMES, i >> 1) : pick(MALE_NAMES, i >> 1);
    const age = gender === "FEMALE" ? 22 + (i % 10) : 24 + (i % 12);
    const [state, city] = pick(CITIES, i * 3);
    const [religion, caste] = pick(RELIGION_CASTE, i);
    const maritalStatus: MaritalStatus = i % 11 === 0 ? "DIVORCED" : "NEVER_MARRIED";
    const email = `test${String(i + 1).padStart(2, "0")}@example.test`;

    await db.user.upsert({
      where: { email },
      update: {},
      create: {
        email,
        passwordHash,
        status: "ACTIVE",
        emailVerifiedAt: new Date(),
        phone: `+91 90000 ${String(10000 + i).slice(-5)}`,
        // Never shown to visitors in production (public preview), whatever the preview settings below say.
        isDemo: true,
        profile: {
          create: {
            profileCode: `NW9${String(i + 1).padStart(5, "0")}`, // NW900001… reserved for test data
            firstName,
            lastName: pick(LAST_NAMES, i),
            gender,
            dateOfBirth: new Date(Date.UTC(2026 - age, i % 12, 1 + (i % 27))),
            heightCm: gender === "FEMALE" ? 152 + (i % 16) : 165 + (i % 18),
            maritalStatus,
            motherTongue: pick(TONGUES, i),
            religion,
            caste,
            state,
            city,
            highestEducation: pick(EDUCATION, i),
            occupation: pick(OCCUPATIONS, i),
            annualIncome: pick(INCOMES, i),
            // Complete like a real published profile (a live profile must stay complete to be saved).
            fatherOccupation: pick(["Business", "Retired teacher", "Farmer", "Government employee"], i),
            motherOccupation: pick(["Homemaker", "Teacher", "Business"], i),
            familyType: i % 3 === 0 ? "JOINT" : "NUCLEAR",
            familyValues: "MODERATE",
            diet: pick(DIETS, i),
            smoking: "NO",
            drinking: i % 5 === 0 ? "OCCASIONALLY" : "NO",
            aboutMe: `[TEST PROFILE] ${firstName} from ${city}. This is sample data for development only.`,
            // Every 6th profile (test06, test12…) is hidden by the team, so it never appears in search.
            status: i % 6 === 5 ? "HIDDEN" : "LIVE",
            hiddenReason: i % 6 === 5 ? "Hidden by our team (test data)" : null,
            publishedAt: new Date(),
            consentAt: new Date(),
            // Public preview: two in three opt in; half of those show their photo clearly.
            showInPreview: i % 3 !== 2,
            showPhotoToVisitors: i % 3 !== 2 && i % 2 === 0,
            previewConsentAt: i % 3 !== 2 ? new Date() : null,
            wizardStep: 8,
            partnerPreference: {
              create: {
                ageMin: gender === "FEMALE" ? age : Math.max(18, age - 6),
                ageMax: gender === "FEMALE" ? age + 6 : age,
                religions: [religion],
              },
            },
          },
        },
      },
    });
  }
  console.log(`✔ test profiles: ${count} (password "TestUser123", emails test01..test${count}@example.test)`);
}

async function main() {
  await seedAdmin();
  await seedPlans();

  const isProduction = process.env.NODE_ENV === "production";
  if (isProduction) {
    if (process.argv.includes("--demo")) {
      console.warn("✖ --demo ignored: demo profiles are never seeded when NODE_ENV=production.");
    }
    console.log("• demo profiles skipped (production)");
  } else if (process.argv.includes("--no-demo")) {
    console.log("• demo profiles skipped (--no-demo)");
  } else {
    await seedProfiles();
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());

/**
 * Public business details shown in the footer, Contact page and legal pages.
 * Payment gateways (Cashfree) check that the business name, owner, address and
 * phone on the website match the KYC documents exactly.
 * Search the codebase for "TODO(client)" to find everything still pending.
 */
// Address exactly as on the Udyam certificate (confirmed by client). Keep ADDRESS_LINES and
// postalAddress.streetAddress below in step with it.
const ADDRESS_LINES = [
  "Shop No. 21, Upper Ground Floor, Anupama Arcade",
  "Koppikar Road, Hubballi, Dharwad District",
  "Karnataka 580020, India",
] as const;

/** What Google Maps searches for: building, road and PIN only, since shop and floor numbers confuse its search. */
const MAPS_QUERY = "Anupama Arcade, Koppikar Road, Hubballi, Karnataka 580020";

export const business = {
  /** Brand name used in all site text (one word, as in the logo and the Udyam certificate). */
  tradeName: "Nammawedding",
  /** Enterprise name exactly as on the Udyam registration certificate. */
  registeredName: "Nammawedding.com",
  businessType: "Sole Proprietorship",
  /** MSME Udyam registration number. */
  udyamNumber: "UDYAM-KR-13-0076910",
  /** Owner's full legal name exactly as on PAN / bank KYC (confirmed by client). Shown as "<name>, Proprietor". */
  ownerName: "Dhanesh Kathare",
  addressLines: ADDRESS_LINES,
  /** Opens the office address in Google Maps (app on phones, website on desktop). */
  mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(MAPS_QUERY)}`,
  /** Structured address for search engines (schema.org PostalAddress). */
  postalAddress: {
    streetAddress: "Shop No. 21, Upper Ground Floor, Anupama Arcade, Koppikar Road",
    addressLocality: "Hubballi",
    addressRegion: "Karnataka",
    postalCode: "580020",
    addressCountry: "IN",
  },
  phone: "+91 96202 33525",
  supportEmail: "nammawedding.help@gmail.com",
  supportHours: "Monday–Saturday, 10:00 AM – 5:00 PM IST",
  grievanceOfficerName: "Dhanesh Kathare",
  grievanceEmail: "dhanesh.kathare484@gmail.com",
  grievancePhone: "+91 74067 46108",
  /** Courts with exclusive jurisdiction (Terms of Use). */
  jurisdiction: "Hubballi-Dharwad, Karnataka",
  /**
   * GSTIN. Empty = not GST-registered (current): plan prices are the final amount, no tax is added at checkout,
   * receipts have no GST fields and the site must not mention GST. Set it to turn on GST invoices later.
   */
  gstNumber: "",
} as const;

/** True once a GSTIN is configured; checkout and receipts switch to GST invoices only then. */
export const gstEnabled: boolean = business.gstNumber.length > 0;

/** "<owner>, Proprietor" — used wherever the site says who owns and operates it. */
export const proprietorLine = `${business.ownerName}, Proprietor`;

/** "Nammawedding.com, owned by <owner> (Proprietor)" — the footer ownership line (wording asked for by PayU review). */
export const ownedByLine = `${business.registeredName}, owned by ${business.ownerName} (Proprietor)`;

/** "+91 96202 33525" → "tel:+919620233525" for tap-to-call links. */
export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}

export const site = {
  name: "Nammawedding",
  domain: "nammawedding.com",
  tagline: "Karnataka's trusted matrimony platform",
  description:
    "Nammawedding is a matrimony platform rooted in Karnataka. Find a life partner among email-verified members from Kannadiga families and communities across India, with privacy built in.",
  /** Effective date shown on the legal pages. Update when the policies change. */
  policiesUpdated: "16 December 2026",
} as const;

/** "MSME (Udyam) Registered: UDYAM-KR-…" — shown in the footer and on About and Contact. */
export const udyamLine = `MSME (Udyam) Registered: ${business.udyamNumber}`;

/** On/off switches for parts of the public site. */
export const siteFlags = {
  /**
   * Success stories on the home page (src/components/landing/stories.tsx). Off until real stories, shared with
   * the couples' written permission, replace the sample content. Turning it on also adds "Stories" to the menu.
   */
  showSuccessStories: false,
} as const;

export const footerLinks = {
  company: [
    { href: "/about", label: "About us" },
    { href: "/plans", label: "Membership plans" },
    { href: "/contact", label: "Contact us" },
  ],
  legal: [
    { href: "/privacy-policy", label: "Privacy policy" },
    { href: "/terms", label: "Terms of use" },
    { href: "/refund-policy", label: "Refund & cancellation" },
    { href: "/shipping-policy", label: "Shipping & delivery" },
  ],
  account: [
    { href: "/register", label: "Register free" },
    { href: "/login", label: "Log in" },
    { href: "/forgot-password", label: "Forgot password" },
  ],
} as const;

/** Absolute site URL (no trailing slash), from APP_URL. */
export function siteUrl(): string {
  return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");
}

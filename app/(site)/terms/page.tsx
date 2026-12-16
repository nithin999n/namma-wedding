import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/legal/legal-page";
import { business, proprietorLine, site } from "@/lib/site";

export const metadata: Metadata = {
  title: "Terms of use",
  description: "The terms and conditions for using the Nammawedding matrimony platform and its paid memberships.",
  alternates: { canonical: "/terms" },
};

// TODO(client): have these terms reviewed by a lawyer before launch.
export default function TermsPage() {
  return (
    <LegalPage title="Terms of use" intro="Please read these terms carefully before registering or buying a membership.">
      <p>
        These terms form an agreement between you and <strong>{business.registeredName}</strong>, a sole proprietorship
        owned and operated by <strong>{proprietorLine}</strong> (<strong>“we”</strong>, <strong>“us”</strong>), which
        runs the {site.name} website at {site.domain}. By registering or using {site.name}, you agree
        to these terms and to our <Link href="/privacy-policy">Privacy Policy</Link>.
      </p>

      <h2>1. Purpose of the service</h2>
      <p>
        {site.name} is a matrimony service. It exists only to help people and their families find a suitable life
        partner for marriage. Any other use of the platform is not permitted.
      </p>

      <h2>2. Eligibility</h2>
      <ul>
        <li>You must be legally eligible to marry under the laws of India: at least 18 years old for women and at least 21 years old for men.</li>
        <li>You must not be currently married, unless you are legally separated and awaiting divorce and say so in your profile.</li>
        <li>If you create a profile for a son, daughter, sibling, relative or friend, you confirm that you have their consent and that the information is accurate.</li>
      </ul>

      <h2>3. Your account</h2>
      <ul>
        <li>You must provide true, current and complete information, and keep it up to date.</li>
        <li>Keep your password confidential. You are responsible for all activity on your account.</li>
        <li>One person may hold only one profile.</li>
      </ul>

      <h2>4. Publishing, monitoring and reports</h2>
      <p>
        Your profile and photos appear to other members as soon as you publish them. They are not checked in
        advance: our team monitors profiles and acts quickly on reports. Phone numbers, email addresses and links
        are not allowed in profile text, and you must be of legal marriage age (18 for women, 21 for men).
      </p>
      <p>
        Members can report a profile that seems fake, abusive, already married or inappropriate. We may remove
        any photo, and hide or block any profile or account, that breaks these terms, appears fake or misleading,
        or is inappropriate. A profile reported by several members may be hidden automatically until our team
        checks it. Monitoring reduces risk but does not guarantee that the information members provide is true.
      </p>

      <h2>5. Conduct</h2>
      <p>You agree not to:</p>
      <ul>
        <li>post false information, another person’s photos, or offensive, obscene or defamatory content;</li>
        <li>harass, threaten or deceive other members, or ask them for money;</li>
        <li>use the platform for any purpose other than finding a partner for marriage;</li>
        <li>advertise, solicit, or copy or collect members’ information (including by automated means);</li>
        <li>share contact details you obtain on {site.name} with anyone outside the families concerned.</li>
      </ul>
      <p>
        Please do your own checks, such as meeting in the presence of family and verifying the background of a
        prospective partner, before making any commitment.
      </p>

      <h2>6. Paid memberships</h2>
      <ul>
        <li>Paid plans are listed on our <Link href="/plans">Membership plans</Link> page with their price in Indian rupees, duration and contact-view limit. The price shown is the final amount you pay.</li>
        <li>Any member with a verified email address whose account is not suspended can buy a membership, whether or not their profile is published.</li>
        <li>Your profile appears in search and recommended matches once you publish it. A membership does not change how we monitor profiles or act on reports, and a profile hidden or blocked for breaking these terms stays hidden even if you have a membership.</li>
        <li>A membership starts when the payment is confirmed and ends after the period shown. It does not renew automatically.</li>
        <li>Memberships are online services: nothing physical is shipped. A membership is delivered to your registered account on {site.domain}, usually instantly and at the latest within 24 hours, as set out in our <Link href="/shipping-policy">Shipping &amp; Delivery Policy</Link>.</li>
        <li>Memberships are personal to the account that bought them and cannot be transferred.</li>
        <li>Payments are processed by our payment gateway partner. We may change plan prices in future; this does not affect memberships already purchased.</li>
      </ul>

      <h2>7. Refunds</h2>
      <p>
        Refunds are governed by our <Link href="/refund-policy">Refund &amp; Cancellation Policy</Link>. In short:
      </p>
      <ul>
        <li>Memberships are non-refundable once activated, because their benefits start immediately.</li>
        <li>You get a full refund, to your original payment method within 5–7 working days, if money was deducted but your membership was not activated, or if you paid twice for the same order.</li>
        <li>You get a full refund if a technical problem on our side stops us from activating your membership within 48 hours.</li>
        <li>Unused time on a membership is not refunded, including when you delete your profile.</li>
        <li>Refund requests must be emailed to {business.supportEmail} within 7 days of payment, with your registered email and order ID. We reply within 2 working days.</li>
      </ul>

      <h2>8. Deleting your profile, suspension and termination</h2>
      <p>
        You can delete your profile at any time by emailing our support team from your registered address. We may
        suspend or terminate an account that breaks these terms, with or without notice. A membership on an account
        suspended or terminated for breaking these terms is not refunded.
      </p>

      <h2>9. Limitation of liability</h2>
      <p>
        {site.name} is a platform that introduces members to each other. We are not a party to any conversation,
        meeting or marriage between members, and we do not guarantee that you will find a match. To the extent
        permitted by law, our total liability to you is limited to the amount you paid us in the 12 months before the
        claim.
      </p>

      <h2>10. Governing law</h2>
      <p>
        These terms are governed by the laws of India. Courts at {business.jurisdiction} have exclusive jurisdiction
        over any dispute.
      </p>

      <h2>11. Changes and contact</h2>
      <p>
        We may update these terms. The latest version is always on this page. For questions, write to{" "}
        <a href={`mailto:${business.supportEmail}`}>{business.supportEmail}</a> or visit our{" "}
        <Link href="/contact">Contact page</Link>.
      </p>
    </LegalPage>
  );
}

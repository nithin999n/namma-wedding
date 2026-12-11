import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/legal/legal-page";
import { PhoneLink } from "@/components/site/contact-links";
import { business, proprietorLine, site } from "@/lib/site";

export const metadata: Metadata = {
  title: "Refund & cancellation policy",
  description:
    "Refund and cancellation rules for Nammawedding membership plans: when a full refund is given, how to request one and how long it takes.",
  alternates: { canonical: "/refund-policy" },
};

/** Client-confirmed rules (11 Dec 2026). Keep section 7 ("Refunds") of the Terms of Use in step with this page. */
export default function RefundPolicyPage() {
  return (
    <LegalPage title="Refund & cancellation policy" intro="Clear, simple rules for membership payments on Nammawedding.">
      <p>
        This policy applies to every paid membership bought on {site.name}, run by{" "}
        <strong>{business.registeredName}</strong>, a sole proprietorship owned and operated by{" "}
        <strong>{proprietorLine}</strong>. Registering and creating a profile is free; you only pay if you choose a
        paid plan on our <Link href="/plans">Membership plans</Link> page.
      </p>

      <h2>1. Memberships are non-refundable once activated</h2>
      <p>
        A membership&apos;s benefits, such as viewing contact details and sending interests, start the moment it is
        activated. For this reason, a membership cannot be refunded once it has been activated, except in the cases
        listed in sections 2 and 3.
      </p>

      <h2>2. Payment taken but membership not activated, or paid twice</h2>
      <p>You will get a full refund if:</p>
      <ul>
        <li>money was deducted from your account but your membership was not activated, or</li>
        <li>you were charged more than once for the same order (duplicate payment).</li>
      </ul>
      <p>
        The refund is made to your <strong>original payment method</strong> (card, UPI, net banking or wallet) within{" "}
        <strong>5–7 working days</strong>. Your bank may take a little longer to show the credit. We do not refund in
        cash or to a different account.
      </p>

      <h2>3. Technical problems on our side</h2>
      <p>
        If a technical problem on our side means we cannot activate your membership within <strong>48 hours</strong> of
        your payment, you will get a full refund, made in the same way as in section 2.
      </p>

      <h2>4. Deleting your profile, renewals and unused time</h2>
      <ul>
        <li>
          You can delete your profile at any time. Email us from your registered address and we will delete it.
        </li>
        <li>Memberships do not renew automatically. Each plan is a one-time payment for the period shown, so there is nothing to cancel.</li>
        <li>We do not refund any unused part of a membership, for example if you delete your profile or find a match before your plan ends.</li>
      </ul>

      <h2>5. Suspended accounts</h2>
      <p>
        If your account is suspended or removed because it broke our <Link href="/terms">Terms of Use</Link>, you will
        not get a refund for the membership.
      </p>

      <h2>6. How to request a refund</h2>
      <p>
        Email <a href={`mailto:${business.supportEmail}`}>{business.supportEmail}</a>{" "}
        <strong>within 7 days of your payment</strong>, and include:
      </p>
      <ul>
        <li>your registered email address, and</li>
        <li>the order ID shown on your payment receipt.</li>
      </ul>
      <p>
        We will reply within <strong>2 working days</strong>. If your refund is approved, it will be made as described
        in section 2.
      </p>

      <h2>7. Contact us</h2>
      <p>
        Questions about a payment? Email <a href={`mailto:${business.supportEmail}`}>{business.supportEmail}</a> or call{" "}
        <PhoneLink /> ({business.supportHours}). See our <Link href="/contact">Contact page</Link> for all the ways to
        reach us.
      </p>
    </LegalPage>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/legal/legal-page";
import { business, proprietorLine, site, telHref } from "@/lib/site";

export const metadata: Metadata = {
  title: "Shipping & delivery policy",
  description:
    "Nammawedding sells online membership services only. Nothing physical is shipped: memberships are activated instantly on your account after payment.",
  alternates: { canonical: "/shipping-policy" },
};

/** Needed for payment gateway (PayU) website verification. Keep the activation times in step with the Refund policy. */
export default function ShippingPolicyPage() {
  return (
    <LegalPage
      title="Shipping & delivery policy"
      intro="How and when your Nammawedding membership is delivered after you pay."
    >
      <p>
        This policy applies to every paid membership bought on {site.name} ({site.domain}), run by{" "}
        <strong>{business.registeredName}</strong>, a sole proprietorship owned and operated by{" "}
        <strong>{proprietorLine}</strong>.
      </p>

      <h2>1. Online services only, nothing is shipped</h2>
      <p>
        {site.name} provides <strong>online membership services only</strong>. We do not sell or ship any physical
        products, so there are no shipping charges, couriers or delivery addresses involved.
      </p>

      <h2>2. How your membership is delivered</h2>
      <p>
        Your membership is delivered to your <strong>registered account on {site.domain}</strong>. Once it is active,
        log in with your registered email address to use your plan&apos;s benefits, such as viewing contact details and
        sending interests. You can see your current plan and its end date on your account page.
      </p>

      <h2>3. When your membership is activated</h2>
      <ul>
        <li>
          Your membership is <strong>activated instantly</strong> once your payment is successful, and we confirm it by
          email to your registered email address.
        </li>
        <li>
          If activation is delayed, for example because your bank or the payment gateway takes longer to confirm the
          payment, it will be completed <strong>within 24 hours</strong>.
        </li>
        <li>
          If your membership is still not active after 24 hours, please contact our support team using the details
          below and include the order ID from your payment receipt.
        </li>
      </ul>
      <p>
        If money was deducted but your membership could not be activated, you are entitled to a full refund as described
        in our <Link href="/refund-policy">Refund &amp; Cancellation Policy</Link>.
      </p>

      <h2>4. Support contact</h2>
      <ul>
        <li>
          Email: <a href={`mailto:${business.supportEmail}`}>{business.supportEmail}</a>
        </li>
        <li>
          Phone: <a href={telHref(business.phone)}>{business.phone}</a>
        </li>
        <li>Office hours: {business.supportHours} (closed on Sundays and public holidays)</li>
        <li>
          Address: {business.registeredName}, {business.addressLines.join(", ")}
        </li>
      </ul>
      <p>
        See our <Link href="/contact">Contact page</Link> for all the ways to reach us, and our{" "}
        <Link href="/terms">Terms of Use</Link> for the full terms of paid memberships.
      </p>
    </LegalPage>
  );
}

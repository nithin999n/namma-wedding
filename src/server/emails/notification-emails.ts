import { business, siteUrl } from "@/lib/site";
import type { EmailMessage } from "@/server/providers/email/types";
import { emailButton, emailLayout, escapeHtml, helpText } from "./layout";

interface Recipient {
  to: string;
  name: string;
}

/** Builds the plain-text and HTML parts from the same paragraphs, plus an optional button. */
function build(params: {
  recipient: Recipient;
  subject: string;
  paragraphs: string[];
  /** Shown highlighted (e.g. a rejection reason). Plain text; escaped here. */
  highlight?: string;
  button?: { label: string; path: string };
}): EmailMessage {
  const { recipient, subject, paragraphs, highlight, button } = params;
  const url = button ? `${siteUrl()}${button.path}` : null;

  const textParts = [`Namaskara ${recipient.name},`, ...paragraphs];
  if (highlight) textParts.push(highlight);
  if (button && url) textParts.push(`${button.label}: ${url}`);
  textParts.push(helpText, "— Team Nammawedding");

  const bodyHtml = [
    ...paragraphs.map((p) => `<p style="margin:0 0 16px">${escapeHtml(p)}</p>`),
    highlight
      ? `<p style="margin:0 0 16px;padding:12px 14px;background:#fbf3e6;border-left:3px solid #b8892e;border-radius:4px">${escapeHtml(highlight).replace(/\n/g, "<br>")}</p>`
      : "",
    button && url ? emailButton(button.label, url) : "",
  ].join("\n          ");

  return {
    to: recipient.to,
    subject,
    text: textParts.join("\n\n"),
    html: emailLayout({ name: recipient.name, bodyHtml }),
    replyTo: business.supportEmail,
  };
}

/** Sent once the email address is verified and the account is active. */
export function welcomeEmail(r: Recipient): EmailMessage {
  return build({
    recipient: r,
    subject: "Welcome to Nammawedding",
    paragraphs: [
      "Your email is verified and your Nammawedding account is now active.",
      "Next step: complete your profile and submit it for review. Our team checks every profile before it appears in search, so members can trust who they meet.",
    ],
    button: { label: "Complete my profile", path: "/account/profile/edit" },
  });
}

/** Sent when the member submits (or re-submits after an edit) their profile. */
export function profileSubmittedEmail(r: Recipient & { profileCode: string }): EmailMessage {
  return build({
    recipient: r,
    subject: `Profile ${r.profileCode} received for review`,
    paragraphs: [
      `Thank you! Your profile ${r.profileCode} has been sent to our team for review.`,
      "We usually review profiles within 1–2 working days. We will email you as soon as it is approved.",
    ],
    button: { label: "View my profile", path: "/account/profile" },
  });
}

export function profileApprovedEmail(r: Recipient & { profileCode: string }): EmailMessage {
  return build({
    recipient: r,
    subject: `Your profile ${r.profileCode} is approved`,
    paragraphs: [
      `Good news! Your profile ${r.profileCode} has been approved and is now visible to other members.`,
      "You can now browse matches and choose a membership plan to see full profiles and contact details.",
    ],
    button: { label: "See my matches", path: "/matches" },
  });
}

export function profileRejectedEmail(r: Recipient & { profileCode: string; reason: string }): EmailMessage {
  return build({
    recipient: r,
    subject: `Your profile ${r.profileCode} needs a few changes`,
    paragraphs: [
      `Our team reviewed your profile ${r.profileCode} and it needs a few changes before it can be approved. Reason given by the reviewer:`,
    ],
    highlight: r.reason,
    button: { label: "Update my profile", path: "/account/profile/edit" },
  });
}

/** One photo was not approved. Approved photos are not emailed about: members see them go live on their profile. */
export function photoRejectedEmail(r: Recipient & { reason: string }): EmailMessage {
  return build({
    recipient: r,
    subject: "One of your photos was not approved",
    paragraphs: [
      "Our team reviewed a photo you added to your profile and could not approve it. Other members do not see it. You can delete it and add a different photo from your profile page.",
      "Reason given by the reviewer:",
    ],
    highlight: r.reason,
    button: { label: "Manage my photos", path: "/account/profile#photos" },
  });
}

/** Security notice after a password reset (all devices were signed out). */
export function passwordChangedEmail(r: Recipient): EmailMessage {
  return build({
    recipient: r,
    subject: "Your Nammawedding password was changed",
    paragraphs: [
      "The password for your Nammawedding account was just changed, and you have been signed out on all devices.",
      `If this was you, no action is needed. If it was not you, please reset your password right away and contact us at ${business.supportEmail}.`,
    ],
    button: { label: "Log in", path: "/login" },
  });
}

/** Sent once a payment is verified and the membership is active. Prices are final; no tax lines. */
export function membershipActivatedEmail(
  r: Recipient & { planName: string; amount: string; endsOn: string; contactViewLimit: number; orderId: string; paymentId?: string | null },
): EmailMessage {
  return build({
    recipient: r,
    subject: `Your ${r.planName} membership is active`,
    paragraphs: [
      `Thank you! Your payment of ${r.amount} was received and your ${r.planName} membership is now active.`,
      `It is valid until ${r.endsOn} and includes ${r.contactViewLimit} contact views. You can now see complete profiles, view contact details and send interests.`,
      `Order ID: ${r.orderId}${r.paymentId ? ` (payment ID ${r.paymentId})` : ""}. Please keep this for your records; we will ask for it if you contact us about this payment.`,
    ],
    button: { label: "View receipt", path: `/checkout/${r.orderId}` },
  });
}

export function interestReceivedEmail(r: Recipient & { fromName: string; fromCode: string }): EmailMessage {
  return build({
    recipient: r,
    subject: `${r.fromName} (${r.fromCode}) is interested in your profile`,
    paragraphs: [
      `${r.fromName} (${r.fromCode}) has sent you an interest on Nammawedding.`,
      "Open your Interests page to view the profile and accept or decline. Accepting lets both families take the next step.",
    ],
    button: { label: "View interest", path: "/account/interests" },
  });
}

export function interestAcceptedEmail(r: Recipient & { byName: string; byCode: string }): EmailMessage {
  return build({
    recipient: r,
    subject: `${r.byName} (${r.byCode}) accepted your interest`,
    paragraphs: [
      `Good news! ${r.byName} (${r.byCode}) has accepted your interest.`,
      "You can now view their contact details from their profile and take the next step with your families.",
    ],
    button: { label: "View profile", path: `/profile/${r.byCode}` },
  });
}

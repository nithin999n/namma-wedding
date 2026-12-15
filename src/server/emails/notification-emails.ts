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

/** The line every member-facing message uses about safety, now that profiles go live without pre-approval. */
export const MONITORING_LINE = "Our team monitors profiles and acts quickly on reports.";

/** Sent once the email address is verified and the account is active. */
export function welcomeEmail(r: Recipient): EmailMessage {
  return build({
    recipient: r,
    subject: "Welcome to Nammawedding",
    paragraphs: [
      "Your email is verified and your Nammawedding account is now active.",
      `Next step: complete your profile and publish it. It goes live straight away, so members can find you in search and matches. ${MONITORING_LINE}`,
    ],
    button: { label: "Complete my profile", path: "/account/profile/edit" },
  });
}

/** Sent when the member publishes their profile (it is live at once). */
export function profileLiveEmail(r: Recipient & { profileCode: string }): EmailMessage {
  return build({
    recipient: r,
    subject: `Your profile ${r.profileCode} is live`,
    paragraphs: [
      `Your profile ${r.profileCode} is now live. Members can find you in search and recommended matches.`,
      "Keep your details and photos up to date: changes you save appear straight away. Please do not add phone numbers, email addresses or links to your profile text; members see contact details only through our contact feature.",
      MONITORING_LINE,
    ],
    button: { label: "See my matches", path: "/matches" },
  });
}

/** An admin hid the profile from search (not sent for an automatic hide after reports). */
export function profileHiddenEmail(r: Recipient & { profileCode: string }): EmailMessage {
  return build({
    recipient: r,
    subject: `Your profile ${r.profileCode} is hidden for now`,
    paragraphs: [
      `Our team has hidden your profile ${r.profileCode} from search and matches while we look into it. Your account and any membership are not affected.`,
      `If you think this is a mistake, or want to know what to change, please reply to this email or write to ${business.supportEmail} with your profile ID.`,
    ],
  });
}

/** An admin warns a member after reports (the profile stays live). */
export function memberWarningEmail(r: Recipient & { profileCode: string; note: string | null }): EmailMessage {
  return build({
    recipient: r,
    subject: "A note from the Nammawedding team about your profile",
    paragraphs: [
      `Other members have reported your profile ${r.profileCode}. Your profile is still live, but please make sure it follows our Terms of Use: true details, your own recent photos, and respectful messages.`,
      ...(r.note ? [`Our team's note: ${r.note}`] : []),
      `If we receive more reports, your profile may be hidden or your account blocked. Questions? Reply to this email or write to ${business.supportEmail}.`,
    ],
  });
}

/** The member's account was deleted by our team (on request or for breaking the Terms). */
export function accountDeletedEmail(r: Recipient): EmailMessage {
  return build({
    recipient: r,
    subject: "Your Nammawedding account has been deleted",
    paragraphs: [
      "Your Nammawedding account and profile have been deleted, and your profile is no longer shown to anyone. Payment records are kept as the law requires.",
      `If this was not expected, please write to ${business.supportEmail}.`,
    ],
  });
}

/** An admin blocked the profile and the account. */
export function accountBlockedEmail(r: Recipient & { profileCode: string }): EmailMessage {
  return build({
    recipient: r,
    subject: "Your Nammawedding account has been blocked",
    paragraphs: [
      `Our team has blocked your account and profile ${r.profileCode} because it appears to break our Terms of Use. You have been signed out, and your profile is no longer shown to members.`,
      `If you think this is a mistake, please reply to this email or write to ${business.supportEmail} with your profile ID.`,
    ],
  });
}

/** The profile is shown to members again after being hidden or blocked. */
export function profileRestoredEmail(r: Recipient & { profileCode: string; live: boolean }): EmailMessage {
  return build({
    recipient: r,
    subject: r.live ? `Your profile ${r.profileCode} is live again` : "Your Nammawedding account is active again",
    paragraphs: [
      r.live
        ? `Our team has checked your profile ${r.profileCode} and it is live again in search and matches.`
        : "Our team has unblocked your account. You can log in again and finish your profile.",
    ],
    button: r.live ? { label: "View my profile", path: "/account/profile" } : { label: "Log in", path: "/login" },
  });
}

/** An admin removed one of the member's photos. */
export function photoRemovedEmail(r: Recipient & { reason: string }): EmailMessage {
  return build({
    recipient: r,
    subject: "One of your photos was removed",
    paragraphs: [
      "Our team removed a photo from your profile, so other members no longer see it. The rest of your profile is not affected. You can delete it and add a different photo from your profile page.",
      "Reason given by our team:",
    ],
    highlight: r.reason,
    button: { label: "Manage my photos", path: "/account/profile#photos" },
  });
}

/** To the support inbox: a member reported a profile. */
export function profileReportedEmail(p: {
  profileCode: string;
  reason: string;
  details: string | null;
  openReports: number;
  autoHidden: boolean;
}): EmailMessage {
  return build({
    recipient: { to: business.supportEmail, name: "team" },
    subject: `${p.autoHidden ? "[Auto-hidden] " : ""}Profile ${p.profileCode} reported: ${p.reason}`,
    paragraphs: [
      `A member reported profile ${p.profileCode} (${p.reason}). It now has ${p.openReports} open report${p.openReports === 1 ? "" : "s"} from different members.`,
      p.autoHidden
        ? "It has been hidden automatically until someone checks it. Restore it or block it from the reports queue."
        : "It is still live. Please check it from the reports queue.",
    ],
    highlight: p.details ?? undefined,
    button: { label: "Open reports queue", path: "/admin#reports" },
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

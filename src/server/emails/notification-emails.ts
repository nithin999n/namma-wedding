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
  /** Shown after the highlight. */
  after?: string[];
}): EmailMessage {
  const { recipient, subject, paragraphs, highlight, button, after = [] } = params;
  const url = button ? `${siteUrl()}${button.path}` : null;

  const textParts = [`Namaskara ${recipient.name},`, ...paragraphs];
  if (highlight) textParts.push(highlight);
  textParts.push(...after);
  if (button && url) textParts.push(`${button.label}: ${url}`);
  textParts.push(helpText, "— Team Nammawedding");

  const bodyHtml = [
    ...paragraphs.map((p) => `<p style="margin:0 0 16px">${escapeHtml(p)}</p>`),
    highlight
      ? `<p style="margin:0 0 16px;padding:12px 14px;background:#fbf3e6;border-left:3px solid #b8892e;border-radius:4px">${escapeHtml(highlight).replace(/\n/g, "<br>")}</p>`
      : "",
    ...after.map((p) => `<p style="margin:0 0 16px">${escapeHtml(p)}</p>`),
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
    button: { label: "Open reports queue", path: `/admin/moderation?report=${p.profileCode}` },
  });
}

/** Security notice after a password reset or change (other devices were signed out). */
export function passwordChangedEmail(r: Recipient & { keptThisDevice?: boolean }): EmailMessage {
  return build({
    recipient: r,
    subject: "Your Nammawedding password was changed",
    paragraphs: [
      r.keptThisDevice
        ? "The password for your Nammawedding account was just changed from Account settings. You stay logged in on the device you used; every other device was signed out."
        : "The password for your Nammawedding account was just changed, and you have been signed out on all devices.",
      `If this was you, no action is needed. If it was not you, please reset your password right away and contact us at ${business.supportEmail}.`,
    ],
    button: { label: "Log in", path: "/login" },
  });
}

/** Sent once a payment is verified and the membership is active. Prices are final; no tax lines. */
export function membershipActivatedEmail(
  r: Recipient & { planName: string; amount: string; endsOn: string; contactViewLimit: number; orderId: string; paymentId?: string | null; gatewayName?: string },
): EmailMessage {
  return build({
    recipient: r,
    subject: `Your ${r.planName} membership is active`,
    paragraphs: [
      `Thank you! Your payment of ${r.amount} was received and your ${r.planName} membership is now active.`,
      `It is valid until ${r.endsOn} and includes ${r.contactViewLimit} contact views. You can now see complete profiles, view contact details and send interests.`,
      `Order ID: ${r.orderId}${r.paymentId ? ` (${r.gatewayName ? `${r.gatewayName} transaction ID` : "payment ID"} ${r.paymentId})` : ""}. Please keep this for your records; we will ask for it if you contact us about this payment.`,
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

/** A new chat message. Never includes the message text (it may be personal); at most one per conversation per hour. */
export function newMessageEmail(r: Recipient & { fromName: string; fromCode: string }): EmailMessage {
  return build({
    recipient: r,
    subject: `New message from ${r.fromName} (${r.fromCode})`,
    paragraphs: [
      `${r.fromName} (${r.fromCode}) sent you a message on Nammawedding.`,
      "Open your messages to read it and reply. For your safety, never send money or bank details to anyone you meet online.",
      "You can turn these emails off in Account settings.",
    ],
    button: { label: "Read message", path: `/account/messages/${r.fromCode}` },
  });
}

/** Paid members: someone viewed their profile (at most once a day). */
export function profileViewedEmail(r: Recipient & { byName: string; byCode: string }): EmailMessage {
  return build({
    recipient: r,
    subject: `${r.byName} (${r.byCode}) viewed your profile`,
    paragraphs: [
      `${r.byName} (${r.byCode}) viewed your profile on Nammawedding.`,
      "See everyone who viewed your profile, and send an interest to the ones you like.",
      "You can turn these emails off in Account settings.",
    ],
    button: { label: "Who viewed my profile", path: "/account/visitors" },
  });
}

export function membershipExpiringEmail(r: Recipient & { planName: string; endsOn: string; daysLeft: number }): EmailMessage {
  const when = r.daysLeft <= 1 ? "tomorrow" : `in ${r.daysLeft} days`;
  return build({
    recipient: r,
    subject: `Your ${r.planName} membership ends ${when}`,
    paragraphs: [
      `Your ${r.planName} membership ends on ${r.endsOn}. After that you will see the free view of profiles, and you will not be able to view contact details or send interests.`,
      "Renew now and your new plan starts when this one ends, so you lose no days. Choosing a higher plan starts it straight away.",
    ],
    button: { label: "Renew or upgrade", path: "/plans" },
  });
}

export function membershipExpiredEmail(r: Recipient & { planName: string }): EmailMessage {
  return build({
    recipient: r,
    subject: `Your ${r.planName} membership has ended`,
    paragraphs: [
      `Your ${r.planName} membership has ended. Your profile is still live and members can still find you and send you interests.`,
      "Choose a plan to see complete profiles and contact details, send interests and start conversations again.",
    ],
    button: { label: "See plans", path: "/plans" },
  });
}

/** To the OLD address after the member changed their email. */
export function emailChangedEmail(r: Recipient & { newEmail: string }): EmailMessage {
  const [user, domain] = r.newEmail.split("@");
  const masked = `${(user ?? "").slice(0, 2)}***@${domain ?? ""}`;
  return build({
    recipient: r,
    subject: "Your Nammawedding email address was changed",
    paragraphs: [
      `The email address on your Nammawedding account was changed to ${masked}. This address will no longer receive emails from us.`,
      `If you did not do this, please contact us right away at ${business.supportEmail}.`,
    ],
  });
}

/** The member deleted their own account from Account settings. */
export function accountSelfDeletedEmail(r: Recipient): EmailMessage {
  return build({
    recipient: r,
    subject: "Your Nammawedding account has been deleted",
    paragraphs: [
      "As you asked, your Nammawedding account has been deleted. Your profile, photos and messages have been removed and your personal details anonymised. Payment records are kept as the law requires.",
      "Thank you for trying Nammawedding. You are welcome to register again any time.",
      `If you did not do this, please contact us right away at ${business.supportEmail}.`,
    ],
  });
}

// ─── Admin logins ────────────────────────────────────────────

/** An admin logged in from a browser we have not seen before. */
export function adminNewDeviceEmail(r: Recipient & { device: string; ip: string; when: string }): EmailMessage {
  return build({
    recipient: r,
    subject: "New device signed in to the Nammawedding admin panel",
    paragraphs: ["Your admin login was just used on a device we have not seen before:"],
    highlight: `${r.device}\nIP address: ${r.ip}\n${r.when} (IST)`,
    button: { label: "Check my logins", path: "/admin/security" },
    after: ["If this was you, there is nothing to do. If not, change your password at once with \"Forgot password\" (it signs out every device) and tell a super admin."],
  });
}

export function twoFactorResetEmail(r: Recipient): EmailMessage {
  return build({
    recipient: r,
    subject: "Your admin authenticator was reset",
    paragraphs: [
      "The authenticator app and backup codes for your Nammawedding admin login were removed, and you were logged out everywhere.",
      "At your next login you will be asked to scan a new QR code. If you did not expect this, change your password and tell a super admin straight away.",
    ],
    button: { label: "Log in", path: "/login" },
  });
}

/** The team disabled a member's account. The reason is written for the member. */
export function accountDisabledEmail(r: Recipient & { profileCode: string | null; reason: string }): EmailMessage {
  return build({
    recipient: r,
    subject: "Your Nammawedding account has been disabled",
    paragraphs: [
      `Our team has disabled your account${r.profileCode ? ` (${r.profileCode})` : ""}. Your profile is no longer shown to members and you cannot log in for now. The reason:`,
    ],
    highlight: r.reason,
    after: [`If you think this is a mistake, please reply to this email or write to ${business.supportEmail}.`],
  });
}

export function accountActivatedEmail(r: Recipient & { profileCode: string | null; live: boolean }): EmailMessage {
  return build({
    recipient: r,
    subject: "Your Nammawedding account is active again",
    paragraphs: [
      `Your account${r.profileCode ? ` (${r.profileCode})` : ""} is active again and you can log in as before.`,
      r.live ? "Your profile is live: members can find you in search and matches." : "Your profile is not shown in search at the moment. Log in to see its status.",
    ],
    button: { label: "Log in", path: "/login" },
  });
}

/** To the team, once a day, only on days with new matches. First names and profile IDs only. */
export function matchSummaryEmail(p: Recipient & { total: number; lines: string[] }): EmailMessage {
  const more = p.total - p.lines.length;
  return build({
    recipient: p,
    subject: `${p.total} new match${p.total === 1 ? "" : "es"} on Nammawedding`,
    paragraphs: [`${p.total === 1 ? "One interest was" : `${p.total} interests were`} accepted since the last summary:`],
    highlight: [...p.lines, ...(more > 0 ? [`and ${more} more`] : [])].join("\n"),
    button: { label: "Open matches", path: "/admin/matches" },
  });
}

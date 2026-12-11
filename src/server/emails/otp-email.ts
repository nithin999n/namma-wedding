import { business, siteUrl, telHref } from "@/lib/site";
import type { EmailMessage } from "@/server/providers/email/types";

export type OtpEmailKind = "EMAIL_VERIFICATION" | "PASSWORD_RESET";

const copy: Record<OtpEmailKind, { subject: string; intro: string }> = {
  EMAIL_VERIFICATION: {
    subject: "Your Nammawedding verification code",
    intro: "Welcome to Nammawedding! Use this code to verify your email address:",
  },
  PASSWORD_RESET: {
    subject: "Reset your Nammawedding password",
    intro: "We received a request to reset your password. Use this code to continue:",
  },
};

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/**
 * The header logo is loaded from APP_URL, so it only shows once the site is live on a public URL;
 * until then (and when a mail app blocks images) the alt text appears in the same colours.
 */
export function otpEmail(params: {
  to: string;
  name: string;
  code: string;
  kind: OtpEmailKind;
  expiresInMinutes: number;
}): EmailMessage {
  const { subject, intro } = copy[params.kind];
  const footer = `This code expires in ${params.expiresInMinutes} minutes. If you did not request it, you can ignore this email — never share this code with anyone, including Nammawedding staff.`;

  const help = `Need help? Email ${business.supportEmail} or call ${business.phone} (${business.supportHours}).`;

  const text = `Namaskara ${params.name},\n\n${intro}\n\n${params.code}\n\n${footer}\n\n${help}\n\n— Team Nammawedding`;

  const html = `<!doctype html>
<html><body style="margin:0;background:#fbf7f0;font-family:Arial,Helvetica,sans-serif;color:#2a1a14">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#fffdf8;border:1px solid #e6d9c6;border-radius:14px;overflow:hidden">
        <tr><td align="center" style="background:#790f28;padding:22px 28px;color:#e8d7a6;font-family:Georgia,serif;font-size:22px">
          <img src="${siteUrl()}/brand/email-logo-light.png" width="150" height="120" alt="Nammawedding" style="display:block;margin:0 auto;border:0;width:150px;height:auto;color:#e8d7a6;font-family:Georgia,serif;font-size:22px">
        </td></tr>
        <tr><td style="padding:28px">
          <p style="margin:0 0 12px">Namaskara ${escapeHtml(params.name)},</p>
          <p style="margin:0 0 20px">${intro}</p>
          <p style="margin:0 0 20px;font-size:32px;letter-spacing:10px;font-weight:bold;color:#790f28">${params.code}</p>
          <p style="margin:0;font-size:13px;color:#6e5d55">${footer}</p>
          <p style="margin:16px 0 0;font-size:13px;color:#6e5d55">Need help? Email <a href="mailto:${business.supportEmail}" style="color:#790f28">${business.supportEmail}</a> or call <a href="${telHref(business.phone)}" style="color:#790f28">${business.phone}</a> (${business.supportHours}).</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;

  return { to: params.to, subject, text, html, replyTo: business.supportEmail };
}

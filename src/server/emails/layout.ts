import { business, siteUrl, telHref } from "@/lib/site";

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export const helpText = `Need help? Email ${business.supportEmail} or call ${business.phone} (${business.supportHours}).`;

/** A maroon call-to-action button (table-based so it renders in Outlook and Gmail). */
export function emailButton(label: string, href: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:4px 0 20px"><tr><td style="background:#790f28;border-radius:8px">
  <a href="${href}" style="display:inline-block;padding:12px 22px;color:#fffdf8;text-decoration:none;font-weight:bold;font-size:15px">${escapeHtml(label)}</a>
</td></tr></table>`;
}

/**
 * The branded wrapper shared by every email. `bodyHtml` must already be escaped.
 * The header logo is loaded from APP_URL, so it only shows once the site is live on a public URL;
 * until then (and when a mail app blocks images) the alt text appears in the same colours.
 */
export function emailLayout(params: { name: string; bodyHtml: string }): string {
  return `<!doctype html>
<html><body style="margin:0;background:#fbf7f0;font-family:Arial,Helvetica,sans-serif;color:#2a1a14">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#fffdf8;border:1px solid #e6d9c6;border-radius:14px;overflow:hidden">
        <tr><td align="center" style="background:#790f28;padding:22px 28px;color:#e8d7a6;font-family:Georgia,serif;font-size:22px">
          <img src="${siteUrl()}/brand/email-logo-light.png" width="150" height="120" alt="Nammawedding" style="display:block;margin:0 auto;border:0;width:150px;height:auto;color:#e8d7a6;font-family:Georgia,serif;font-size:22px">
        </td></tr>
        <tr><td style="padding:28px;line-height:1.5">
          <p style="margin:0 0 12px">Namaskara ${escapeHtml(params.name)},</p>
          ${params.bodyHtml}
          <p style="margin:16px 0 0;font-size:13px;color:#6e5d55">Need help? Email <a href="mailto:${business.supportEmail}" style="color:#790f28">${business.supportEmail}</a> or call <a href="${telHref(business.phone)}" style="color:#790f28">${business.phone}</a> (${business.supportHours}).</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

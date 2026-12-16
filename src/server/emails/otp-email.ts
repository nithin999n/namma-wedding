import { business } from "@/lib/site";
import type { EmailMessage } from "@/server/providers/email/types";
import { emailLayout, helpText } from "./layout";

export type OtpEmailKind = "EMAIL_VERIFICATION" | "PASSWORD_RESET" | "EMAIL_CHANGE";

const copy: Record<OtpEmailKind, { subject: string; intro: string }> = {
  EMAIL_VERIFICATION: {
    subject: "Your Nammawedding verification code",
    intro: "Welcome to Nammawedding! Use this code to verify your email address:",
  },
  PASSWORD_RESET: {
    subject: "Reset your Nammawedding password",
    intro: "We received a request to reset your password. Use this code to continue:",
  },
  EMAIL_CHANGE: {
    subject: "Confirm your new Nammawedding email",
    intro: "You asked to use this email address for your Nammawedding account. Enter this code to confirm it:",
  },
};

export function otpEmail(params: {
  to: string;
  name: string;
  code: string;
  kind: OtpEmailKind;
  expiresInMinutes: number;
}): EmailMessage {
  const { subject, intro } = copy[params.kind];
  const footer = `This code expires in ${params.expiresInMinutes} minutes. If you did not request it, you can ignore this email — never share this code with anyone, including Nammawedding staff.`;

  const text = `Namaskara ${params.name},\n\n${intro}\n\n${params.code}\n\n${footer}\n\n${helpText}\n\n— Team Nammawedding`;

  const html = emailLayout({
    name: params.name,
    bodyHtml: `<p style="margin:0 0 20px">${intro}</p>
          <p style="margin:0 0 20px;font-size:32px;letter-spacing:10px;font-weight:bold;color:#790f28">${params.code}</p>
          <p style="margin:0;font-size:13px;color:#6e5d55">${footer}</p>`,
  });

  return { to: params.to, subject, text, html, replyTo: business.supportEmail };
}

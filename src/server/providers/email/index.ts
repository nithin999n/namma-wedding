import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { env, isProduction } from "@/server/env";
import type { EmailMessage, EmailProvider } from "./types";

class SmtpEmailProvider implements EmailProvider {
  readonly name = "smtp";
  private readonly transporter: Transporter;

  constructor(private readonly from: string) {
    const e = env();
    const port = e.SMTP_PORT ?? 587;
    this.transporter = nodemailer.createTransport({
      host: e.SMTP_HOST,
      port,
      secure: port === 465,
      auth: e.SMTP_USER ? { user: e.SMTP_USER, pass: e.SMTP_PASS } : undefined,
    });
  }

  async send(message: EmailMessage): Promise<void> {
    await this.transporter.sendMail({ from: this.from, ...message });
  }
}

/** Development fallback when SMTP is not configured: prints the email to the server console. */
class ConsoleEmailProvider implements EmailProvider {
  readonly name = "console";

  async send(message: EmailMessage): Promise<void> {
    console.info(
      `\n──── [dev email] ────\nTo: ${message.to}\nSubject: ${message.subject}\n\n${message.text}\n─────────────────────\n`,
    );
  }
}

let provider: EmailProvider | undefined;

export function getEmailProvider(): EmailProvider {
  if (provider) return provider;
  const e = env();
  if (e.SMTP_HOST) {
    provider = new SmtpEmailProvider(e.MAIL_FROM);
  } else if (isProduction()) {
    throw new Error("SMTP_HOST must be configured in production");
  } else {
    provider = new ConsoleEmailProvider();
  }
  return provider;
}

export type { EmailMessage, EmailProvider };

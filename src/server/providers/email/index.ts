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
      // Re-use one authenticated connection instead of logging in to Gmail for every email.
      pool: true,
      maxConnections: 3,
      // Fail fast instead of leaving a request hanging if the mail server is unreachable.
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 30_000,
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

/** Logs a send failure without the message body (it may hold an OTP) or any credentials. */
export function logEmailFailure(subject: string, err: unknown): void {
  const e = err as { code?: unknown; responseCode?: unknown; message?: unknown };
  console.error(
    `[email] "${subject}" could not be sent:`,
    String(e?.code ?? ""),
    String(e?.responseCode ?? ""),
    String(e?.message ?? err).slice(0, 300),
  );
}

/**
 * For update emails (welcome, profile approved…): the action has already succeeded,
 * so a mail problem is logged and never turned into an error for the user.
 */
export function sendNotification(message: EmailMessage): void {
  let p: Promise<void>;
  try {
    p = getEmailProvider().send(message);
  } catch (err) {
    logEmailFailure(message.subject, err);
    return;
  }
  p.catch((err: unknown) => logEmailFailure(message.subject, err));
}

export type { EmailMessage, EmailProvider };

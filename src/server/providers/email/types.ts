export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Where replies go (MAIL_FROM is a no-reply sender). */
  replyTo?: string;
}

export interface EmailProvider {
  readonly name: string;
  send(message: EmailMessage): Promise<void>;
}

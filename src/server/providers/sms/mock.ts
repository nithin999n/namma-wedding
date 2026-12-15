import "server-only";
import type { SmsProvider } from "./types";

/** Development / testing: prints the code to the server console instead of sending an SMS. */
export class MockSmsProvider implements SmsProvider {
  readonly name = "mock";

  async sendOtp(phone: string, code: string): Promise<void> {
    console.info(`\n──── [dev sms] ────\nTo: ${phone}\nYour Nammawedding code is ${code}. It is valid for 10 minutes.\n───────────────────\n`);
  }
}

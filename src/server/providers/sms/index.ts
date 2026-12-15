import "server-only";
import { env, isProduction } from "@/server/env";
import { MockSmsProvider } from "./mock";
import { Msg91SmsProvider } from "./msg91";
import type { SmsProvider } from "./types";

export type { SmsProvider } from "./types";

/**
 * SMS verification of mobile numbers. Off (SMS_ENABLED=false) until the DLT registration is approved: numbers
 * are then saved at registration but not verified, and nobody is asked for an SMS code.
 */
export const smsEnabled = (): boolean => env().SMS_ENABLED;

let provider: SmsProvider | undefined;

export function getSmsProvider(): SmsProvider {
  if (provider) return provider;
  const e = env();
  if (e.SMS_PROVIDER === "msg91") {
    if (!e.MSG91_AUTH_KEY || !e.MSG91_TEMPLATE_ID) throw new Error("MSG91_AUTH_KEY and MSG91_TEMPLATE_ID must be set for SMS_PROVIDER=msg91");
    provider = new Msg91SmsProvider({
      authKey: e.MSG91_AUTH_KEY,
      templateId: e.MSG91_TEMPLATE_ID,
      senderId: e.MSG91_SENDER_ID,
      dltEntityId: e.MSG91_DLT_ENTITY_ID,
      dltTemplateId: e.MSG91_DLT_TEMPLATE_ID,
    });
  } else if (isProduction() && e.SMS_ENABLED && !e.ALLOW_MOCK_SMS) {
    // The mock would "verify" numbers without sending anything.
    throw new Error("SMS_ENABLED=true in production needs SMS_PROVIDER=msg91");
  } else {
    provider = new MockSmsProvider();
  }
  return provider;
}

/** Logs a send failure without the code or credentials. */
export function logSmsFailure(err: unknown): void {
  console.error("[sms] could not send:", String((err as { message?: unknown })?.message ?? err).slice(0, 300));
}

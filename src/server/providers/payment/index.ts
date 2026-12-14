import "server-only";
import { env, isProduction } from "@/server/env";
import { MockPaymentProvider } from "./mock";
import { PayUPaymentProvider } from "./payu";
import type { PaymentProvider } from "./types";

let provider: PaymentProvider | undefined;

const payuConfigured = (): boolean => Boolean(env().PAYU_KEY && env().PAYU_SALT);

/** The configured gateway (PAYMENT_PROVIDER). Cashfree may be added later behind the same interface. */
export function getPaymentProvider(): PaymentProvider {
  if (provider) return provider;
  const e = env();
  switch (e.PAYMENT_PROVIDER) {
    case "mock":
      provider = new MockPaymentProvider();
      return provider;
    case "payu":
      if (!e.PAYU_KEY || !e.PAYU_SALT) throw new Error("PAYMENT_PROVIDER=payu needs PAYU_KEY and PAYU_SALT.");
      provider = new PayUPaymentProvider({ key: e.PAYU_KEY, salt: e.PAYU_SALT, mode: e.PAYU_MODE });
      return provider;
    case "cashfree":
      throw new Error("The Cashfree provider is not added yet. Set PAYMENT_PROVIDER=mock or payu.");
  }
}

/** True when the configured gateway moves no real money (the mock, or PayU with PAYU_MODE=test). */
export function isTestGateway(): boolean {
  const e = env();
  return e.PAYMENT_PROVIDER === "mock" || (e.PAYMENT_PROVIDER === "payu" && e.PAYU_MODE === "test");
}

/** True when our own simulated payment page is in use. */
export const isMockGateway = (): boolean => env().PAYMENT_PROVIDER === "mock";

/**
 * Whether members can pay right now. Test gateways give memberships away, so in production they need
 * ALLOW_MOCK_PAYMENTS=true (for testing on the live server only; turn it off before real members join).
 */
export function paymentsEnabled(): boolean {
  const e = env();
  if (e.PAYMENT_PROVIDER === "cashfree") return false;
  if (e.PAYMENT_PROVIDER === "payu" && !payuConfigured()) return false;
  if (isTestGateway()) return !isProduction() || e.ALLOW_MOCK_PAYMENTS;
  return true;
}

export { MockPaymentProvider, PayUPaymentProvider };
export type * from "./types";

import "server-only";
import { env, isProduction } from "@/server/env";
import { MockPaymentProvider } from "./mock";
import { PayUPaymentProvider } from "./payu";
import { PaytmPaymentProvider } from "./paytm";
import type { PaymentProvider } from "./types";

let provider: PaymentProvider | undefined;

const payuConfigured = (): boolean => Boolean(env().PAYU_KEY && env().PAYU_SALT);
const paytmConfigured = (): boolean => Boolean(env().PAYTM_MID && env().PAYTM_MERCHANT_KEY && env().PAYTM_WEBSITE);

/** The configured gateway (PAYMENT_PROVIDER). Cashfree and manual UPI may be added later behind the same interface. */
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
    case "paytm":
      if (!e.PAYTM_MID || !e.PAYTM_MERCHANT_KEY || !e.PAYTM_WEBSITE) {
        throw new Error("PAYMENT_PROVIDER=paytm needs PAYTM_MID, PAYTM_MERCHANT_KEY and PAYTM_WEBSITE.");
      }
      provider = new PaytmPaymentProvider({
        mid: e.PAYTM_MID,
        merchantKey: e.PAYTM_MERCHANT_KEY,
        website: e.PAYTM_WEBSITE,
        mode: e.PAYTM_MODE,
        host: e.PAYTM_HOST,
        // The stand-in test gateway is never used in production.
        testHost: isProduction() ? undefined : e.PAYTM_TEST_HOST,
      });
      return provider;
    case "cashfree":
    case "manual_upi":
      throw new Error(`The ${e.PAYMENT_PROVIDER} provider is not added yet. Set PAYMENT_PROVIDER=mock, payu or paytm.`);
  }
}

/** True when the configured gateway moves no real money (the mock, or PayU / Paytm in test mode). */
export function isTestGateway(): boolean {
  const e = env();
  return (
    e.PAYMENT_PROVIDER === "mock" ||
    (e.PAYMENT_PROVIDER === "payu" && e.PAYU_MODE === "test") ||
    (e.PAYMENT_PROVIDER === "paytm" && e.PAYTM_MODE === "test")
  );
}

/** True when our own simulated payment page is in use. */
export const isMockGateway = (): boolean => env().PAYMENT_PROVIDER === "mock";

/** "PayU", "Paytm" or "the test gateway", for checkout copy. */
export function gatewayLabel(): string {
  const p = env().PAYMENT_PROVIDER;
  return p === "payu" ? "PayU" : p === "paytm" ? "Paytm" : "the test gateway";
}

/**
 * Whether members can pay right now. Test gateways give memberships away, so in production they need
 * ALLOW_MOCK_PAYMENTS=true (for testing on the live server only; turn it off before real members join).
 */
export function paymentsEnabled(): boolean {
  const e = env();
  if (e.PAYMENT_PROVIDER === "cashfree" || e.PAYMENT_PROVIDER === "manual_upi") return false;
  if (e.PAYMENT_PROVIDER === "payu" && !payuConfigured()) return false;
  if (e.PAYMENT_PROVIDER === "paytm" && !paytmConfigured()) return false;
  if (isTestGateway()) return !isProduction() || e.ALLOW_MOCK_PAYMENTS;
  return true;
}

/** The test price in paise (TEST_PRICE_RUPEES), or null when members pay the plan price. */
export function testPricePaise(): number | null {
  const r = env().TEST_PRICE_RUPEES;
  return r ? r * 100 : null;
}

export { MockPaymentProvider, PayUPaymentProvider, PaytmPaymentProvider };
export type * from "./types";

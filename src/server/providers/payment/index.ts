import "server-only";
import { env, isProduction } from "@/server/env";
import { MockPaymentProvider } from "./mock";
import type { PaymentProvider } from "./types";

let provider: PaymentProvider | undefined;

/** The configured gateway (PAYMENT_PROVIDER). Cashfree is added once the account is approved. */
export function getPaymentProvider(): PaymentProvider {
  if (provider) return provider;
  switch (env().PAYMENT_PROVIDER) {
    case "mock":
      provider = new MockPaymentProvider();
      return provider;
    case "cashfree":
      throw new Error("The Cashfree provider is not added yet. Set PAYMENT_PROVIDER=mock for now.");
  }
}

/**
 * Whether members can pay right now. The mock gives memberships away, so in production it needs
 * ALLOW_MOCK_PAYMENTS=true (for testing on the live server only; turn it off before real members join).
 */
export function paymentsEnabled(): boolean {
  const e = env();
  if (e.PAYMENT_PROVIDER === "mock") return !isProduction() || e.ALLOW_MOCK_PAYMENTS;
  return false;
}

/** True when the test gateway is in use, so pages can label payments as tests. */
export const isTestGateway = (): boolean => env().PAYMENT_PROVIDER === "mock";

export { MockPaymentProvider };
export type * from "./types";

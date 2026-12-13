/** Gateway-neutral payment types. Cashfree will implement the same interface later. */

export type ProviderName = "mock" | "cashfree";

export interface CreateOrderInput {
  /** Our Order.id; gateways echo it back. */
  orderId: string;
  amountPaise: number;
  customer: { id: string; email: string; name: string };
  /** Absolute URL the gateway sends the member back to after paying. */
  returnUrl: string;
}

export interface CreatedOrder {
  providerOrderId: string;
  /** Where to send the member to pay (a gateway page, or our test page for the mock). */
  checkoutUrl: string;
}

export type PaymentOutcome = "SUCCESS" | "FAILED" | "PENDING";

/** One payment attempt as reported by the gateway (webhook or verify call). */
export interface PaymentResult {
  providerOrderId: string;
  providerPaymentId: string;
  status: PaymentOutcome;
  amountPaise: number;
  method: string | null;
  /** The gateway's payload, stored for audits. Never contains card data. */
  raw: unknown;
}

export interface WebhookEvent {
  /** Unique per delivery, used to ignore retried webhooks. */
  eventId: string;
  eventType: string;
  result: PaymentResult;
}

export interface PaymentProvider {
  readonly name: ProviderName;
  createOrder(input: CreateOrderInput): Promise<CreatedOrder>;
  /** Asks the gateway for the latest payment on an order; null if the member has not paid yet. */
  verifyPayment(providerOrderId: string): Promise<PaymentResult | null>;
  /** Checks the signature and reads a webhook. Throws if the signature is wrong. */
  handleWebhook(rawBody: string, headers: Headers): Promise<WebhookEvent>;
}

/** Gateway-neutral payment types. Every gateway (mock, PayU, Paytm, Cashfree later) implements the same interface. */

export type ProviderName = "mock" | "payu" | "paytm" | "cashfree";

export interface CreateOrderInput {
  /** Our Order.id; gateways echo it back. */
  orderId: string;
  amountPaise: number;
  /** Short description shown on the gateway page, e.g. "Nammawedding Gold membership". */
  productInfo: string;
  customer: { id: string; email: string; name: string; phone: string | null };
  /** Absolute URL of our order page (receipt / "try again"). */
  returnUrl: string;
  /** Absolute URL the gateway POSTs the result back to through the member's browser (PayU surl/furl, Paytm callbackUrl). */
  callbackUrl: string;
}

/** A form the browser must POST to reach the gateway's hosted checkout (PayU, Paytm). */
export interface CheckoutForm {
  action: string;
  fields: Record<string, string>;
}

export interface CreatedOrder {
  providerOrderId: string;
  /** Where to send the member to pay (a gateway page, or our test page for the mock). */
  checkoutUrl: string;
  /** Present when the gateway needs a form POST rather than a plain link. */
  form?: CheckoutForm;
}

export type PaymentOutcome = "SUCCESS" | "FAILED" | "PENDING";

/** One payment attempt as reported by the gateway (webhook or verify call). */
export interface PaymentResult {
  providerOrderId: string;
  providerPaymentId: string;
  status: PaymentOutcome;
  amountPaise: number;
  method: string | null;
  /** The gateway's payload, stored for audits. Never contains card data, names, email or phone. */
  raw: unknown;
}

export interface WebhookEvent {
  /** Unique per delivery, used to ignore retried webhooks. */
  eventId: string;
  eventType: string;
  result: PaymentResult;
}

/** What came back through the member's browser. `result` is null when the signature did not check out. */
export interface GatewayReturn {
  providerOrderId: string | null;
  result: PaymentResult | null;
}

export interface PaymentProvider {
  readonly name: ProviderName;
  /** True when no real money moves (the mock, or a gateway's sandbox). */
  readonly testMode: boolean;
  /**
   * When true, a successful payment reported by a webhook is never applied as it stands: the service asks
   * the gateway's status API (verifyPayment) first and applies that answer instead (Paytm).
   */
  readonly confirmWebhookSuccess?: boolean;
  createOrder(input: CreateOrderInput): Promise<CreatedOrder>;
  /** Asks the gateway for the latest payment on an order; null if the member has not paid yet. */
  verifyPayment(providerOrderId: string): Promise<PaymentResult | null>;
  /** Checks the signature and reads a webhook. Throws if the signature is wrong. */
  handleWebhook(rawBody: string, headers: Headers): Promise<WebhookEvent>;
  /** Reads a browser return (surl/furl) for gateways that POST one. Never throws on a bad signature. */
  handleReturn?(rawBody: string): GatewayReturn;
}

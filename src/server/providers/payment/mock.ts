import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { db } from "@/server/db";
import { env } from "@/server/env";
import type { CreateOrderInput, CreatedOrder, PaymentProvider, PaymentResult, WebhookEvent } from "./types";

export const MOCK_SIGNATURE_HEADER = "x-mock-signature";

const payloadSchema = z.object({
  eventId: z.string().min(1),
  type: z.literal("PAYMENT"),
  providerOrderId: z.string().min(1),
  providerPaymentId: z.string().min(1),
  status: z.enum(["SUCCESS", "FAILED", "PENDING"]),
  amountPaise: z.number().int().nonnegative(),
  method: z.string().nullable(),
});
type MockPayload = z.infer<typeof payloadSchema>;

const sign = (body: string) => createHmac("sha256", `mock-payments:${env().JWT_SECRET}`).update(body).digest("hex");

const toResult = (p: MockPayload): PaymentResult => ({
  providerOrderId: p.providerOrderId,
  providerPaymentId: p.providerPaymentId,
  status: p.status,
  amountPaise: p.amountPaise,
  method: p.method,
  raw: p,
});

/**
 * Test gateway. "Paying" happens on our own test page (Success / Fail buttons), which produces a
 * signed webhook exactly like a real gateway would; the payment service then verifies and applies it
 * through the same code path Cashfree will use. The mock's "gateway records" are those webhook
 * events (WebhookEvent table), which is what `verifyPayment` reads back.
 */
export class MockPaymentProvider implements PaymentProvider {
  readonly name = "mock" as const;
  readonly testMode = true;

  async createOrder(input: CreateOrderInput): Promise<CreatedOrder> {
    return { providerOrderId: `mock_${input.orderId}`, checkoutUrl: `/checkout/test-payment/${input.orderId}` };
  }

  async verifyPayment(providerOrderId: string): Promise<PaymentResult | null> {
    const events = await db.webhookEvent.findMany({
      where: { provider: this.name, payload: { path: "$.providerOrderId", equals: providerOrderId } },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { payload: true },
    });
    const parsed = events.map((e) => payloadSchema.safeParse(e.payload)).filter((r) => r.success).map((r) => r.data);
    const best = parsed.find((p) => p.status === "SUCCESS") ?? parsed[0];
    return best ? toResult(best) : null;
  }

  async handleWebhook(rawBody: string, headers: Headers): Promise<WebhookEvent> {
    const given = headers.get(MOCK_SIGNATURE_HEADER) ?? "";
    const expected = sign(rawBody);
    const ok = given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
    if (!ok) throw new Error("Invalid mock webhook signature");
    const payload = payloadSchema.parse(JSON.parse(rawBody));
    return { eventId: payload.eventId, eventType: payload.type, result: toResult(payload) };
  }

  /** What the test page's buttons send: a signed webhook for one simulated payment attempt. */
  simulateWebhook(params: { providerOrderId: string; amountPaise: number; outcome: "SUCCESS" | "FAILED" }): { body: string; headers: Headers } {
    const payload: MockPayload = {
      eventId: `mockevt_${randomBytes(8).toString("hex")}`,
      type: "PAYMENT",
      providerOrderId: params.providerOrderId,
      providerPaymentId: `mockpay_${randomBytes(8).toString("hex")}`,
      status: params.outcome,
      amountPaise: params.amountPaise,
      method: "test",
    };
    const body = JSON.stringify(payload);
    return { body, headers: new Headers({ [MOCK_SIGNATURE_HEADER]: sign(body), "content-type": "application/json" }) };
  }
}

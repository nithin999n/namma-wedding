import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { FlaskConicalIcon } from "lucide-react";
import { TestPaymentButtons } from "@/components/checkout/test-payment-buttons";
import { formatRupees } from "@/lib/money";
import { requireMemberPage } from "@/server/auth/page-guard";
import { AppError } from "@/server/http";
import { getOrderForMember } from "@/server/services/payment.service";
import { isTestGateway } from "@/server/providers/payment";

export const metadata: Metadata = { title: "Test payment" };

async function TestPayment({ params }: { params: PageProps<"/checkout/test-payment/[orderId]">["params"] }) {
  const auth = await requireMemberPage();
  const { orderId } = await params;
  if (!isTestGateway()) notFound();
  const order = await getOrderForMember(auth.id, orderId).catch((e: unknown) => {
    if (e instanceof AppError) notFound();
    throw e;
  });
  if (order.status === "PAID") redirect(`/checkout/${order.id}`);

  return (
    <div className="mx-auto max-w-lg space-y-6 rounded-3xl border-2 border-dashed border-gold bg-card p-6 sm:p-8">
      <div className="flex items-center gap-3">
        <span className="flex size-11 items-center justify-center rounded-full bg-gold/20 text-primary">
          <FlaskConicalIcon className="size-5" aria-hidden="true" />
        </span>
        <div>
          <p className="text-xs font-semibold tracking-[0.16em] text-muted-foreground uppercase">Test payment gateway</p>
          <h1 className="text-3xl font-semibold">No money is charged</h1>
        </div>
      </div>
      <p className="text-sm leading-relaxed text-muted-foreground">
        This page stands in for the bank or UPI screen until the real payment gateway is connected. Choose what should happen;
        the server then checks the payment exactly as it will for real ones.
      </p>
      <dl className="grid grid-cols-2 gap-4 rounded-xl bg-secondary/60 p-4 text-sm">
        <div>
          <dt className="text-muted-foreground">Plan</dt>
          <dd className="font-semibold">{order.plan.name}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Amount</dt>
          <dd className="font-semibold">{formatRupees(order.amountPaise)}</dd>
        </div>
        <div className="col-span-2">
          <dt className="text-muted-foreground">Order ID</dt>
          <dd className="font-mono text-xs break-all">{order.id}</dd>
        </div>
      </dl>
      <TestPaymentButtons orderId={order.id} />
    </div>
  );
}

export default function TestPaymentPage(props: PageProps<"/checkout/test-payment/[orderId]">) {
  return (
    <Suspense fallback={<div className="mx-auto h-96 max-w-lg animate-pulse rounded-3xl bg-muted" aria-hidden="true" />}>
      <TestPayment params={props.params} />
    </Suspense>
  );
}

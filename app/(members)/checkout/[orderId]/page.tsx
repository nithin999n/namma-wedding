import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CircleAlertIcon, CircleCheckIcon, ClockIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/components/account/bits";
import { PrintButton } from "@/components/checkout/print-button";
import { RefundNote } from "@/components/site/refund-note";
import { formatRupees } from "@/lib/money";
import { business } from "@/lib/site";
import { requireMemberPage } from "@/server/auth/page-guard";
import { AppError } from "@/server/http";
import { getOrderForMember, type OrderSummary } from "@/server/services/payment.service";
import { formatDuration } from "@/server/services/plan.service";

export const metadata: Metadata = { title: "Payment" };

const dateTime = (d: Date) =>
  new Intl.DateTimeFormat("en-IN", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(d);

const METHOD_LABELS: Record<string, string> = {
  upi: "UPI",
  card: "Card",
  netbanking: "Net banking",
  wallet: "Wallet",
  emi: "EMI",
  paylater: "Pay later",
  test: "Test payment",
};

/** Receipt: business name, address, plan, amount, date and order ID. Prices are final; no tax lines. */
function Receipt({ o }: { o: OrderSummary }) {
  const rows: Array<[string, string]> = [
    ["Order ID", o.id],
    [o.gatewayName === "Paytm" ? "Paytm transaction ID" : "Payment ID", o.paymentId ? `${o.paymentId} (${o.gatewayName})` : "—"],
    ...(o.paymentMethod ? ([["Paid by", METHOD_LABELS[o.paymentMethod] ?? o.paymentMethod]] as Array<[string, string]>) : []),
    ["Date", o.paidAt ? dateTime(o.paidAt) : dateTime(o.createdAt)],
    ["Member", `${o.member.name}${o.member.profileCode ? ` (${o.member.profileCode})` : ""}`],
    ["Email", o.member.email],
    ["Plan", `${o.plan.name} · ${formatDuration(o.plan.durationDays)}`],
    ...(o.membership
      ? ([
          ["Valid", `${formatDate(o.membership.startsAt)} to ${formatDate(o.membership.endsAt)}`],
          ["Contact views", String(o.membership.contactViewLimit)],
        ] as Array<[string, string]>)
      : []),
  ];
  return (
    <article className="mx-auto max-w-2xl space-y-6 rounded-3xl border bg-card p-6 sm:p-10 print:border-0 print:p-0">
      <div className="flex items-center gap-3 print:hidden">
        <CircleCheckIcon className="size-8 text-emerald-700" aria-hidden="true" />
        <div>
          <h1 className="text-3xl font-semibold">Payment successful</h1>
          <p className="text-sm text-muted-foreground">Your {o.plan.name} membership is active. A copy has been emailed to you.</p>
        </div>
      </div>
      <div className="flex flex-col gap-4 border-y py-5 sm:flex-row sm:justify-between">
        <div>
          <p className="text-xs font-semibold tracking-[0.16em] text-muted-foreground uppercase">Receipt</p>
          <p className="mt-1 font-semibold">{business.registeredName}</p>
          <address className="text-sm leading-relaxed text-muted-foreground not-italic">
            {business.addressLines.map((l) => (
              <span key={l} className="block">{l}</span>
            ))}
          </address>
          <p className="text-sm text-muted-foreground">{business.phone} · {business.supportEmail}</p>
        </div>
        <div className="sm:text-right">
          <p className="text-xs text-muted-foreground">Amount paid</p>
          <p className="font-heading text-4xl font-semibold">{formatRupees(o.amountPaise)}</p>
          {o.testPayment ? <p className="mt-1 text-xs font-semibold text-primary">Test payment — no money charged</p> : null}
          {o.testPrice ? <p className="mt-1 text-xs font-semibold text-primary">Test price (plan price {formatRupees(o.plan.pricePaise)})</p> : null}
        </div>
      </div>
      <dl className="divide-y text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[8rem_minmax(0,1fr)] gap-3 py-2.5">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="font-medium break-all">{v}</dd>
          </div>
        ))}
        <div className="grid grid-cols-[8rem_minmax(0,1fr)] gap-3 py-2.5 text-base">
          <dt className="font-semibold">Total</dt>
          <dd className="font-semibold">{formatRupees(o.amountPaise)}</dd>
        </div>
      </dl>
      <RefundNote className="text-left" />
      <p className="text-xs text-muted-foreground">Please quote the Order ID if you contact us about this payment.</p>
      <div className="flex flex-wrap gap-3 print:hidden">
        <Button asChild className="h-11 rounded-full px-6">
          <Link href="/matches">See my matches</Link>
        </Button>
        <PrintButton />
      </div>
    </article>
  );
}

/** What to tell a member whose order is not paid: cancelled, failed, still with the bank, or not started. */
function notPaidCopy(o: OrderSummary): { title: string; body: string; failed: boolean } {
  const a = o.lastAttempt;
  if (o.status === "EXPIRED") {
    return { failed: true, title: "This order has expired", body: "No money was taken and no membership was activated. You can start again in a minute." };
  }
  if (a?.cancelled) {
    // PayU reports both "member pressed cancel" and some bank declines as userCancelled, so stay neutral.
    return {
      failed: true,
      title: "Payment not completed",
      body: "The payment was cancelled or not approved, so nothing was charged. Your plan is still waiting for you whenever you are ready.",
    };
  }
  if (o.status === "FAILED") {
    return {
      failed: true,
      title: "Payment did not go through",
      body: "No membership was activated. This happens sometimes with a wrong OTP, a bank timeout or a limit on your card. Please try again, or use another method like UPI. If money left your account, your bank returns it automatically within 5 to 7 working days.",
    };
  }
  if (a?.status === "PENDING") {
    return {
      failed: false,
      title: "Your bank is still confirming",
      body: "We are waiting for your bank to confirm this payment. This usually takes a few minutes. Refresh this page shortly; your membership starts as soon as it is confirmed. Please do not pay again for now.",
    };
  }
  return { failed: false, title: "Waiting for your payment", body: "We have not received a payment for this order yet." };
}

function NotPaid({ o }: { o: OrderSummary }) {
  const { title, body, failed } = notPaidCopy(o);
  const pending = o.lastAttempt?.status === "PENDING" && o.status === "CREATED";
  return (
    <div className="mx-auto max-w-lg space-y-5 rounded-3xl border bg-card p-6 text-center sm:p-10">
      {failed ? (
        <CircleAlertIcon className="mx-auto size-12 text-destructive" aria-hidden="true" />
      ) : (
        <ClockIcon className="mx-auto size-12 text-primary" aria-hidden="true" />
      )}
      <h1 className="text-3xl font-semibold">{title}</h1>
      <p className="text-sm text-muted-foreground">{body}</p>
      {failed && o.lastAttempt?.message ? (
        <p className="rounded-xl bg-secondary/70 px-4 py-3 text-sm">Reason from the bank: {o.lastAttempt.message}</p>
      ) : null}
      <p className="font-mono text-xs break-all text-muted-foreground">Order ID: {o.id}</p>
      <div className="flex flex-wrap justify-center gap-3">
        {pending ? (
          <Button asChild className="h-11 rounded-full px-6">
            <Link href={`/checkout/${o.id}`} prefetch={false}>Check again</Link>
          </Button>
        ) : (
          <Button asChild className="h-11 rounded-full px-6">
            <Link href={`/checkout?plan=${o.plan.code}`}>{failed ? "Try again" : "Pay now"}</Link>
          </Button>
        )}
        <Button asChild variant="outline" className="h-11 rounded-full px-6">
          <Link href="/contact">Contact us</Link>
        </Button>
      </div>
    </div>
  );
}

async function OrderBody({ params }: { params: PageProps<"/checkout/[orderId]">["params"] }) {
  const auth = await requireMemberPage();
  const { orderId } = await params;
  const order = await getOrderForMember(auth.id, orderId).catch((e: unknown) => {
    if (e instanceof AppError) notFound();
    throw e;
  });
  return order.status === "PAID" ? <Receipt o={order} /> : <NotPaid o={order} />;
}

export default function OrderPage(props: PageProps<"/checkout/[orderId]">) {
  return (
    <Suspense fallback={<div className="mx-auto h-96 max-w-2xl animate-pulse rounded-3xl bg-muted" aria-hidden="true" />}>
      <OrderBody params={props.params} />
    </Suspense>
  );
}

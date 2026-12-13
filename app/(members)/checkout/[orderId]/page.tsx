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

/** Receipt: business name, address, plan, amount, date and order ID. Prices are final; no tax lines. */
function Receipt({ o }: { o: OrderSummary }) {
  const rows: Array<[string, string]> = [
    ["Order ID", o.id],
    ["Payment ID", o.paymentId ?? "—"],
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

function NotPaid({ o }: { o: OrderSummary }) {
  const failed = o.status === "FAILED" || o.status === "EXPIRED";
  return (
    <div className="mx-auto max-w-lg space-y-5 rounded-3xl border bg-card p-6 text-center sm:p-10">
      {failed ? (
        <CircleAlertIcon className="mx-auto size-12 text-destructive" aria-hidden="true" />
      ) : (
        <ClockIcon className="mx-auto size-12 text-primary" aria-hidden="true" />
      )}
      <h1 className="text-3xl font-semibold">{failed ? "Payment did not go through" : "Waiting for your payment"}</h1>
      <p className="text-sm text-muted-foreground">
        {failed
          ? "No membership was activated. If money left your account, it is returned automatically by your bank, or contact us with the Order ID."
          : "We have not received a payment for this order yet."}
      </p>
      <p className="font-mono text-xs break-all text-muted-foreground">Order ID: {o.id}</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Button asChild className="h-11 rounded-full px-6">
          <Link href={`/checkout?plan=${o.plan.code}`}>{failed ? "Try again" : "Pay now"}</Link>
        </Button>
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

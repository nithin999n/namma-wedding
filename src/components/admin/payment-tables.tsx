import { formatDate } from "@/components/account/bits";
import { formatRupees } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { AdminMembershipRow, AdminPaymentRow } from "@/server/services/payment.service";

const dateTime = (d: Date) =>
  new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(d);

const ORDER_TONE: Record<string, string> = {
  PAID: "bg-emerald-50 text-emerald-800",
  FAILED: "bg-red-50 text-red-800",
  CREATED: "bg-gold/20 text-[#6b5414]",
  EXPIRED: "bg-muted text-foreground/70",
};

const PAYMENT_TONE: Record<string, string> = {
  SUCCESS: "text-emerald-800",
  FAILED: "text-red-800",
  PENDING: "text-[#6b5414]",
  REFUNDED: "text-foreground/70",
};

const th = "px-4 py-3 font-semibold";
const td = "px-4 py-3 align-top";

export function PaymentsTable({ rows }: { rows: AdminPaymentRow[] }) {
  return (
    <div className="overflow-x-auto rounded-2xl border bg-card">
      <table className="w-full min-w-[60rem] text-left text-sm">
        <thead>
          <tr className="border-b bg-secondary/60">
            <th scope="col" className={th}>Date</th>
            <th scope="col" className={th}>Member</th>
            <th scope="col" className={th}>Plan</th>
            <th scope="col" className={th}>Amount</th>
            <th scope="col" className={th}>Status</th>
            <th scope="col" className={th}>Gateway</th>
            <th scope="col" className={th}>Order / transaction IDs</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.orderId} className="border-b last:border-0">
              <td className={cn(td, "whitespace-nowrap")}>{dateTime(r.createdAt)}</td>
              <td className={td}>
                <span className="block">{r.memberEmail}</span>
                {r.profileCode ? <span className="block text-xs text-muted-foreground">{r.profileCode}</span> : null}
              </td>
              <td className={td}>{r.planName}</td>
              <td className={cn(td, "font-semibold whitespace-nowrap")}>{formatRupees(r.amountPaise)}</td>
              <td className={td}>
                <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", ORDER_TONE[r.orderStatus] ?? "bg-muted")}>{r.orderStatus}</span>
                {r.isTest ? <span className="mt-1 block text-xs font-semibold text-primary">Test, no money</span> : null}
                {r.testPrice ? <span className="mt-1 block text-xs font-semibold text-primary">Test price</span> : null}
              </td>
              <td className={cn(td, "text-xs")}>
                <span className="block font-semibold">{r.gatewayName}</span>
                {r.paymentStatus ? (
                  <span className={cn("block font-semibold", PAYMENT_TONE[r.paymentStatus])}>
                    {r.paymentStatus}
                    {r.gatewayStatus ? <span className="font-normal text-muted-foreground"> · {r.gatewayStatus}</span> : null}
                  </span>
                ) : null}
                {r.paymentMethod ? <span className="block text-muted-foreground">{r.paymentMethod}</span> : null}
                {r.attempts > 1 ? <span className="block text-muted-foreground">{r.attempts} attempts</span> : null}
                {r.successfulPayments > 1 ? (
                  <span className="mt-1 block font-semibold text-red-800">{r.successfulPayments} successful payments: check and refund extras</span>
                ) : null}
              </td>
              <td className={cn(td, "font-mono text-xs break-all text-muted-foreground")}>
                <span className="block" title="Our order ID">{r.orderId}</span>
                {r.providerOrderId && r.providerOrderId !== r.orderId ? (
                  <span className="block" title="Gateway order reference">Ref {r.providerOrderId}</span>
                ) : null}
                {r.paymentId ? (
                  <span className="block text-foreground" title={`${r.gatewayName} transaction ID`}>
                    {r.provider === "payu" ? "PayU ID " : r.provider === "paytm" ? "Paytm txn " : "Txn "}
                    {r.paymentId}
                  </span>
                ) : null}
              </td>
            </tr>
          ))}
          {rows.length === 0 ? (
            <tr>
              <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">No payments yet.</td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}

export function MembershipsTable({ rows, now = new Date() }: { rows: AdminMembershipRow[]; now?: Date }) {
  return (
    <div className="overflow-x-auto rounded-2xl border bg-card">
      <table className="w-full min-w-[44rem] text-left text-sm">
        <thead>
          <tr className="border-b bg-secondary/60">
            <th scope="col" className={th}>Member</th>
            <th scope="col" className={th}>Plan</th>
            <th scope="col" className={th}>Valid</th>
            <th scope="col" className={th}>Contacts used</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.subscriptionId} className="border-b last:border-0">
              <td className={td}>
                <span className="block font-medium">{r.memberName ?? "—"}</span>
                <span className="block text-xs text-muted-foreground">
                  {r.memberEmail}
                  {r.profileCode ? ` · ${r.profileCode}` : ""}
                </span>
              </td>
              <td className={td}>
                {r.planName}
                {r.startsAt > now ? <span className="mt-1 block text-xs text-muted-foreground">Starts {formatDate(r.startsAt)} (renewal)</span> : null}
              </td>
              <td className={cn(td, "whitespace-nowrap")}>
                {formatDate(r.startsAt)} – {formatDate(r.endsAt)}
              </td>
              <td className={td}>
                {r.contactViewsUsed} of {r.contactViewLimit}
              </td>
            </tr>
          ))}
          {rows.length === 0 ? (
            <tr>
              <td colSpan={4} className="px-4 py-10 text-center text-muted-foreground">No active memberships.</td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}

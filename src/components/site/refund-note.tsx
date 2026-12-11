import Link from "next/link";
import { cn } from "@/lib/utils";

/** One-line refund notice shown next to prices (/plans now, checkout in the payments phase). */
export function RefundNote({ className }: { className?: string }) {
  return (
    <p className={cn("text-center text-sm text-muted-foreground", className)}>
      Memberships are non-refundable once activated. See{" "}
      <Link href="/refund-policy" className="font-medium text-primary underline underline-offset-2">
        Refund Policy
      </Link>
      .
    </p>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Rangoli } from "@/components/brand/rangoli";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

export default function NotFound() {
  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden px-6 text-center">
      <Rangoli className="nw-spin-slow absolute size-[40rem] text-gold opacity-15" />
      <div className="relative space-y-6">
        <Logo variant="stacked" height={130} className="mx-auto" />
        <p className="font-heading text-7xl font-semibold text-primary">404</p>
        <h1 className="text-3xl font-semibold">We couldn&apos;t find that page</h1>
        <p className="mx-auto max-w-md text-muted-foreground">
          The link may be old or mistyped. Let&apos;s get you back on the path.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link href="/" className="inline-flex h-11 items-center rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground hover:bg-maroon-deep">
            Go to home page
          </Link>
          <Link href="/contact" className="inline-flex h-11 items-center rounded-full border px-6 text-sm font-semibold hover:bg-muted">
            Contact us
          </Link>
        </div>
      </div>
    </main>
  );
}

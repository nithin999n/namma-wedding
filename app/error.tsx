"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Rangoli } from "@/components/brand/rangoli";

/**
 * Branded "something went wrong" page for any crash below the root layout. The real error stays in the
 * server log; members only ever see this friendly message and the reference code (digest), which
 * matches the log line if they contact us.
 */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    // Shows in the browser console only; the message is generic in production builds.
    console.error(error);
  }, [error]);

  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden px-6 text-center">
      <Rangoli className="absolute size-[40rem] text-gold opacity-15" />
      <div className="relative space-y-6">
        <Logo variant="stacked" height={130} className="mx-auto" />
        <h1 className="text-3xl font-semibold">Something went wrong on our side</h1>
        <p className="mx-auto max-w-md text-muted-foreground">
          Sorry about that. Please try again in a moment. If it keeps happening, contact us and we will sort it out.
        </p>
        {error.digest ? <p className="font-mono text-xs text-muted-foreground">Reference: {error.digest}</p> : null}
        <div className="flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={reset}
            className="inline-flex h-11 items-center rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground hover:bg-maroon-deep"
          >
            Try again
          </button>
          <Link href="/" className="inline-flex h-11 items-center rounded-full border px-6 text-sm font-semibold hover:bg-muted">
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

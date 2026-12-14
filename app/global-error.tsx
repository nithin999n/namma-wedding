"use client";

import "./globals.css";

/**
 * Last-resort page when the root layout itself fails. It replaces the whole document, so it carries its
 * own <html>/<body> and keeps to plain markup (no fonts or components that might be what broke).
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en-IN">
      <body className="flex min-h-dvh flex-col items-center justify-center bg-background px-6 text-center text-foreground">
        <main className="space-y-5">
          <p className="text-sm font-semibold tracking-[0.16em] text-primary uppercase">Nammawedding</p>
          <h1 className="text-3xl font-semibold">Something went wrong on our side</h1>
          <p className="mx-auto max-w-md text-muted-foreground">Sorry about that. Please try again in a moment.</p>
          {error.digest ? <p className="font-mono text-xs text-muted-foreground">Reference: {error.digest}</p> : null}
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={reset}
              className="inline-flex h-11 items-center rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground"
            >
              Try again
            </button>
            {/* A plain link: the app's router may be what failed. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" className="inline-flex h-11 items-center rounded-full border px-6 text-sm font-semibold">
              Go to home page
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}

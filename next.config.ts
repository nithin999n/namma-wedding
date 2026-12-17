import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

/** Automated tests only: the stand-in Paytm gateway (tests/e2e/fake-paytm.mts), never in production builds. */
const paytmTestHost = isDev && process.env.PAYTM_TEST_HOST ? ` ${new URL(process.env.PAYTM_TEST_HOST).origin}` : "";

/**
 * Content Security Policy. Everything is served from our own origin (fonts are self-hosted by next/font,
 * member photos come from our API), so only PayU and Paytm are allowed besides 'self', and only as form targets.
 * Scripts keep 'unsafe-inline' because Next.js inlines its bootstrap scripts into prerendered (cached)
 * pages, where a per-request nonce is impossible; external scripts, plugins, framing and <base>
 * hijacking are still blocked. Dev additionally needs eval and a websocket for hot reload.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
  "media-src 'self'",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "frame-src 'none'",
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  // The pay button POSTs a signed form to PayU (which redirects inside *.payu.in) or to Paytm's payment page.
  // Paytm hosts: any PAYTM_HOST is on one of these domains (checked in paytm-api.ts).
  `form-action 'self' https://*.payu.in https://*.paytmpayments.com https://*.paytmpayments.in https://*.paytm.in${paytmTestHost}`,
].join("; ");

/** HSTS is added by nginx (HTTPS only); everything else is set here so it also applies on localhost. */
const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

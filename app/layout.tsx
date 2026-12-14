import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Manrope } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { site, siteUrl } from "@/lib/site";
import "./globals.css";

// One weight only: every heading is semibold (600). Each extra weight is another ~30 KB font file that
// arrives late on mobile and repaints the headings (it cost ~1 s of LCP on slow phones).
const display = Cormorant_Garamond({
  variable: "--font-display",
  subsets: ["latin"],
  weight: "600",
  display: "swap",
});

const body = Manrope({
  variable: "--font-body",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: {
    default: "Nammawedding — Karnataka's trusted matrimony",
    template: "%s · Nammawedding",
  },
  description: site.description,
  applicationName: site.name,
  keywords: [
    "Kannada matrimony",
    "Karnataka matrimony",
    "matrimony",
    "marriage",
    "Kannada brides",
    "Kannada grooms",
    "Bengaluru matrimony",
    "Hubballi matrimony",
    "Mysuru matrimony",
    "Mangaluru matrimony",
  ],
  openGraph: {
    type: "website",
    siteName: site.name,
    locale: "en_IN",
    title: "Nammawedding — Karnataka's trusted matrimony",
    description: site.description,
    url: "/",
  },
  twitter: {
    card: "summary_large_image",
    title: "Nammawedding — Karnataka's trusted matrimony",
    description: site.description,
  },
  formatDetection: { telephone: false, email: false, address: false },
};

export const viewport: Viewport = {
  themeColor: "#790f28",
  colorScheme: "light",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-IN" className={`${display.variable} ${body.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        {children}
        <Toaster position="top-center" richColors />
      </body>
    </html>
  );
}

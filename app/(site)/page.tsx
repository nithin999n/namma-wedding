import { Suspense } from "react";
import type { Metadata } from "next";
import { Hero } from "@/components/landing/hero";
import { RecentlyJoined } from "@/components/landing/recently-joined";
import { HowItWorks } from "@/components/landing/how-it-works";
import { WhyUs } from "@/components/landing/why-us";
import { Stories } from "@/components/landing/stories";
import { PlanGrid, PlanGridSkeleton, PlansSection } from "@/components/landing/plans-section";
import { Communities } from "@/components/landing/communities";
import { Faq } from "@/components/landing/faq";
import { FAQS } from "@/components/landing/faq-data";
import { ClosingCta } from "@/components/landing/cta";
import { JsonLd } from "@/components/site/json-ld";
import { business, site, siteUrl, telHref } from "@/lib/site";

export const metadata: Metadata = {
  title: { absolute: "Nammawedding — Kannada Matrimony | Karnataka's Trusted Matrimony Site" },
  alternates: { canonical: "/" },
};

export default function HomePage() {
  const url = siteUrl();
  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "Organization",
              "@id": `${url}/#organization`,
              name: site.name,
              legalName: business.registeredName,
              url,
              logo: `${url}/brand/icon-512.png`,
              email: business.supportEmail,
              telephone: telHref(business.phone).slice(4),
              address: { "@type": "PostalAddress", ...business.postalAddress },
              contactPoint: {
                "@type": "ContactPoint",
                contactType: "customer support",
                telephone: telHref(business.phone).slice(4),
                email: business.supportEmail,
                areaServed: "IN",
                availableLanguage: ["en", "kn"],
              },
            },
            {
              "@type": "WebSite",
              "@id": `${url}/#website`,
              name: site.name,
              url,
              description: site.description,
              inLanguage: "en-IN",
              publisher: { "@id": `${url}/#organization` },
            },
            {
              "@type": "FAQPage",
              mainEntity: FAQS.map((f) => ({
                "@type": "Question",
                name: f.q,
                acceptedAnswer: { "@type": "Answer", text: f.a },
              })),
            },
          ],
        }}
      />
      <Hero />
      {/* Nothing is shown while loading (no layout shift): the section appears only if members opted in. */}
      <Suspense fallback={null}>
        <RecentlyJoined />
      </Suspense>
      <HowItWorks />
      <WhyUs />
      {/* Only real stories, once couples share them. */}
      <Suspense fallback={null}>
        <Stories />
      </Suspense>
      <PlansSection>
        <Suspense fallback={<PlanGridSkeleton />}>
          <PlanGrid />
        </Suspense>
      </PlansSection>
      <Communities />
      <Faq />
      <ClosingCta />
    </>
  );
}

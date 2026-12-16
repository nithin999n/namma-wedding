import type { Metadata } from "next";
import Link from "next/link";
import { ClockIcon, MailIcon, MapPinIcon, PhoneIcon, ShieldAlertIcon } from "lucide-react";
import { PageHero } from "@/components/site/page-hero";
import { PhoneLink } from "@/components/site/contact-links";
import { business, proprietorLine, telHref, udyamLine } from "@/lib/site";

export const metadata: Metadata = {
  title: "Contact us",
  description:
    "Contact the Nammawedding matrimony support team about your profile, membership or payments, or to report a concern.",
  alternates: { canonical: "/contact" },
};

function Item({ icon: Icon, title, children }: { icon: typeof MailIcon; title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-4 rounded-2xl border bg-card p-6">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/8 text-primary">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <div className="space-y-1 text-sm leading-relaxed">
        <h2 className="font-heading text-xl font-semibold">{title}</h2>
        {children}
      </div>
    </div>
  );
}

export default function ContactPage() {
  return (
    <>
      <PageHero
        eyebrow="Contact us"
        title="We are here to help"
        intro="Questions about your profile, membership or a payment? Write or call us and our team will respond within 2 working days."
      />
      <section className="mx-auto grid max-w-5xl gap-5 px-5 py-16 sm:px-8 md:grid-cols-2">
        <Item icon={MailIcon} title="Email">
          <p className="font-medium break-all">{business.supportEmail}</p>
          <p className="text-muted-foreground">Please write from your registered email and include your profile ID (e.g. NW123456).</p>
          <a href={`mailto:${business.supportEmail}`} className="inline-block pt-1 font-medium text-primary hover:underline">
            Send us an email
          </a>
        </Item>
        <Item icon={PhoneIcon} title="Phone">
          <p className="font-medium">{business.phone}</p>
          <p className="text-muted-foreground">For membership and payment questions, during support hours.</p>
          <a href={telHref(business.phone)} className="inline-block pt-1 font-medium text-primary hover:underline">
            Call now
          </a>
        </Item>
        <Item icon={MapPinIcon} title="Office address">
          <p className="font-medium">{business.registeredName}</p>
          <p className="text-muted-foreground">Owned and operated by {proprietorLine}</p>
          <p className="text-muted-foreground">{udyamLine}</p>
          <address className="pt-1 not-italic">
            {business.addressLines.map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
          </address>
          <a
            href={business.mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block pt-1 font-medium text-primary hover:underline"
          >
            Open in Google Maps
          </a>
        </Item>
        <Item icon={ClockIcon} title="Support hours">
          <p>{business.supportHours}</p>
          <p className="text-muted-foreground">Closed on Sundays and public holidays.</p>
        </Item>
        <div className="md:col-span-2">
          <Item icon={ShieldAlertIcon} title="Grievance Officer">
            <p>
              In line with the Information Technology Rules, 2021, complaints about content or a member can be sent to our
              Grievance Officer, <span className="font-medium">{business.grievanceOfficerName}</span>, at{" "}
              <a href={`mailto:${business.grievanceEmail}`} className="font-medium text-primary hover:underline">
                {business.grievanceEmail}
              </a>{" "}
              or <PhoneLink phone={business.grievancePhone} className="font-medium text-primary hover:underline" />. We
              acknowledge complaints within 24 hours and resolve them within 15 days.
            </p>
            <p className="text-muted-foreground">
              To report a profile, use <span className="font-medium text-foreground">Report this profile</span> on the
              profile page, or send us its profile ID (for example NW123456) and what concerns you. See our{" "}
              <Link href="/privacy-policy" className="text-primary underline">Privacy Policy</Link>.
            </p>
          </Item>
        </div>
      </section>
    </>
  );
}

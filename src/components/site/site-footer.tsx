import Link from "next/link";
import { cacheLife } from "next/cache";
import { MailIcon, MapPinIcon, PhoneIcon } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { KasutiPattern } from "@/components/brand/kasuti-pattern";
import { AddressLink, PhoneLink } from "@/components/site/contact-links";
import { business, footerLinks, proprietorLine, site, udyamLine } from "@/lib/site";

function LinkColumn({ title, links }: { title: string; links: ReadonlyArray<{ href: string; label: string }> }) {
  return (
    <div>
      <h2 className="font-body text-xs font-semibold tracking-[0.18em] text-gold uppercase">{title}</h2>
      <ul className="mt-4 space-y-2.5">
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="text-sm text-primary-foreground/80 transition-colors hover:text-gold-soft">
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Cached so the static shell can include it (Cache Components forbids a bare `new Date()` while prerendering). */
async function CopyrightYear() {
  "use cache";
  cacheLife("days");
  return <>{new Date().getFullYear()}</>;
}

export function SiteFooter() {
  return (
    <footer className="relative overflow-hidden bg-maroon-deep text-primary-foreground">
      <KasutiPattern className="absolute inset-0 h-full w-full text-gold opacity-[0.07]" />
      <div className="relative mx-auto max-w-7xl px-5 pt-16 pb-10 sm:px-8">
        <div className="grid gap-12 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div className="max-w-sm space-y-5">
            <Logo variant="stacked" tone="light" height={120} />
            <p className="text-sm leading-relaxed text-primary-foreground/75">
              A matrimony platform made for Kannadiga families — open to all of India. Every profile is reviewed by our
              team before it is published.
            </p>
            <ul className="space-y-2.5 text-sm text-primary-foreground/80">
              <li className="flex gap-2.5">
                <MailIcon className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden="true" />
                <a href={`mailto:${business.supportEmail}`} className="hover:text-gold-soft">
                  {business.supportEmail}
                </a>
              </li>
              <li className="flex gap-2.5">
                <PhoneIcon className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden="true" />
                <PhoneLink className="hover:text-gold-soft" />
              </li>
              <li className="flex gap-2.5">
                <MapPinIcon className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden="true" />
                <AddressLink inline className="hover:text-gold-soft" />
              </li>
            </ul>
          </div>
          <LinkColumn title="Nammawedding" links={footerLinks.company} />
          <LinkColumn title="Policies" links={footerLinks.legal} />
          <LinkColumn title="Your account" links={footerLinks.account} />
        </div>

        <div className="mt-14 flex flex-col gap-3 border-t border-white/10 pt-6 text-xs text-primary-foreground/60 sm:flex-row sm:items-center sm:justify-between">
          <p>
            © <CopyrightYear /> {business.registeredName}, owned and operated by {proprietorLine}. All rights reserved.{" "}
            {site.name} is a matrimony service for people seeking marriage.
            <span className="mt-1 block">{udyamLine}</span>
          </p>
          <p lang="kn" className="font-heading text-sm text-gold-soft">
            ಶುಭ ವಿವಾಹ
          </p>
        </div>
      </div>
    </footer>
  );
}

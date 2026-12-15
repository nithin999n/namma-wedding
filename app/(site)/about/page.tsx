import type { Metadata } from "next";
import Link from "next/link";
import { PageHero } from "@/components/site/page-hero";
import { Reveal } from "@/components/site/reveal";
import { business, proprietorLine, site, udyamLine } from "@/lib/site";

export const metadata: Metadata = {
  title: "About us",
  description:
    "Nammawedding is a Karnataka-rooted matrimony platform helping Kannadiga families find a life partner through email-verified members, active moderation and privacy-first matchmaking.",
  alternates: { canonical: "/about" },
};

const VALUES = [
  { title: "Marriage, with intent", text: "Nammawedding exists for one purpose: helping people and their families find a life partner for marriage." },
  { title: "Safety before growth", text: "Our team monitors profiles and acts quickly on reports, even when that means fewer profiles in search." },
  { title: "Privacy by default", text: "Contact details are never public, and members control who can see their photos." },
  { title: "Respect for tradition", text: "Mother tongue, community, horoscope and family values matter to many families, so they are part of every profile." },
];

export default function AboutPage() {
  return (
    <>
      <PageHero
        eyebrow="About us"
        title="A matrimony platform from Karnataka, for families everywhere"
        intro="ನಮ್ಮ (namma) means “our”. We built Nammawedding to feel like ours: familiar, trustworthy and close to home."
      />
      <section className="mx-auto max-w-3xl px-5 py-16 sm:px-8">
        <div className="nw-prose">
          <p>
            In Karnataka, a marriage has always brought two families together. Parents, elders and relatives take part,
            and the search is built on trust. Large national matrimony sites can feel impersonal, and it is hard to tell
            which profiles are genuine.
          </p>
          <p>
            Nammawedding keeps what families value in the traditional search and adds the convenience of a modern
            platform. Kannada is the default mother tongue. Search covers every district of Karnataka and Kannadiga
            communities across India. Our team monitors profiles and acts quickly on reports.
          </p>
          <h2>What we offer</h2>
          <ul>
            <li>Free registration for brides, grooms and their families</li>
            <li>Detailed profiles covering education, career, family, lifestyle and horoscope</li>
            <li>Recommended matches based on your partner preferences</li>
            <li>Paid memberships that unlock complete profiles, contact details and sending interests</li>
            <li>Support from a team that understands local customs</li>
          </ul>
          <h2>Who runs Nammawedding</h2>
          {/* TODO(client): optionally add a short paragraph about the founder. Owner name is set in src/lib/site.ts. */}
          <p>
            {site.name} is run by <strong>{business.registeredName}</strong>, a sole proprietorship based in Hubballi,
            Karnataka, owned and operated by <strong>{proprietorLine}</strong>. {udyamLine}. Read
            our <Link href="/terms">Terms of Use</Link> and <Link href="/privacy-policy">Privacy Policy</Link>, or{" "}
            <Link href="/contact">get in touch</Link>.
          </p>
        </div>
      </section>
      <section className="bg-secondary/60 py-16">
        <div className="mx-auto grid max-w-6xl gap-5 px-5 sm:grid-cols-2 sm:px-8 lg:grid-cols-4">
          {VALUES.map((v, i) => (
            <Reveal key={v.title} delay={i * 0.08} className="rounded-2xl border bg-card p-6">
              <h3 className="text-xl font-semibold text-primary">{v.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{v.text}</p>
            </Reveal>
          ))}
        </div>
      </section>
    </>
  );
}

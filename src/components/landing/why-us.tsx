import {
  BadgeCheckIcon,
  HandHeartIcon,
  LandmarkIcon,
  LockKeyholeIcon,
  type LucideIcon,
  UsersRoundIcon,
  HeadsetIcon,
} from "lucide-react";
import { SectionHeading } from "@/components/landing/section-heading";
import { RevealGroup, RevealItem } from "@/components/site/reveal";
import { KasutiPattern } from "@/components/brand/kasuti-pattern";

const REASONS: Array<{ icon: LucideIcon; title: string; text: string }> = [
  {
    icon: BadgeCheckIcon,
    title: "Monitored by our team",
    text: "Our team monitors profiles and acts quickly on reports. Fake or misleading profiles are hidden or blocked, and phone numbers and links are kept out of profile text.",
  },
  {
    icon: LockKeyholeIcon,
    title: "Privacy first",
    text: "Your phone number and email are never shown publicly. You decide whether your photos are visible to all members or paid members only.",
  },
  {
    icon: LandmarkIcon,
    title: "Rooted in Karnataka",
    text: "Kannada is the default, and you can search by mother tongue, religion, community and city, from Bidar to Chamarajanagar and across India.",
  },
  {
    icon: UsersRoundIcon,
    title: "Made for families",
    text: "Parents, siblings and relatives can create and manage a profile on behalf of a loved one, just as matches have always been made.",
  },
  {
    icon: HandHeartIcon,
    title: "Report a concern",
    text: "Tap \"Report this profile\" on any profile that seems fake or behaves badly. Our team looks into every report, and the member never knows who reported them.",
  },
  {
    icon: HeadsetIcon,
    title: "Real people to help",
    text: "Questions about your profile or membership? Our support team in Karnataka answers by email and phone.",
  },
];

export function WhyUs() {
  return (
    <section id="why-us" aria-labelledby="why-title" className="relative scroll-mt-20 overflow-hidden bg-secondary py-24 sm:py-28">
      <KasutiPattern className="absolute inset-0 h-full w-full text-primary opacity-[0.05]" />
      <div className="relative mx-auto max-w-7xl px-5 sm:px-8">
        <SectionHeading
          id="why-title"
          eyebrow="Why Nammawedding"
          title="Trust, privacy and tradition, built in"
          intro="Marriage is a decision for life. We built Nammawedding so that families can search with confidence."
        />
        <RevealGroup as="ul" className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {REASONS.map((r) => (
            <RevealItem
              as="li"
              key={r.title}
              className="group relative overflow-hidden rounded-2xl border border-border/70 bg-card p-7 transition-[transform,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-[0_20px_50px_-24px_rgba(122,30,44,0.4)]"
            >
              <span
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-1 origin-left scale-x-0 bg-gradient-to-r from-gold to-primary transition-transform duration-500 group-hover:scale-x-100"
              />
              <span className="flex size-12 items-center justify-center rounded-xl bg-primary/8 text-primary">
                <r.icon className="size-6" aria-hidden="true" />
              </span>
              <h3 className="mt-5 text-2xl font-semibold">{r.title}</h3>
              <p className="mt-2 leading-relaxed text-muted-foreground">{r.text}</p>
            </RevealItem>
          ))}
        </RevealGroup>
      </div>
    </section>
  );
}

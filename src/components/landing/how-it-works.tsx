import { HeartHandshakeIcon, ScrollTextIcon, UserRoundPlusIcon } from "lucide-react";
import { SectionHeading } from "@/components/landing/section-heading";
import { RevealGroup, RevealItem } from "@/components/site/reveal";
import { DrawLine } from "@/components/landing/draw-line";

const STEPS = [
  {
    icon: UserRoundPlusIcon,
    title: "Register for free",
    text: "Sign up yourself, or on behalf of your son, daughter, brother, sister, relative or friend. Verify your email with a one-time code.",
  },
  {
    icon: ScrollTextIcon,
    title: "Create your profile",
    text: "Share your education, family, lifestyle and what you are looking for in a partner. Our team reviews every profile before it goes live.",
  },
  {
    icon: HeartHandshakeIcon,
    title: "Connect with families",
    text: "Browse recommended matches, shortlist the ones you like and send an interest. Take the conversation forward when both sides are ready.",
  },
];

export function HowItWorks() {
  return (
    <section id="how-it-works" aria-labelledby="how-title" className="scroll-mt-20 py-24 sm:py-28">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <SectionHeading
          id="how-title"
          eyebrow="How it works"
          title="Three simple steps towards a lifelong bond"
          intro="Built around how families in Karnataka actually look for a match: carefully, together, and with respect."
        />
        <div className="relative mt-16">
          <DrawLine className="absolute top-10 right-[16%] left-[16%] hidden md:block" />
          <RevealGroup as="ol" className="relative grid gap-10 md:grid-cols-3 md:gap-8">
            {STEPS.map((s, i) => (
              <RevealItem as="li" key={s.title} className="group text-center">
                <div className="relative mx-auto flex size-20 items-center justify-center rounded-full border border-gold/50 bg-card shadow-[0_10px_30px_-12px_rgba(122,30,44,0.35)] transition-transform duration-300 group-hover:-translate-y-1">
                  <s.icon className="size-8 text-primary" aria-hidden="true" />
                  <span className="absolute -top-1 -right-1 flex size-7 items-center justify-center rounded-full bg-gold font-heading text-sm font-semibold text-accent-foreground">
                    {i + 1}
                  </span>
                </div>
                <h3 className="mt-6 text-2xl font-semibold">{s.title}</h3>
                <p className="mx-auto mt-3 max-w-xs leading-relaxed text-muted-foreground">{s.text}</p>
              </RevealItem>
            ))}
          </RevealGroup>
        </div>
      </div>
    </section>
  );
}

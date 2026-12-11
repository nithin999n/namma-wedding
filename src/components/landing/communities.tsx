import { MapPinIcon } from "lucide-react";
import { SectionHeading } from "@/components/landing/section-heading";
import { Reveal } from "@/components/site/reveal";
import { Rangoli } from "@/components/brand/rangoli";

const DISTRICTS = [
  "Bengaluru Urban", "Bengaluru Rural", "Mysuru", "Dharwad", "Belagavi", "Dakshina Kannada", "Udupi", "Kalaburagi", "Ballari",
  "Vijayapura", "Shivamogga", "Davanagere", "Tumakuru", "Hassan", "Mandya", "Chikkamagaluru", "Kodagu",
  "Uttara Kannada", "Haveri", "Gadag", "Bagalkot", "Bidar", "Raichur", "Koppal", "Chitradurga",
  "Chamarajanagar", "Kolar", "Chikkaballapur", "Bengaluru South (Ramanagara)", "Yadgir", "Vijayanagara",
];

const LANGUAGES = ["Kannada", "Tulu", "Konkani", "Kodava", "Beary", "Telugu", "Marathi", "Tamil", "Urdu", "Hindi"];

export function Communities() {
  return (
    <section aria-labelledby="communities-title" className="relative overflow-hidden bg-primary py-24 text-primary-foreground sm:py-28">
      <Rangoli className="nw-spin-slow absolute -top-48 -left-48 size-[34rem] text-gold opacity-15" />
      <div className="relative mx-auto max-w-7xl px-5 sm:px-8">
        <SectionHeading
          id="communities-title"
          tone="light"
          eyebrow="Communities & districts"
          title="From every corner of Karnataka"
          intro="Members from all 31 districts and Kannadiga families across India. Every community and mother tongue is welcome."
        />
        <Reveal className="mt-12">
          <ul className="flex flex-wrap justify-center gap-2.5" aria-label="Karnataka districts">
            {DISTRICTS.map((d) => (
              <li
                key={d}
                className="inline-flex items-center gap-1.5 rounded-full border border-gold/30 bg-white/5 px-4 py-2 text-sm text-primary-foreground/90 transition-colors hover:border-gold hover:bg-white/10"
              >
                <MapPinIcon className="size-3.5 text-gold" aria-hidden="true" />
                {d}
              </li>
            ))}
          </ul>
        </Reveal>
        <Reveal className="mx-auto mt-12 max-w-3xl text-center" delay={0.1}>
          <p className="text-sm font-semibold tracking-[0.18em] text-gold uppercase">Mother tongues</p>
          <p className="mt-3 font-heading text-2xl leading-relaxed text-gold-soft">
            {LANGUAGES.join("  ·  ")}
            <span className="text-primary-foreground/60"> and more</span>
          </p>
        </Reveal>
      </div>
    </section>
  );
}

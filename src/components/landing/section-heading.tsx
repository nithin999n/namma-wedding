import { Reveal } from "@/components/site/reveal";
import { cn } from "@/lib/utils";

export function SectionHeading({
  eyebrow,
  title,
  intro,
  align = "center",
  tone = "dark",
  id,
}: {
  eyebrow: string;
  title: React.ReactNode;
  intro?: React.ReactNode;
  align?: "center" | "left";
  tone?: "dark" | "light";
  id?: string;
}) {
  return (
    <Reveal className={cn("max-w-2xl space-y-4", align === "center" && "mx-auto text-center")}>
      <p className={cn("nw-eyebrow", tone === "light" && "text-gold-soft")}>{eyebrow}</p>
      <h2 id={id} className="text-4xl leading-tight font-semibold text-balance sm:text-5xl">
        {title}
      </h2>
      {intro ? (
        <p className={cn("text-lg leading-relaxed", tone === "light" ? "text-primary-foreground/75" : "text-muted-foreground")}>
          {intro}
        </p>
      ) : null}
    </Reveal>
  );
}

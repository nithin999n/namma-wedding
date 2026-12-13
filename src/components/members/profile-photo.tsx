import { KasutiPattern } from "@/components/brand/kasuti-pattern";
import { cn } from "@/lib/utils";

/**
 * Stand-in until photo upload ships: the member's initial on a Kasuti-patterned panel.
 * Deliberately not a stock photo of a person.
 */
export function ProfilePhoto({ name, className, size = "card" }: { name: string; className?: string; size?: "card" | "large" }) {
  return (
    <div
      className={cn(
        "relative isolate flex aspect-[4/5] items-center justify-center overflow-hidden bg-[linear-gradient(160deg,var(--primary),var(--maroon-deep))]",
        className,
      )}
    >
      <KasutiPattern className="absolute inset-0 -z-10 h-full w-full text-gold opacity-[0.18]" />
      <span
        aria-hidden="true"
        className={cn(
          "flex items-center justify-center rounded-full bg-background/10 font-heading font-semibold text-gold-soft ring-1 ring-gold/40",
          size === "large" ? "size-32 text-7xl" : "size-20 text-5xl",
        )}
      >
        {name.charAt(0).toUpperCase()}
      </span>
      <span className="absolute inset-x-0 bottom-2 text-center text-[0.7rem] font-medium tracking-wide text-primary-foreground/70">
        Photo not added yet
      </span>
    </div>
  );
}

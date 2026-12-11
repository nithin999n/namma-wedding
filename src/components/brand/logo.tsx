import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * Logo files live in public/brand/ (client logo pack + derived files from
 * `npm run brand:assets`). They are pre-sized palette PNGs, so they are served
 * as-is: the optimizer's lossy WebP would soften the thin gold lines.
 */
const ASSETS = {
  /** Icon + wordmark side by side — navbar and app headers. */
  horizontal: { dark: "/brand/logo-horizontal.png", light: "/brand/logo-horizontal-light.png", w: 603, h: 132 },
  /** Original stacked logo — footer, auth brand panel, 404. */
  stacked: { dark: "/brand/logo-stacked.png", light: "/brand/logo-stacked-light.png", w: 401, h: 320 },
  /** Icon only (gold, works on both backgrounds). */
  icon: { dark: "/brand/icon-192.png", light: "/brand/icon-192.png", w: 192, h: 192 },
} as const;

type Tone = "dark" | "light";
type Variant = keyof typeof ASSETS;

const ALT = "Nammawedding";

/** Width that keeps the asset's aspect ratio at the given display height. */
function widthFor(variant: Variant, height: number): number {
  return Math.round((ASSETS[variant].w / ASSETS[variant].h) * height);
}

/** Icon only on phones, full horizontal logo from the `sm` breakpoint (640px). One file is downloaded. */
function ResponsiveLogoImage({ tone, height, eager }: { tone: Tone; height: number; eager: boolean }) {
  const wide = ASSETS.horizontal;
  const width = widthFor("horizontal", height);
  return (
    <picture>
      <source media="(min-width: 640px)" srcSet={wide[tone]} width={width} height={height} />
      <source srcSet={ASSETS.icon[tone]} width={height} height={height} />
      <img
        src={wide[tone]}
        alt={ALT}
        width={width}
        height={height}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        className="block h-auto max-w-none"
        style={{ height, width: "auto" }}
      />
    </picture>
  );
}

export function Logo({
  tone = "dark",
  variant = "horizontal",
  height = 40,
  href = "/",
  eager = false,
  className,
}: {
  /** "light" = ivory wordmark, for maroon/dark backgrounds. */
  tone?: Tone;
  /** "responsive" = icon only below 640px, horizontal above. */
  variant?: Variant | "responsive";
  /** Display height in CSS pixels. */
  height?: number;
  /** Link target; `null` renders the logo without a link. */
  href?: string | null;
  /** Load immediately (above-the-fold headers). */
  eager?: boolean;
  className?: string;
}) {
  const image =
    variant === "responsive" ? (
      <ResponsiveLogoImage tone={tone} height={height} eager={eager} />
    ) : (
      <Image
        src={ASSETS[variant][tone]}
        alt={ALT}
        width={widthFor(variant, height)}
        height={height}
        unoptimized
        loading={eager ? "eager" : "lazy"}
        className="block max-w-none"
      />
    );

  return href ? (
    <Link href={href} className={cn("inline-flex shrink-0 items-center", className)}>
      {image}
    </Link>
  ) : (
    <span className={cn("inline-flex shrink-0 items-center", className)}>{image}</span>
  );
}

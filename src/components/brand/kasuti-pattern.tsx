import { useId } from "react";
import { cn } from "@/lib/utils";

/**
 * Line pattern inspired by Kasuti embroidery (North Karnataka): stepped
 * crosses and diamonds built from short running stitches.
 */
export function KasutiPattern({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg aria-hidden="true" className={cn("pointer-events-none", className)} xmlns="http://www.w3.org/2000/svg">
      <defs>
        <pattern id={id} width="56" height="56" patternUnits="userSpaceOnUse">
          <g fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeDasharray="3 2.5">
            {/* stepped cross */}
            <path d="M28 10v8h8M28 46v-8h-8M10 28h8v-8M46 28h-8v8" />
            <path d="M24 24h8v8h-8z" />
            {/* corner diamonds */}
            <path d="M0 6l6-6M50 0l6 6M56 50l-6 6M6 56l-6-6" />
          </g>
          <circle cx="28" cy="28" r="1.2" fill="currentColor" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}

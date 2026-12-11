import { cn } from "@/lib/utils";

const C = 200; // centre of the 400×400 viewBox
const f = (n: number) => n.toFixed(2);

function polar(r: number, deg: number): [number, number] {
  const a = (deg * Math.PI) / 180;
  return [C + r * Math.cos(a), C + r * Math.sin(a)];
}

/** A ring of `count` petals reaching from radius `r0` to `r1`, `spread` degrees wide. */
function petals(count: number, r0: number, r1: number, spread: number, offset = 0): string {
  let d = "";
  for (let i = 0; i < count; i++) {
    const deg = offset + (360 / count) * i;
    const [x0, y0] = polar(r0, deg);
    const [x1, y1] = polar(r1, deg);
    const mid = r0 + (r1 - r0) * 0.55;
    const [ax, ay] = polar(mid, deg - spread);
    const [bx, by] = polar(mid, deg + spread);
    d += `M${f(x0)} ${f(y0)}Q${f(ax)} ${f(ay)} ${f(x1)} ${f(y1)}Q${f(bx)} ${f(by)} ${f(x0)} ${f(y0)}Z`;
  }
  return d;
}

function dots(count: number, r: number, offset = 0): Array<[number, number]> {
  return Array.from({ length: count }, (_, i) => polar(r, offset + (360 / count) * i));
}

/**
 * Line-art rangoli (kolam) medallion: concentric lotus petals and dot rings.
 * Pure SVG generated on the server, coloured by `currentColor`.
 */
export function Rangoli({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 400 400" aria-hidden="true" className={cn("pointer-events-none", className)}>
      <g fill="none" stroke="currentColor" strokeLinejoin="round">
        <circle cx={C} cy={C} r="14" strokeWidth="1.4" />
        <path d={petals(8, 16, 58, 14)} strokeWidth="1.4" />
        <path d={petals(8, 24, 50, 9, 22.5)} strokeWidth="0.9" />
        <circle cx={C} cy={C} r="66" strokeWidth="0.8" strokeDasharray="2 4" />
        <path d={petals(16, 70, 118, 7)} strokeWidth="1.1" />
        <path d={petals(16, 74, 104, 5, 11.25)} strokeWidth="0.8" />
        <circle cx={C} cy={C} r="126" strokeWidth="0.8" />
        <path d={petals(24, 136, 178, 4.5, 7.5)} strokeWidth="1" />
        <circle cx={C} cy={C} r="188" strokeWidth="0.7" strokeDasharray="1 5" />
      </g>
      <g fill="currentColor">
        {dots(32, 131).map(([x, y], i) => (
          <circle key={`a${i}`} cx={f(x)} cy={f(y)} r="1.6" />
        ))}
        {dots(24, 184, 7.5).map(([x, y], i) => (
          <circle key={`b${i}`} cx={f(x)} cy={f(y)} r="2.2" />
        ))}
        {dots(8, 64, 22.5).map(([x, y], i) => (
          <circle key={`c${i}`} cx={f(x)} cy={f(y)} r="2" />
        ))}
      </g>
    </svg>
  );
}

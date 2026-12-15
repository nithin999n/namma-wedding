/**
 * Sign-ups per day (last 30 days, IST): one series, so one colour (the brand primary), no legend. Thin bars with a
 * 2px gap, 4px rounded tops anchored to the baseline, a recessive baseline and a label only on the busiest day.
 * Each day has a full-height hover target with a tooltip, and the same numbers are available as a table.
 */
const W = 720;
const H = 180;
const TOP = 22;
const BOTTOM = 22;
const GAP = 2;

const dayLabel = (day: string) =>
  new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

export function SignupsChart({ data }: { data: Array<{ day: string; count: number }> }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  const total = data.reduce((n, d) => n + d.count, 0);
  const peak = data.reduce((best, d, i) => (d.count > (data[best]?.count ?? -1) ? i : best), 0);
  const slot = W / data.length;
  const barW = Math.max(2, slot - GAP);
  const plotH = H - TOP - BOTTOM;
  const r = Math.min(4, barW / 2);

  return (
    <figure className="rounded-2xl border bg-card p-5 sm:p-6">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-lg font-semibold">New sign-ups per day</span>
        <span className="text-sm text-muted-foreground">
          Last {data.length} days · <span className="font-semibold text-foreground">{total}</span> in total
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-4 h-auto w-full" role="img" aria-label={`Bar chart of new sign-ups per day, ${total} in the last ${data.length} days. The table below has the numbers.`}>
        {data.map((d, i) => {
          const h = (d.count / max) * plotH;
          const x = i * slot + GAP / 2;
          const y = TOP + plotH - h;
          return (
            <g key={d.day} className="group">
              {/* Full-height hit target, bigger than the bar. */}
              <rect x={i * slot} y={TOP} width={slot} height={plotH} fill="transparent">
                <title>{`${dayLabel(d.day)}: ${d.count} sign-up${d.count === 1 ? "" : "s"}`}</title>
              </rect>
              {d.count > 0 ? (
                <path
                  d={`M${x},${TOP + plotH} V${y + r} Q${x},${y} ${x + r},${y} H${x + barW - r} Q${x + barW},${y} ${x + barW},${y + r} V${TOP + plotH} Z`}
                  className="pointer-events-none fill-primary transition-opacity group-hover:opacity-75"
                />
              ) : null}
              {i === peak && d.count > 0 ? (
                <text x={x + barW / 2} y={y - 6} textAnchor="middle" className="fill-foreground text-[11px] font-semibold">
                  {d.count}
                </text>
              ) : null}
            </g>
          );
        })}
        <line x1={0} x2={W} y1={TOP + plotH + 0.5} y2={TOP + plotH + 0.5} className="stroke-border" strokeWidth={1} />
        <text x={0} y={H - 4} className="fill-muted-foreground text-[11px]">{data[0] ? dayLabel(data[0].day) : ""}</text>
        <text x={W} y={H - 4} textAnchor="end" className="fill-muted-foreground text-[11px]">Today</text>
      </svg>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-semibold text-primary">Show as a table</summary>
        <table className="mt-2 w-full max-w-sm text-left">
          <thead>
            <tr className="border-b">
              <th scope="col" className="py-1.5 font-semibold">Day</th>
              <th scope="col" className="py-1.5 text-right font-semibold">Sign-ups</th>
            </tr>
          </thead>
          <tbody>
            {[...data].reverse().map((d) => (
              <tr key={d.day} className="border-b last:border-0">
                <td className="py-1">{dayLabel(d.day)}</td>
                <td className="py-1 text-right tabular-nums">{d.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

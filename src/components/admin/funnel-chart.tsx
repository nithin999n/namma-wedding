import { nf } from "@/components/admin/bits";
import type { FunnelStep } from "@/server/services/admin.service";

/**
 * How far members get, from registering to paying. One measure, so one colour (the brand primary): the length and
 * the number beside each bar carry the meaning, so it also reads as a plain list.
 */
export function FunnelChart({ steps }: { steps: FunnelStep[] }) {
  const top = steps[0]?.count ?? 0;
  const pct = (n: number) => (top ? Math.round((n / top) * 100) : 0);
  return (
    <figure className="rounded-2xl border bg-card p-5 sm:p-6">
      <figcaption>
        <span className="text-lg font-semibold">From sign-up to paid</span>
        <span className="block text-sm text-muted-foreground">All members so far. Paid counts real payments only.</span>
      </figcaption>
      <ol className="mt-5 space-y-4">
        {steps.map((s, i) => {
          const before = steps[i - 1];
          return (
            <li key={s.key} title={before ? `${pct(s.count)}% of everyone who registered` : undefined}>
              <p className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-medium">{s.label}</span>
                <span>
                  <span className="font-semibold tabular-nums">{nf.format(s.count)}</span>
                  {before ? <span className="ml-1.5 text-muted-foreground tabular-nums">{pct(s.count)}%</span> : null}
                </span>
              </p>
              <span className="mt-1.5 block h-3 rounded-r bg-muted" aria-hidden="true">
                <span className="block h-full rounded-r bg-primary" style={{ width: `${s.count ? Math.max(1, pct(s.count)) : 0}%` }} />
              </span>
            </li>
          );
        })}
      </ol>
    </figure>
  );
}

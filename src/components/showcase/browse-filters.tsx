import { SearchIcon } from "lucide-react";
import { RELIGIONS } from "@/lib/validation/profile";
import type { ShowcaseFilters } from "@/lib/validation/showcase";

const selectCls =
  "h-11 w-full rounded-lg border border-input bg-background select-chevron bg-[length:16px] bg-[right_0.75rem_center] pr-9 pl-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40";
const labelCls = "mb-1.5 block text-xs font-semibold tracking-wide text-muted-foreground uppercase";

/** Public /browse filters. A plain GET form, so it works without JavaScript. */
export function BrowseFilters({ f, cities }: { f: ShowcaseFilters; cities: string[] }) {
  return (
    <form method="get" action="/browse" className="grid gap-4 rounded-2xl border border-gold/40 bg-card p-5 sm:grid-cols-2 lg:grid-cols-[1.3fr_1fr_1fr_auto] lg:items-end">
      <fieldset>
        <legend className={labelCls}>I am</legend>
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { label: "Male", value: "FEMALE" },
              { label: "Female", value: "MALE" },
              { label: "Either", value: "" },
            ] as const
          ).map((o) => (
            <label
              key={o.label}
              className="flex h-11 cursor-pointer items-center justify-center rounded-lg border border-input text-sm font-semibold transition-colors has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/40"
            >
              <input type="radio" name="lookingFor" value={o.value} defaultChecked={(f.lookingFor ?? "") === o.value} className="sr-only" />
              {o.label}
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor="browse-religion" className={labelCls}>Religion</label>
        <select id="browse-religion" name="religion" defaultValue={f.religion ?? ""} className={selectCls}>
          <option value="">Any religion</option>
          {RELIGIONS.map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="browse-city" className={labelCls}>City</label>
        <select id="browse-city" name="city" defaultValue={f.city ?? ""} className={selectCls}>
          <option value="">Any city</option>
          {/* Keep a city from the home page search even if nobody there has opted in yet. */}
          {[...new Set([...(f.city ? [f.city] : []), ...cities])].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
      <button
        type="submit"
        className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground transition-colors hover:bg-maroon-deep focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none sm:col-span-2 lg:col-span-1"
      >
        <SearchIcon className="size-4" aria-hidden="true" /> Show profiles
      </button>
    </form>
  );
}

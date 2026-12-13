import Link from "next/link";
import { SearchIcon, SlidersHorizontalIcon } from "lucide-react";
import { LABELS, MARITAL_STATUSES, RELIGIONS } from "@/lib/validation/profile";
import { SEARCH_AGE_MAX, SEARCH_AGE_MIN, type SearchFilters as Filters } from "@/lib/validation/search";

const AGES = Array.from({ length: SEARCH_AGE_MAX - SEARCH_AGE_MIN + 1 }, (_, i) => SEARCH_AGE_MIN + i);

const selectCls =
  "h-11 w-full rounded-lg border border-input bg-background select-chevron bg-[length:16px] bg-[right_0.75rem_center] pr-9 pl-3 text-base text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 md:text-sm";

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {label}
      </label>
      {children}
    </div>
  );
}

function Select({ id, name, value, any, options }: { id: string; name: string; value: string | number | undefined; any: string; options: ReadonlyArray<readonly [string, string]> }) {
  return (
    <select id={id} name={name} defaultValue={value === undefined ? "" : String(value)} className={selectCls}>
      <option value="">{any}</option>
      {options.map(([v, label]) => (
        <option key={v} value={v}>
          {label}
        </option>
      ))}
    </select>
  );
}

/** GET form for /search: works without JavaScript, and the URL can be shared or bookmarked. */
export function SearchFilters({ f, cities, educations }: { f: Filters; cities: string[]; educations: string[] }) {
  const active = [f.religion, f.city, f.education, f.maritalStatus, f.ageMin, f.ageMax].filter((v) => v !== undefined).length;
  const ages = AGES.map((a) => [String(a), `${a} years`] as const);
  return (
    <form method="get" action="/search" className="rounded-2xl border bg-card p-4 sm:p-5">
      <p className="mb-4 flex items-center gap-2 text-sm font-semibold">
        <SlidersHorizontalIcon className="size-4 text-primary" aria-hidden="true" />
        Filters{active ? <span className="rounded-full bg-gold/20 px-2 py-0.5 text-xs">{active} on</span> : null}
      </p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <Field id="f-age-min" label="Age from">
          <Select id="f-age-min" name="ageMin" value={f.ageMin} any="Any" options={ages} />
        </Field>
        <Field id="f-age-max" label="Age to">
          <Select id="f-age-max" name="ageMax" value={f.ageMax} any="Any" options={ages} />
        </Field>
        <Field id="f-religion" label="Religion">
          <Select id="f-religion" name="religion" value={f.religion} any="Any religion" options={RELIGIONS.map((r) => [r, r] as const)} />
        </Field>
        <Field id="f-marital" label="Marital status">
          <Select
            id="f-marital"
            name="maritalStatus"
            value={f.maritalStatus}
            any="Any"
            options={MARITAL_STATUSES.map((m) => [m, LABELS.maritalStatus[m]] as const)}
          />
        </Field>
        <Field id="f-city" label="City">
          <Select id="f-city" name="city" value={f.city} any="Any city" options={cities.map((c) => [c, c] as const)} />
        </Field>
        <Field id="f-education" label="Education">
          <Select id="f-education" name="education" value={f.education} any="Any" options={educations.map((e) => [e, e] as const)} />
        </Field>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="submit"
          className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground transition-colors hover:bg-maroon-deep focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <SearchIcon className="size-4" aria-hidden="true" /> Search
        </button>
        {active ? (
          <Link href="/search" className="text-sm font-semibold text-primary hover:underline">
            Clear filters
          </Link>
        ) : null}
      </div>
    </form>
  );
}

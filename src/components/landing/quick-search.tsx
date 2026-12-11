import { SearchIcon } from "lucide-react";

const AGES = Array.from({ length: 43 }, (_, i) => 18 + i); // 18–60
const TONGUES = ["Kannada", "Tulu", "Konkani", "Kodava", "Telugu", "Marathi", "Tamil", "Hindi", "Urdu", "Malayalam"];
const CITIES = [
  "Bengaluru", "Mysuru", "Hubballi-Dharwad", "Mangaluru", "Belagavi", "Kalaburagi", "Davanagere", "Ballari",
  "Shivamogga", "Udupi", "Tumakuru", "Vijayapura", "Hassan", "Anywhere in India",
];

const selectCls =
  "h-11 w-full appearance-none rounded-lg border border-input bg-background bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%23790f28%22 stroke-width=%222%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[length:16px] bg-[right_0.75rem_center] bg-no-repeat pr-9 pl-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40";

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

/**
 * Hero quick search. A plain GET form (no client JS). Viewing matches needs a
 * free account, so it leads to registration with the choices kept in the URL.
 * TODO(dev): point `action` at /search once member search ships (Phase 4).
 */
export function QuickSearch() {
  return (
    <form
      action="/register"
      method="get"
      className="rounded-2xl border border-gold/40 bg-card/95 p-5 text-card-foreground shadow-[0_30px_80px_-30px_rgba(42,26,20,0.6)] backdrop-blur sm:p-6"
    >
      <p className="font-heading text-2xl font-semibold text-primary">Begin your search</p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <fieldset className="col-span-2">
          <legend className="mb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            I&apos;m looking for a
          </legend>
          <div className="grid grid-cols-2 gap-2">
            {[
              { value: "bride", label: "Bride" },
              { value: "groom", label: "Groom" },
            ].map((o, i) => (
              <label
                key={o.value}
                className="flex h-11 cursor-pointer items-center justify-center rounded-lg border border-input text-sm font-semibold transition-colors has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/40"
              >
                <input type="radio" name="lookingFor" value={o.value} defaultChecked={i === 0} className="sr-only" />
                {o.label}
              </label>
            ))}
          </div>
        </fieldset>
        <Field id="qs-age-min" label="Age from">
          <select id="qs-age-min" name="ageMin" defaultValue="21" className={selectCls}>
            {AGES.map((a) => (
              <option key={a} value={a}>{a} years</option>
            ))}
          </select>
        </Field>
        <Field id="qs-age-max" label="Age to">
          <select id="qs-age-max" name="ageMax" defaultValue="30" className={selectCls}>
            {AGES.map((a) => (
              <option key={a} value={a}>{a} years</option>
            ))}
          </select>
        </Field>
        <Field id="qs-tongue" label="Mother tongue">
          <select id="qs-tongue" name="motherTongue" defaultValue="Kannada" className={selectCls}>
            {TONGUES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </Field>
        <Field id="qs-city" label="City">
          <select id="qs-city" name="city" defaultValue="Bengaluru" className={selectCls}>
            {CITIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
      </div>
      <button
        type="submit"
        className="group mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground transition-colors hover:bg-maroon-deep focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <SearchIcon className="size-4 transition-transform group-hover:scale-110" aria-hidden="true" />
        Find matches
      </button>
      <p className="mt-3 text-center text-xs text-muted-foreground">
        Free registration · Every profile reviewed by our team
      </p>
    </form>
  );
}

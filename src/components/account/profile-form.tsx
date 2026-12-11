"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon, InfoIcon, SaveIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { SubmitReviewButton } from "@/components/account/submit-review-button";
import { apiRequest } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import {
  ABOUT_ME_MIN,
  DIETS,
  FAMILY_TYPES,
  FAMILY_VALUES,
  HABITS,
  INCOME_RANGES,
  KARNATAKA_DISTRICTS,
  LABELS,
  MANGLIK,
  MARITAL_STATUSES,
  MOTHER_TONGUES,
  NAKSHATRAS,
  PHOTO_VISIBILITY,
  RASHIS,
  RELIGIONS,
  STATES,
} from "@/lib/validation/profile";

type Marital = (typeof MARITAL_STATUSES)[number];

/** Form state: every input holds a string ("" = not filled in); the API turns them into numbers / nulls. */
export interface ProfileFormValues {
  firstName: string; lastName: string; heightCm: string; maritalStatus: string; motherTongue: string;
  religion: string; caste: string; subCaste: string; gothra: string;
  country: string; state: string; city: string;
  highestEducation: string; educationField: string; occupation: string; employer: string; annualIncome: string;
  fatherOccupation: string; motherOccupation: string; brothers: string; brothersMarried: string; sisters: string;
  sistersMarried: string; familyType: string; familyValues: string;
  diet: string; smoking: string; drinking: string;
  rashi: string; nakshatra: string; manglik: string; timeOfBirth: string; placeOfBirth: string;
  aboutMe: string; photoVisibility: string;
  partner: {
    ageMin: string; ageMax: string; heightMinCm: string; heightMaxCm: string; maritalStatuses: Marital[];
    religions: string; castes: string; educations: string; locations: string; notes: string;
  };
}

type Status = "DRAFT" | "PENDING_REVIEW" | "APPROVED" | "REJECTED";

interface SaveResult {
  status: Status;
  completeness: { percent: number; ready: boolean } | null;
}

const fieldCls =
  "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground/70 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 aria-invalid:border-destructive";
const selectCls = `${fieldCls} appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%23790f28%22 stroke-width=%222%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[length:16px] bg-[right_0.75rem_center] bg-no-repeat pr-9`;

/** 4′6″ … 7′0″ in whole inches, stored as centimetres. */
const HEIGHTS = Array.from({ length: 31 }, (_, i) => {
  const inches = 54 + i;
  return { cm: Math.round(inches * 2.54), label: `${Math.floor(inches / 12)}′${inches % 12}″ (${Math.round(inches * 2.54)} cm)` };
});
const AGES = Array.from({ length: 53 }, (_, i) => 18 + i);
const EDUCATION_SUGGESTIONS = [
  "B.E. / B.Tech", "M.E. / M.Tech", "MBBS", "MD / MS", "BDS", "B.Com", "M.Com", "CA", "B.Sc", "M.Sc", "BCA", "MCA",
  "BBA", "MBA", "B.A.", "M.A.", "LLB", "B.Pharm", "Diploma", "PhD", "PUC / 12th",
];

const SECTIONS = [
  { id: "basic", label: "Basic details" },
  { id: "location", label: "Location" },
  { id: "career", label: "Education & career" },
  { id: "family", label: "Family" },
  { id: "lifestyle", label: "Lifestyle" },
  { id: "horoscope", label: "Horoscope" },
  { id: "about", label: "About me" },
  { id: "partner", label: "Partner preferences" },
] as const;

function Field({
  label, name, error, hint, className, children,
}: { label: string; name: string; error?: string; hint?: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={name} className="text-sm font-medium text-foreground/90">{label}</label>
      {children}
      {error ? (
        <p id={`${name}-error`} className="text-xs font-medium text-destructive">{error}</p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

function Card({ id, title, intro, children }: { id: string; title: string; intro?: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-24 rounded-2xl border bg-card p-6 sm:p-8">
      <h2 id={`${id}-title`} className="text-2xl font-semibold">{title}</h2>
      {intro ? <p className="mt-1 text-sm text-muted-foreground">{intro}</p> : null}
      <div className="mt-6 grid gap-5 sm:grid-cols-2">{children}</div>
    </section>
  );
}

export function ProfileForm({
  initial,
  status: initialStatus,
  ready: initialReady,
  readOnly,
}: {
  initial: ProfileFormValues;
  status: Status;
  /** Every required section is complete (from the server). */
  ready: boolean;
  /** Shown above the form: gender, date of birth, profile ID (changed via support only). */
  readOnly: { gender: string; dob: string; profileCode: string };
}) {
  const router = useRouter();
  const [v, setV] = useState<ProfileFormValues>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<Status>(initialStatus);
  const [ready, setReady] = useState(initialReady);
  const [dirty, setDirty] = useState(false);

  const set = <K extends keyof ProfileFormValues>(key: K, value: ProfileFormValues[K]) => {
    setV((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  };
  const setP = <K extends keyof ProfileFormValues["partner"]>(key: K, value: ProfileFormValues["partner"][K]) => {
    setV((prev) => ({ ...prev, partner: { ...prev.partner, [key]: value } }));
    setDirty(true);
  };
  const err = (name: string) => errors[name];
  const aria = (name: string) => ({ id: name, name, "aria-invalid": err(name) ? true : undefined, "aria-describedby": err(name) ? `${name}-error` : undefined });

  const text = (
    name: keyof ProfileFormValues,
    label: string,
    opts: { placeholder?: string; list?: string; hint?: string; className?: string; numeric?: boolean } = {},
  ) => (
    <Field label={label} name={name} error={err(name)} hint={opts.hint} className={opts.className}>
      <input
        {...aria(name)}
        className={fieldCls}
        value={v[name] as string}
        placeholder={opts.placeholder}
        list={opts.list}
        inputMode={opts.numeric ? "numeric" : undefined}
        onChange={(e) => set(name, e.target.value)}
      />
    </Field>
  );

  const select = (
    name: keyof ProfileFormValues,
    label: string,
    options: ReadonlyArray<{ value: string; label: string }>,
    opts: { className?: string; placeholder?: string } = {},
  ) => (
    <Field label={label} name={name} error={err(name)} className={opts.className}>
      <select {...aria(name)} className={selectCls} value={v[name] as string} onChange={(e) => set(name, e.target.value)}>
        <option value="">{opts.placeholder ?? "Select"}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </Field>
  );

  const opts = <T extends string>(values: readonly T[], labels?: Record<T, string>) =>
    values.map((value) => ({ value, label: labels ? labels[value] : value }));

  async function save() {
    setSaving(true);
    setErrors({});
    const res = await apiRequest<SaveResult>("/me/profile", { method: "PATCH", body: v });
    setSaving(false);
    if (!res.success) {
      setErrors(res.error.fields ?? {});
      toast.error(res.error.message);
      const first = Object.keys(res.error.fields ?? {})[0];
      if (first) document.getElementById(first)?.focus();
      return;
    }
    setDirty(false);
    if (res.data.status === "PENDING_REVIEW" && status === "APPROVED") {
      toast.success("Saved. Your changes will be reviewed by our team before they go live.");
    } else {
      toast.success("Your profile is saved.");
    }
    setStatus(res.data.status);
    setReady(res.data.completeness?.ready ?? false);
    router.refresh();
  }

  const canSubmit = !dirty && ready && (status === "DRAFT" || status === "REJECTED");
  const districtList = v.state === "Karnataka" ? "nw-districts" : undefined;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="grid gap-8 lg:grid-cols-[13rem_minmax(0,1fr)]"
      noValidate
    >
      <nav aria-label="Profile sections" className="hidden lg:block">
        <ul className="sticky top-24 space-y-1 border-l">
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`} className="-ml-px block border-l-2 border-transparent py-1.5 pl-4 text-sm text-foreground/70 transition-colors hover:border-gold hover:text-primary">
                {s.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <div className="space-y-6">
        {status === "APPROVED" ? (
          <p className="flex gap-3 rounded-2xl border border-gold/50 bg-gold/10 p-4 text-sm">
            <InfoIcon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
            Your profile is live. If you save changes, our team reviews them again before they appear in search.
          </p>
        ) : null}

        <Card id="basic" title="Basic details">
          <div className="rounded-xl bg-secondary/60 p-4 text-sm sm:col-span-2">
            <span className="font-semibold">{readOnly.profileCode}</span> · {readOnly.gender} · Born {readOnly.dob}
            <span className="block text-xs text-muted-foreground">To change gender or date of birth, please contact support.</span>
          </div>
          {text("firstName", "First name")}
          {text("lastName", "Last name", { hint: "Shown only to paid members." })}
          {select("heightCm", "Height", HEIGHTS.map((h) => ({ value: String(h.cm), label: h.label })))}
          {select("maritalStatus", "Marital status", opts(MARITAL_STATUSES, LABELS.maritalStatus))}
          {select("motherTongue", "Mother tongue", opts(MOTHER_TONGUES))}
          {select("religion", "Religion", opts(RELIGIONS))}
          {text("caste", "Caste", { hint: "Optional" })}
          {text("subCaste", "Sub-caste", { hint: "Optional" })}
          {text("gothra", "Gothra", { hint: "Optional" })}
        </Card>

        <Card id="location" title="Location" intro="Where you live now.">
          {select("state", "State", opts(STATES))}
          {text("city", "City / district", { list: districtList, placeholder: v.state === "Karnataka" ? "e.g. Dharwad" : "e.g. Pune" })}
          {text("country", "Country")}
        </Card>

        <Card id="career" title="Education & career">
          {text("highestEducation", "Highest education", { list: "nw-education", placeholder: "e.g. B.E. / B.Tech" })}
          {text("educationField", "Field of study", { placeholder: "e.g. Computer Science", hint: "Optional" })}
          {text("occupation", "Occupation", { placeholder: "e.g. Software engineer" })}
          {text("employer", "Employer", { placeholder: "Company or organisation", hint: "Optional. Shown only to paid members." })}
          {select("annualIncome", "Annual income", opts(INCOME_RANGES, LABELS.annualIncome))}
        </Card>

        <Card id="family" title="Family" intro="Family details are shown only to paid members.">
          {text("fatherOccupation", "Father's occupation", { placeholder: "e.g. Retired teacher" })}
          {text("motherOccupation", "Mother's occupation", { placeholder: "e.g. Homemaker" })}
          {text("brothers", "Brothers", { numeric: true, placeholder: "0" })}
          {text("brothersMarried", "of whom married", { numeric: true, placeholder: "0" })}
          {text("sisters", "Sisters", { numeric: true, placeholder: "0" })}
          {text("sistersMarried", "of whom married", { numeric: true, placeholder: "0" })}
          {select("familyType", "Family type", opts(FAMILY_TYPES, LABELS.familyType))}
          {select("familyValues", "Family values", opts(FAMILY_VALUES, LABELS.familyValues))}
        </Card>

        <Card id="lifestyle" title="Lifestyle">
          {select("diet", "Diet", opts(DIETS, LABELS.diet))}
          {select("smoking", "Smoking", opts(HABITS, LABELS.habit))}
          {select("drinking", "Drinking", opts(HABITS, LABELS.habit))}
        </Card>

        <Card id="horoscope" title="Horoscope" intro="Optional. Shown only to paid members.">
          {select("rashi", "Rashi", opts(RASHIS))}
          {select("nakshatra", "Nakshatra", opts(NAKSHATRAS))}
          {select("manglik", "Manglik", opts(MANGLIK, LABELS.manglik))}
          <Field label="Time of birth" name="timeOfBirth" error={err("timeOfBirth")}>
            <input {...aria("timeOfBirth")} type="time" className={fieldCls} value={v.timeOfBirth} onChange={(e) => set("timeOfBirth", e.target.value)} />
          </Field>
          {text("placeOfBirth", "Place of birth")}
        </Card>

        <section id="about" aria-labelledby="about-title" className="scroll-mt-24 rounded-2xl border bg-card p-6 sm:p-8">
          <h2 id="about-title" className="text-2xl font-semibold">About me</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            A few warm lines about yourself, your family and what you value. At least {ABOUT_ME_MIN} characters. Please do not
            include phone numbers or email addresses.
          </p>
          <textarea
            {...aria("aboutMe")}
            rows={6}
            maxLength={2000}
            className={cn(fieldCls, "mt-5 h-auto py-3 leading-relaxed")}
            value={v.aboutMe}
            onChange={(e) => set("aboutMe", e.target.value)}
          />
          <div className="mt-1.5 flex justify-between text-xs">
            <span className="font-medium text-destructive">{err("aboutMe")}</span>
            <span className={v.aboutMe.trim().length >= ABOUT_ME_MIN ? "text-primary" : "text-muted-foreground"}>
              {v.aboutMe.trim().length} / 2000
            </span>
          </div>
          <div className="mt-6 max-w-sm">
            {select("photoVisibility", "Who can see my photos", opts(PHOTO_VISIBILITY, LABELS.photoVisibility), { placeholder: "Choose" })}
          </div>
        </section>

        <section id="partner" aria-labelledby="partner-title" className="scroll-mt-24 rounded-2xl border bg-card p-6 sm:p-8">
          <h2 id="partner-title" className="text-2xl font-semibold">Partner preferences</h2>
          <p className="mt-1 text-sm text-muted-foreground">Used for your recommended matches. Separate several values with commas.</p>
          <div className="mt-6 grid gap-5 sm:grid-cols-2">
            {(["ageMin", "ageMax"] as const).map((k) => (
              <Field key={k} label={k === "ageMin" ? "Age from" : "Age to"} name={`partner.${k}`} error={err(`partner.${k}`)}>
                <select {...aria(`partner.${k}`)} className={selectCls} value={v.partner[k]} onChange={(e) => setP(k, e.target.value)}>
                  <option value="">Select</option>
                  {AGES.map((a) => (
                    <option key={a} value={a}>{a} years</option>
                  ))}
                </select>
              </Field>
            ))}
            {(["heightMinCm", "heightMaxCm"] as const).map((k) => (
              <Field key={k} label={k === "heightMinCm" ? "Height from" : "Height to"} name={`partner.${k}`} error={err(`partner.${k}`)}>
                <select {...aria(`partner.${k}`)} className={selectCls} value={v.partner[k]} onChange={(e) => setP(k, e.target.value)}>
                  <option value="">Any</option>
                  {HEIGHTS.map((h) => (
                    <option key={h.cm} value={h.cm}>{h.label}</option>
                  ))}
                </select>
              </Field>
            ))}
            <fieldset className="space-y-2 sm:col-span-2">
              <legend className="text-sm font-medium text-foreground/90">Marital status</legend>
              <div className="flex flex-wrap gap-2">
                {MARITAL_STATUSES.map((m) => {
                  const on = v.partner.maritalStatuses.includes(m);
                  return (
                    <label
                      key={m}
                      className={cn(
                        "inline-flex cursor-pointer items-center gap-2 rounded-full border px-3.5 py-2 text-sm transition-colors has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/40",
                        on ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:border-gold",
                      )}
                    >
                      <input
                        type="checkbox"
                        className="sr-only"
                        checked={on}
                        onChange={() =>
                          setP("maritalStatuses", on ? v.partner.maritalStatuses.filter((x) => x !== m) : [...v.partner.maritalStatuses, m])
                        }
                      />
                      {on ? <CheckIcon className="size-3.5" aria-hidden="true" /> : null}
                      {LABELS.maritalStatus[m]}
                    </label>
                  );
                })}
              </div>
            </fieldset>
            {(
              [
                ["religions", "Religion", "e.g. Hindu, Jain"],
                ["castes", "Caste", "Any, or e.g. Lingayat, Brahmin"],
                ["educations", "Education", "e.g. Graduate, Engineer"],
                ["locations", "Location", "e.g. Bengaluru, Hubballi, Pune"],
              ] as const
            ).map(([k, label, ph]) => (
              <Field key={k} label={label} name={`partner.${k}`} error={err(`partner.${k}`)}>
                <input {...aria(`partner.${k}`)} className={fieldCls} placeholder={ph} value={v.partner[k]} onChange={(e) => setP(k, e.target.value)} />
              </Field>
            ))}
            <Field label="Anything else" name="partner.notes" error={err("partner.notes")} className="sm:col-span-2">
              <textarea
                {...aria("partner.notes")}
                rows={3}
                maxLength={1000}
                className={cn(fieldCls, "h-auto py-3")}
                value={v.partner.notes}
                onChange={(e) => setP("notes", e.target.value)}
              />
            </Field>
          </div>
        </section>

        {/* Sticky action bar; sits above the phone tab bar. */}
        <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card/95 p-4 shadow-[0_-12px_40px_-24px_rgba(42,26,20,0.5)] backdrop-blur md:bottom-4">
          <p className="text-sm text-muted-foreground">
            {dirty ? "You have unsaved changes." : canSubmit ? "Everything is filled in. Send it for review." : "All changes saved."}
          </p>
          <div className="flex flex-wrap gap-2">
            {canSubmit ? <SubmitReviewButton variant="gold" /> : null}
            <Button type="submit" disabled={saving} variant={canSubmit ? "outline" : "default"} className="h-11 rounded-full px-6">
              <SaveIcon className="size-4" aria-hidden="true" />
              {saving ? "Saving…" : "Save profile"}
            </Button>
          </div>
        </div>
      </div>

      <datalist id="nw-districts">
        {KARNATAKA_DISTRICTS.map((d) => (
          <option key={d} value={d} />
        ))}
      </datalist>
      <datalist id="nw-education">
        {EDUCATION_SUGGESTIONS.map((d) => (
          <option key={d} value={d} />
        ))}
      </datalist>
    </form>
  );
}

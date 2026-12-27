import { formatDate } from "@/components/account/bits";
import { cmToFeet } from "@/lib/profile-format";
import { LABELS } from "@/lib/validation/profile";
import { PROFILE_CREATED_FOR_LABELS } from "@/lib/validation/auth";
import type { MyProfile } from "@/server/services/profile.service";

type Value = string | number | null | undefined;

const range = (a: Value, b: Value) => (a || b ? `${a ?? "any"} to ${b ?? "any"}` : null);
const siblings = (n: number | null, married: number | null) => (n === null ? null : `${n}${married ? ` (${married} married)` : ""}`);

function Group({ title, rows }: { title: string; rows: ReadonlyArray<readonly [string, Value]> }) {
  return (
    <section className="rounded-2xl border bg-card p-6">
      <h3 className="text-xl font-semibold">{title}</h3>
      <dl className="mt-3 divide-y text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4 py-2.5">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium break-words whitespace-pre-line">{value === null || value === undefined || value === "" ? "—" : value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Everything the member filled in. Admin area only; opening it is recorded in the action log. `narrow`: one column. */
export function FullProfile({ p, title = "Full details", narrow = false }: { p: MyProfile; title?: string; narrow?: boolean }) {
  const w = p.partner;
  const id = `full-${p.profileCode}`;
  return (
    <section aria-labelledby={id} className="space-y-4">
      <div>
        <h2 id={id} className="text-2xl font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">Everything this member filled in. Private: every opening of this page is recorded in the action log.</p>
      </div>
      <div className={narrow ? "grid gap-4" : "grid gap-6 lg:grid-cols-2"}>
        <Group
          title="Basic"
          rows={[
            ["Full name", `${p.firstName} ${p.lastName}`],
            ["Profile for", PROFILE_CREATED_FOR_LABELS[p.profileCreatedFor]],
            ["Gender", p.gender === "FEMALE" ? "Female" : "Male"],
            ["Date of birth", formatDate(p.dateOfBirth.toISOString())],
            ["Height", p.heightCm ? cmToFeet(p.heightCm) : null],
            ["Marital status", p.maritalStatus && LABELS.maritalStatus[p.maritalStatus]],
            ["Mother tongue", p.motherTongue],
            ["Religion", p.religion],
            ["Caste", p.caste],
            ["Sub-caste", p.subCaste],
            ["Gothra", p.gothra],
          ]}
        />
        <Group
          title="Location, education and career"
          rows={[
            ["City / district", p.city],
            ["State", p.state],
            ["Country", p.country],
            ["Highest education", p.highestEducation],
            ["Field", p.educationField],
            ["Occupation", p.occupation],
            ["Employer", p.employer],
            ["Annual income", p.annualIncome && LABELS.annualIncome[p.annualIncome]],
          ]}
        />
        <Group
          title="Family and lifestyle"
          rows={[
            ["Father's occupation", p.fatherOccupation],
            ["Mother's occupation", p.motherOccupation],
            ["Brothers", siblings(p.brothers, p.brothersMarried)],
            ["Sisters", siblings(p.sisters, p.sistersMarried)],
            ["Family type", p.familyType && LABELS.familyType[p.familyType]],
            ["Family values", p.familyValues && LABELS.familyValues[p.familyValues]],
            ["Diet", p.diet && LABELS.diet[p.diet]],
            ["Smoking", p.smoking && LABELS.habit[p.smoking]],
            ["Drinking", p.drinking && LABELS.habit[p.drinking]],
          ]}
        />
        <Group
          title="Horoscope"
          rows={[
            ["Rashi", p.rashi],
            ["Nakshatra", p.nakshatra],
            ["Manglik", p.manglik && LABELS.manglik[p.manglik]],
            ["Time of birth", p.timeOfBirth],
            ["Place of birth", p.placeOfBirth],
          ]}
        />
        <Group title="About" rows={[["About me", p.aboutMe], ["Photos shown to", LABELS.photoVisibility[p.photoVisibility]]]} />
        <Group
          title="Looking for"
          rows={[
            ["Age", range(w.ageMin, w.ageMax)],
            ["Height", range(w.heightMinCm && cmToFeet(w.heightMinCm), w.heightMaxCm && cmToFeet(w.heightMaxCm))],
            ["Marital status", w.maritalStatuses.map((m) => LABELS.maritalStatus[m]).join(", ")],
            ["Religion", w.religions.join(", ")],
            ["Caste", w.castes.join(", ")],
            ["Education", w.educations.join(", ")],
            ["Location", w.locations.join(", ")],
            ["Notes", w.notes],
          ]}
        />
      </div>
    </section>
  );
}

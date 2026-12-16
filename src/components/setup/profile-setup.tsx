"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckCircle2Icon,
  CheckIcon,
  Loader2Icon,
  PencilIcon,
  SendIcon,
  ShieldCheckIcon,
  WandSparklesIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Logo } from "@/components/brand/logo";
import { apiPost, apiRequest } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { intentSearchPath } from "@/lib/browse-intent";
import { AGES, EDUCATION_SUGGESTIONS, HEIGHTS, type ProfileFormValues } from "@/lib/profile-form-values";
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
import {
  ChoiceChips,
  Counter,
  Field,
  MultiChips,
  TextWithPicks,
  describedBy,
  inputCls,
  opts,
  selectCls,
} from "./fields";
import {
  STEPS,
  draftAboutMe,
  firstIncompleteStep,
  relationWord,
  stepErrors,
  stepForField,
  stepIndex,
  type StepId,
} from "./steps";

type Errors = Record<string, string>;

const OCCUPATION_PICKS = [
  "Software professional", "Engineer", "Doctor", "Teacher / Lecturer", "Government employee", "Private company job",
  "Business", "Farmer / Agriculture", "Not working",
];
const PARENT_PICKS = ["Business", "Farmer / Agriculture", "Government employee", "Private job", "Retired", "Homemaker", "Passed away"];
const EDUCATION_PICKS = ["B.E. / B.Tech", "MBBS", "B.Com", "B.Sc", "BCA", "MBA", "Diploma", "PUC / 12th"];
const PARTNER_LOCATION_PICKS = ["Anywhere in Karnataka", "Bengaluru", "Hubballi-Dharwad", "Mysuru", "Belagavi", "Anywhere in India"];

/** Splits / joins the comma lists the API stores for partner preferences. */
const splitList = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

function ageFrom(dobIso: string): number {
  const dob = new Date(dobIso);
  const now = new Date();
  let age = now.getFullYear() - dob.getFullYear();
  const m = now.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < dob.getDate())) age--;
  return age;
}

export function ProfileSetup({
  initial,
  initialStep,
  person,
}: {
  initial: ProfileFormValues;
  initialStep: StepId;
  person: { gender: "MALE" | "FEMALE"; dateOfBirth: string; createdFor: string; profileCode: string };
}) {
  const router = useRouter();
  const [v, setV] = useState<ProfileFormValues>(() => {
    const start = withDefaults(initial);
    return initialStep === "partner" ? withPartnerDefaults(start, person.gender, ageFrom(person.dateOfBirth)) : start;
  });
  const [step, setStep] = useState<StepId>(initialStep);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(() => JSON.stringify(withDefaults(initial)) !== JSON.stringify(initial));
  const [consentTrue, setConsentTrue] = useState(false);
  const [consentShow, setConsentShow] = useState(false);
  // Optional and off by default: a public preview for visitors, and a clear (not blurred) photo in it.
  const [showInPreview, setShowInPreview] = useState(false);
  const [showPhotoToVisitors, setShowPhotoToVisitors] = useState(false);
  const [done, setDone] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  const idx = stepIndex(step);
  const def = STEPS[idx];
  const rel = relationWord(person.createdFor);
  const ownAge = ageFrom(person.dateOfBirth);

  // Keep the step in the URL (refresh resumes here), move focus to the new heading, start at the top.
  useEffect(() => {
    window.history.replaceState(null, "", `?step=${step}`);
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    window.scrollTo({ top: 0 });
    headingRef.current?.focus({ preventScroll: true });
  }, [step]);


  const set = <K extends keyof ProfileFormValues>(key: K, value: ProfileFormValues[K]) => {
    setV((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
    if (errors[key]) setErrors((e) => withoutKey(e, key));
  };
  const setP = <K extends keyof ProfileFormValues["partner"]>(key: K, value: ProfileFormValues["partner"][K]) => {
    setV((prev) => ({ ...prev, partner: { ...prev.partner, [key]: value } }));
    setDirty(true);
    const k = `partner.${key}`;
    if (errors[k]) setErrors((e) => withoutKey(e, k));
  };

  function go(to: StepId) {
    if (to === "partner" && !v.partner.ageMin && !v.partner.ageMax) {
      setV((prev) => withPartnerDefaults(prev, person.gender, ownAge));
      setDirty(true);
    }
    setDirection(stepIndex(to) >= idx ? 1 : -1);
    setErrors({});
    setStep(to);
  }

  /** Saves everything typed so far. Returns false (and shows the problem) if the server refuses. */
  async function save(): Promise<boolean> {
    if (!dirty) return true;
    setSaving(true);
    const res = await apiRequest<{ status: string }>("/me/profile", { method: "PATCH", body: v });
    setSaving(false);
    if (!res.success) {
      const fields = res.error.fields ?? {};
      const first = Object.keys(fields)[0];
      if (first) {
        const target = stepForField(first);
        if (target !== step) go(target);
        setErrors(fields);
      }
      toast.error(res.error.message);
      return false;
    }
    setDirty(false);
    return true;
  }

  function focusFirstError(e: Errors) {
    const first = Object.keys(e)[0];
    if (!first) return;
    requestAnimationFrame(() => {
      const el = document.getElementById(first);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.focus({ preventScroll: true });
    });
  }

  async function next() {
    const e = stepErrors(step, v);
    if (Object.keys(e).length) {
      setErrors(e);
      focusFirstError(e);
      return;
    }
    if (!(await save())) return;
    go(STEPS[idx + 1].id);
  }

  async function saveAndExit() {
    if (await save()) {
      toast.success("Saved. You can continue any time from your account.");
      router.push("/account");
      router.refresh();
    }
  }

  async function submit() {
    if (!consentTrue || !consentShow) {
      setErrors({ consent: "Please tick both boxes to continue" });
      focusFirstError({ consent: "x" });
      return;
    }
    const missing = firstIncompleteStep(v);
    if (missing !== "review") {
      toast.error("A few details are still missing.");
      go(missing);
      setErrors(stepErrors(missing, v));
      return;
    }
    if (!(await save())) return;
    setSaving(true);
    const res = await apiPost("/me/profile/publish", {
      consent: true,
      showInPreview,
      showPhotoToVisitors: showInPreview && showPhotoToVisitors,
    });
    setSaving(false);
    if (!res.success) {
      toast.error(res.error.message);
      return;
    }
    setDone(true);
    window.scrollTo({ top: 0 });
  }

  const err = (k: string) => errors[k];
  const isLast = step === "review";

  if (done) return <Published firstName={v.firstName} />;

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      {/* Top bar: logo, step counter, save & exit, progress */}
      <header className="sticky top-0 z-40 border-b bg-background/92 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-2xl items-center justify-between gap-3 px-4 sm:h-16 sm:px-6">
          <Logo variant="responsive" height={34} href={null} eager />
          <p className="text-sm font-medium text-muted-foreground tabular-nums" aria-live="polite">
            Step {idx + 1} of {STEPS.length}
          </p>
          <button
            type="button"
            onClick={() => void saveAndExit()}
            disabled={saving}
            className="rounded-full px-3 py-2 text-sm font-semibold text-primary transition-colors hover:bg-muted disabled:opacity-50"
          >
            Save &amp; exit
          </button>
        </div>
        <div className="h-1 w-full bg-muted" aria-hidden="true">
          <motion.div
            className="h-full origin-left bg-gradient-to-r from-primary to-gold"
            initial={false}
            animate={{ scaleX: (idx + 1) / STEPS.length }}
            transition={{ type: "spring", stiffness: 140, damping: 24 }}
          />
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pt-6 pb-36 sm:px-6 sm:pt-10">
        <AnimatePresence mode="wait" custom={direction} initial={false}>
          <motion.section
            key={step}
            custom={direction}
            initial={{ opacity: 0, x: direction * 32 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: direction * -32 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            aria-labelledby="step-title"
          >
            <div className="mb-7 flex items-start gap-4">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-gold/15 text-primary">
                <def.icon className="size-6" aria-hidden="true" />
              </span>
              <div>
                <h1 id="step-title" ref={headingRef} tabIndex={-1} className="font-heading text-[1.7rem] leading-tight font-semibold outline-none sm:text-3xl">
                  {def.title}
                </h1>
                <p className="mt-1.5 text-[0.95rem] text-muted-foreground">{def.intro}</p>
              </div>
            </div>

            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                void (isLast ? submit() : next());
              }}
              id="setup-form"
              className="space-y-7"
            >
              {step === "basic" ? (
                <>
                  <Field label="Height" name="heightCm" error={err("heightCm")}>
                    <select {...describedBy("heightCm", err("heightCm"))} className={selectCls} value={v.heightCm} onChange={(e) => set("heightCm", e.target.value)}>
                      <option value="">Select height</option>
                      {HEIGHTS.map((h) => (
                        <option key={h.cm} value={h.cm}>{h.label}</option>
                      ))}
                    </select>
                  </Field>
                  <Field as="fieldset" label="Marital status" name="maritalStatus" error={err("maritalStatus")}>
                    <ChoiceChips name="maritalStatus" options={opts(MARITAL_STATUSES, LABELS.maritalStatus)} value={v.maritalStatus} onChange={(x) => set("maritalStatus", x)} error={err("maritalStatus")} />
                  </Field>
                  <Field as="fieldset" label="Mother tongue" name="motherTongue" error={err("motherTongue")}>
                    <ChoiceChips name="motherTongue" options={opts(MOTHER_TONGUES)} value={v.motherTongue} onChange={(x) => set("motherTongue", x)} error={err("motherTongue")} />
                  </Field>
                  <Field as="fieldset" label="Religion" name="religion" error={err("religion")}>
                    <ChoiceChips name="religion" options={opts(RELIGIONS)} value={v.religion} onChange={(x) => set("religion", x)} error={err("religion")} />
                  </Field>
                  <div className="grid gap-5 sm:grid-cols-2">
                    <Field label="Caste" name="caste" optional>
                      <input {...describedBy("caste")} className={inputCls} value={v.caste} maxLength={80} placeholder="e.g. Lingayat" onChange={(e) => set("caste", e.target.value)} />
                    </Field>
                    <Field label="Sub-caste" name="subCaste" optional>
                      <input {...describedBy("subCaste")} className={inputCls} value={v.subCaste} maxLength={80} onChange={(e) => set("subCaste", e.target.value)} />
                    </Field>
                    <Field label="Gothra" name="gothra" optional>
                      <input {...describedBy("gothra")} className={inputCls} value={v.gothra} maxLength={80} onChange={(e) => set("gothra", e.target.value)} />
                    </Field>
                  </div>
                </>
              ) : null}

              {step === "location" ? (
                <>
                  <Field label="State" name="state" error={err("state")}>
                    <select
                      {...describedBy("state", err("state"))}
                      className={selectCls}
                      value={v.state}
                      onChange={(e) => {
                        const s = e.target.value;
                        setV((prev) => ({ ...prev, state: s, city: "", country: s === "Outside India" ? "" : "India" }));
                        setDirty(true);
                        setErrors({});
                      }}
                    >
                      <option value="">Select state</option>
                      {STATES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </Field>
                  {v.state === "Karnataka" ? (
                    <Field label="District" name="city" error={err("city")}>
                      <select {...describedBy("city", err("city"))} className={selectCls} value={v.city} onChange={(e) => set("city", e.target.value)}>
                        <option value="">Select district</option>
                        {KARNATAKA_DISTRICTS.map((d) => (
                          <option key={d} value={d}>{d}</option>
                        ))}
                      </select>
                    </Field>
                  ) : v.state ? (
                    <>
                      {v.state === "Outside India" ? (
                        <Field label="Country" name="country" error={err("country")}>
                          <input {...describedBy("country", err("country"))} className={inputCls} value={v.country} maxLength={60} placeholder="e.g. United States" onChange={(e) => set("country", e.target.value)} />
                        </Field>
                      ) : null}
                      <Field label="City" name="city" error={err("city")}>
                        <input {...describedBy("city", err("city"))} className={inputCls} value={v.city} maxLength={80} placeholder="e.g. Pune" onChange={(e) => set("city", e.target.value)} />
                      </Field>
                    </>
                  ) : null}
                </>
              ) : null}

              {step === "career" ? (
                <>
                  <Field label="Highest education" name="highestEducation" error={err("highestEducation")}>
                    <TextWithPicks name="highestEducation" value={v.highestEducation} onChange={(x) => set("highestEducation", x)} picks={EDUCATION_PICKS} list="nw-education" placeholder="Type or tap one below" error={err("highestEducation")} />
                  </Field>
                  <Field label="Occupation" name="occupation" error={err("occupation")}>
                    <TextWithPicks name="occupation" value={v.occupation} onChange={(x) => set("occupation", x)} picks={OCCUPATION_PICKS} placeholder="Type or tap one below" error={err("occupation")} />
                  </Field>
                  <Field label="Annual income" name="annualIncome" error={err("annualIncome")}>
                    <select {...describedBy("annualIncome", err("annualIncome"))} className={selectCls} value={v.annualIncome} onChange={(e) => set("annualIncome", e.target.value)}>
                      <option value="">Select income</option>
                      {INCOME_RANGES.map((r) => (
                        <option key={r} value={r}>{LABELS.annualIncome[r]}</option>
                      ))}
                    </select>
                  </Field>
                  <div className="grid gap-5 sm:grid-cols-2">
                    <Field label="Field of study" name="educationField" optional>
                      <input {...describedBy("educationField")} className={inputCls} value={v.educationField} maxLength={80} placeholder="e.g. Computer Science" onChange={(e) => set("educationField", e.target.value)} />
                    </Field>
                    <Field label="Employer" name="employer" optional hint="Shown only to paid members.">
                      <input {...describedBy("employer")} className={inputCls} value={v.employer} maxLength={120} placeholder="Company name" onChange={(e) => set("employer", e.target.value)} />
                    </Field>
                  </div>
                </>
              ) : null}

              {step === "family" ? (
                <>
                  <Field label="Father's occupation" name="fatherOccupation" error={err("fatherOccupation")}>
                    <TextWithPicks name="fatherOccupation" value={v.fatherOccupation} onChange={(x) => set("fatherOccupation", x)} picks={PARENT_PICKS} placeholder="Type or tap one below" error={err("fatherOccupation")} />
                  </Field>
                  <Field label="Mother's occupation" name="motherOccupation" error={err("motherOccupation")}>
                    <TextWithPicks name="motherOccupation" value={v.motherOccupation} onChange={(x) => set("motherOccupation", x)} picks={PARENT_PICKS} placeholder="Type or tap one below" error={err("motherOccupation")} />
                  </Field>
                  <Field as="fieldset" label="Family type" name="familyType" error={err("familyType")}>
                    <ChoiceChips name="familyType" columns={3} options={opts(FAMILY_TYPES, { JOINT: "Joint", NUCLEAR: "Nuclear", OTHER: "Other" })} value={v.familyType} onChange={(x) => set("familyType", x)} error={err("familyType")} />
                  </Field>
                  <Field as="fieldset" label="Family values" name="familyValues" optional>
                    <ChoiceChips name="familyValues" columns={3} options={opts(FAMILY_VALUES, LABELS.familyValues)} value={v.familyValues} onChange={(x) => set("familyValues", x)} />
                  </Field>
                  <div className="grid grid-cols-2 gap-5 rounded-2xl border bg-card p-4 sm:p-5">
                    <Field as="fieldset" label="Brothers" name="brothers" optional>
                      <Counter name="brothers" label="brothers" value={v.brothers} onChange={(x) => set("brothers", x)} />
                    </Field>
                    <Field as="fieldset" label="Sisters" name="sisters" optional>
                      <Counter name="sisters" label="sisters" value={v.sisters} onChange={(x) => set("sisters", x)} />
                    </Field>
                    {Number(v.brothers) > 0 ? (
                      <Field as="fieldset" label="Brothers married" name="brothersMarried" error={err("brothersMarried")}>
                        <Counter name="brothersMarried" label="married brothers" max={Number(v.brothers)} value={v.brothersMarried} onChange={(x) => set("brothersMarried", x)} />
                      </Field>
                    ) : null}
                    {Number(v.sisters) > 0 ? (
                      <Field as="fieldset" label="Sisters married" name="sistersMarried" error={err("sistersMarried")} className="col-start-2">
                        <Counter name="sistersMarried" label="married sisters" max={Number(v.sisters)} value={v.sistersMarried} onChange={(x) => set("sistersMarried", x)} />
                      </Field>
                    ) : null}
                  </div>
                </>
              ) : null}

              {step === "lifestyle" ? (
                <>
                  <Field as="fieldset" label="Diet" name="diet" error={err("diet")}>
                    <ChoiceChips name="diet" options={opts(DIETS, LABELS.diet)} value={v.diet} onChange={(x) => set("diet", x)} error={err("diet")} />
                  </Field>
                  <Field as="fieldset" label="Smoking" name="smoking" error={err("smoking")}>
                    <ChoiceChips name="smoking" columns={3} options={opts(HABITS, LABELS.habit)} value={v.smoking} onChange={(x) => set("smoking", x)} error={err("smoking")} />
                  </Field>
                  <Field as="fieldset" label="Drinking" name="drinking" error={err("drinking")}>
                    <ChoiceChips name="drinking" columns={3} options={opts(HABITS, LABELS.habit)} value={v.drinking} onChange={(x) => set("drinking", x)} error={err("drinking")} />
                  </Field>
                </>
              ) : null}

              {step === "horoscope" ? (
                <>
                  <div className="grid gap-5 sm:grid-cols-2">
                    <Field label="Rashi" name="rashi" optional>
                      <select {...describedBy("rashi")} className={selectCls} value={v.rashi} onChange={(e) => set("rashi", e.target.value)}>
                        <option value="">Select</option>
                        {RASHIS.map((r) => (
                          <option key={r} value={r}>{r}</option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Nakshatra" name="nakshatra" optional>
                      <select {...describedBy("nakshatra")} className={selectCls} value={v.nakshatra} onChange={(e) => set("nakshatra", e.target.value)}>
                        <option value="">Select</option>
                        {NAKSHATRAS.map((r) => (
                          <option key={r} value={r}>{r}</option>
                        ))}
                      </select>
                    </Field>
                  </div>
                  <Field as="fieldset" label="Manglik" name="manglik" optional>
                    <ChoiceChips name="manglik" options={opts(MANGLIK, LABELS.manglik)} value={v.manglik} onChange={(x) => set("manglik", x)} />
                  </Field>
                  <div className="grid gap-5 sm:grid-cols-2">
                    <Field label="Time of birth" name="timeOfBirth" optional error={err("timeOfBirth")}>
                      <input {...describedBy("timeOfBirth", err("timeOfBirth"))} type="time" className={inputCls} value={v.timeOfBirth} onChange={(e) => set("timeOfBirth", e.target.value)} />
                    </Field>
                    <Field label="Place of birth" name="placeOfBirth" optional>
                      <input {...describedBy("placeOfBirth")} className={inputCls} value={v.placeOfBirth} maxLength={80} onChange={(e) => set("placeOfBirth", e.target.value)} />
                    </Field>
                  </div>
                </>
              ) : null}

              {step === "about" ? (
                <>
                  <Field
                    label={rel ? `About your ${rel}` : "About me"}
                    name="aboutMe"
                    error={err("aboutMe")}
                    hint="Please don't include phone numbers or email addresses."
                  >
                    <textarea
                      {...describedBy("aboutMe", err("aboutMe"))}
                      rows={7}
                      maxLength={2000}
                      className={cn(inputCls, "h-auto py-3 leading-relaxed")}
                      value={v.aboutMe}
                      placeholder={rel ? `What is your ${rel} like? What do they enjoy, and what kind of family are you?` : "What are you like? What do you enjoy, and what matters to you in a partner?"}
                      onChange={(e) => set("aboutMe", e.target.value)}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => set("aboutMe", draftAboutMe(v, person.createdFor, person.gender))}
                        className="inline-flex items-center gap-2 rounded-full border border-gold/60 bg-gold/10 px-4 py-2 text-sm font-semibold text-primary transition-colors hover:bg-gold/20"
                      >
                        <WandSparklesIcon className="size-4" aria-hidden="true" />
                        {v.aboutMe.trim() ? "Replace with a starter draft" : "Write a starter draft for me"}
                      </button>
                      <span className={cn("inline-flex items-center gap-1 text-xs tabular-nums", v.aboutMe.trim().length >= ABOUT_ME_MIN ? "font-semibold text-primary" : "text-muted-foreground")}>
                        {v.aboutMe.trim().length >= ABOUT_ME_MIN ? (
                          <>
                            <CheckIcon className="size-3.5" aria-hidden="true" /> Looks good
                          </>
                        ) : (
                          `${v.aboutMe.trim().length} / ${ABOUT_ME_MIN} characters`
                        )}
                      </span>
                    </div>
                  </Field>
                  <Field
                    label="Mobile number"
                    name="phone"
                    optional
                    error={err("phone")}
                    hint="Shown only to paid members who unlock your contact details. Never shown publicly."
                  >
                    <input
                      {...describedBy("phone", err("phone"))}
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      className={inputCls}
                      value={v.phone}
                      placeholder="98765 43210"
                      maxLength={20}
                      onChange={(e) => set("phone", e.target.value)}
                    />
                  </Field>
                  <Field as="fieldset" label="Who can see the photos" name="photoVisibility" hint="You can change this any time.">
                    <ChoiceChips name="photoVisibility" columns={2} options={opts(PHOTO_VISIBILITY, { ALL_MEMBERS: "All members", PAID_MEMBERS: "Paid members only" })} value={v.photoVisibility} onChange={(x) => set("photoVisibility", x)} />
                  </Field>
                </>
              ) : null}

              {step === "partner" ? (
                <>
                  <fieldset className="space-y-2">
                    <legend className="text-[0.95rem] font-semibold">Age</legend>
                    <div className="flex items-center gap-3">
                      <select aria-label="Age from" {...describedBy("partner.ageMin", err("partner.ageMin"))} className={selectCls} value={v.partner.ageMin} onChange={(e) => setP("ageMin", e.target.value)}>
                        <option value="">From</option>
                        {AGES.map((a) => (
                          <option key={a} value={a}>{a} yrs</option>
                        ))}
                      </select>
                      <span className="text-sm text-muted-foreground">to</span>
                      <select aria-label="Age to" {...describedBy("partner.ageMax", err("partner.ageMax"))} className={selectCls} value={v.partner.ageMax} onChange={(e) => setP("ageMax", e.target.value)}>
                        <option value="">To</option>
                        {AGES.map((a) => (
                          <option key={a} value={a}>{a} yrs</option>
                        ))}
                      </select>
                    </div>
                    {err("partner.ageMin") || err("partner.ageMax") ? (
                      <p id={err("partner.ageMin") ? "partner.ageMin-error" : "partner.ageMax-error"} className="text-sm font-medium text-destructive">
                        {err("partner.ageMin") ?? err("partner.ageMax")}
                      </p>
                    ) : null}
                  </fieldset>
                  <fieldset className="space-y-2">
                    <legend className="flex items-baseline gap-2 text-[0.95rem] font-semibold">
                      Height <span className="text-xs font-normal text-muted-foreground">Optional</span>
                    </legend>
                    <div className="flex items-center gap-3">
                      <select aria-label="Height from" {...describedBy("partner.heightMinCm", err("partner.heightMinCm"))} className={selectCls} value={v.partner.heightMinCm} onChange={(e) => setP("heightMinCm", e.target.value)}>
                        <option value="">Any</option>
                        {HEIGHTS.map((h) => (
                          <option key={h.cm} value={h.cm}>{h.short}</option>
                        ))}
                      </select>
                      <span className="text-sm text-muted-foreground">to</span>
                      <select aria-label="Height to" {...describedBy("partner.heightMaxCm", err("partner.heightMaxCm"))} className={selectCls} value={v.partner.heightMaxCm} onChange={(e) => setP("heightMaxCm", e.target.value)}>
                        <option value="">Any</option>
                        {HEIGHTS.map((h) => (
                          <option key={h.cm} value={h.cm}>{h.short}</option>
                        ))}
                      </select>
                    </div>
                    {err("partner.heightMaxCm") ? <p id="partner.heightMaxCm-error" className="text-sm font-medium text-destructive">{err("partner.heightMaxCm")}</p> : null}
                  </fieldset>
                  <Field as="fieldset" label="Marital status" name="partner.maritalStatuses" optional>
                    <MultiChips name="partner.maritalStatuses" options={opts(MARITAL_STATUSES, LABELS.maritalStatus)} values={v.partner.maritalStatuses} onChange={(x) => setP("maritalStatuses", x as ProfileFormValues["partner"]["maritalStatuses"])} />
                  </Field>
                  <Field as="fieldset" label="Religion" name="partner.religions" optional>
                    <MultiChips name="partner.religions" options={opts(RELIGIONS)} values={splitList(v.partner.religions)} onChange={(x) => setP("religions", x.join(", "))} />
                  </Field>
                  <Field as="fieldset" label="Location" name="partner.locations" optional hint="Tap to add, or type places separated by commas.">
                    <MultiChips name="partner.locations" options={PARTNER_LOCATION_PICKS.map((p) => ({ value: p, label: p }))} values={splitList(v.partner.locations)} onChange={(x) => {
                      const typed = splitList(v.partner.locations).filter((p) => !PARTNER_LOCATION_PICKS.includes(p));
                      setP("locations", [...x, ...typed.filter((t) => !x.includes(t))].join(", "));
                    }} />
                    <input aria-label="Locations" className={inputCls} value={v.partner.locations} maxLength={400} placeholder="e.g. Bengaluru, Pune" onChange={(e) => setP("locations", e.target.value)} />
                  </Field>
                  <div className="grid gap-5 sm:grid-cols-2">
                    <Field label="Caste" name="partner.castes" optional hint="Leave blank for any.">
                      <input {...describedBy("partner.castes")} className={inputCls} value={v.partner.castes} maxLength={400} placeholder="e.g. Lingayat, Brahmin" onChange={(e) => setP("castes", e.target.value)} />
                    </Field>
                    <Field label="Education" name="partner.educations" optional>
                      <input {...describedBy("partner.educations")} className={inputCls} value={v.partner.educations} maxLength={400} placeholder="e.g. Graduate, Engineer" onChange={(e) => setP("educations", e.target.value)} />
                    </Field>
                  </div>
                </>
              ) : null}

              {step === "review" ? (
                <Review v={v} goTo={go} rel={rel} person={person}>
                  <fieldset
                    id="consent"
                    tabIndex={-1}
                    aria-describedby={err("consent") ? "consent-error" : undefined}
                    className={cn("space-y-3 rounded-2xl border-2 bg-card p-4 outline-none sm:p-5", err("consent") ? "border-destructive/60" : "border-gold/50")}
                  >
                    <legend className="flex items-center gap-2 px-1 text-[0.95rem] font-semibold">
                      <ShieldCheckIcon className="size-5 text-primary" aria-hidden="true" /> Your consent
                    </legend>
                    <ConsentBox checked={consentTrue} onChange={(c) => { setConsentTrue(c); setErrors({}); }}>
                      {rel
                        ? `The details are true, and I am creating this profile for my ${rel} with their knowledge and consent.`
                        : "The details I have given are true, and I am creating this profile for myself."}
                    </ConsentBox>
                    <ConsentBox checked={consentShow} onChange={(c) => { setConsentShow(c); setErrors({}); }}>
                      I agree that Nammawedding may show this profile to registered members to find matches, as explained in the{" "}
                      <Link href="/privacy-policy" target="_blank" className="font-semibold text-primary underline underline-offset-2">Privacy Policy</Link> and{" "}
                      <Link href="/terms" target="_blank" className="font-semibold text-primary underline underline-offset-2">Terms</Link>. Phone and email are never shown publicly.
                    </ConsentBox>
                    {err("consent") ? <p id="consent-error" className="text-sm font-medium text-destructive">{err("consent")}</p> : null}
                  </fieldset>
                  <fieldset className="mt-4 space-y-2 rounded-2xl border bg-card p-4 sm:p-5">
                    <legend className="px-1 text-[0.95rem] font-semibold">Public preview (optional)</legend>
                    <ConsentBox checked={showInPreview} onChange={setShowInPreview}>
                      Show a preview of my profile to visitors to help me find matches faster (first name, age, city,
                      religion, occupation).
                    </ConsentBox>
                    {showInPreview ? (
                      <div className="pl-8">
                        <ConsentBox checked={showPhotoToVisitors} onChange={setShowPhotoToVisitors}>
                          Show my photo clearly to visitors. Otherwise it stays blurred until they register.
                        </ConsentBox>
                      </div>
                    ) : null}
                    <p className="px-2 text-xs text-muted-foreground">
                      Visitors never see your last name, birth date, family, income or contact details. You can turn
                      this off any time in My profile.
                    </p>
                  </fieldset>
                </Review>
              ) : null}
            </form>

          </motion.section>
        </AnimatePresence>
      </main>

      {/* Action bar, fixed to the bottom so the next button is always under the thumb. */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-12px_30px_-18px_rgba(42,26,20,0.35)] backdrop-blur-md">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-3 sm:px-6">
          {idx > 0 ? (
            <button
              type="button"
              onClick={() => go(STEPS[idx - 1].id)}
              disabled={saving}
              aria-label="Back"
              className="flex size-12 shrink-0 items-center justify-center rounded-full border bg-card text-foreground transition-colors hover:border-gold disabled:opacity-50"
            >
              <ArrowLeftIcon className="size-5" aria-hidden="true" />
            </button>
          ) : null}
          <button
            type="submit"
            form="setup-form"
            disabled={saving}
            className={cn(
              "flex h-12 flex-1 items-center justify-center gap-2 rounded-full text-base font-semibold shadow-[0_10px_24px_-12px_rgba(121,15,40,0.9)] transition-[background-color,transform] active:scale-[0.98] disabled:opacity-70 motion-reduce:active:scale-100",
              isLast ? "bg-gold text-accent-foreground hover:bg-gold-soft" : "bg-primary text-primary-foreground hover:bg-primary/90",
            )}
          >
            {saving ? (
              <>
                <Loader2Icon className="size-5 animate-spin" aria-hidden="true" /> Saving…
              </>
            ) : isLast ? (
              <>
                <SendIcon className="size-5" aria-hidden="true" /> Publish my profile
              </>
            ) : (
              <>
                {def.optional && !hasAny(v, ["rashi", "nakshatra", "manglik", "timeOfBirth", "placeOfBirth"]) ? "Skip" : "Continue"}
                <ArrowRightIcon className="size-5" aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      </div>

      <datalist id="nw-education">
        {EDUCATION_SUGGESTIONS.map((d) => (
          <option key={d} value={d} />
        ))}
      </datalist>
    </div>
  );
}

function withoutKey(e: Errors, key: string): Errors {
  const copy = { ...e };
  delete copy[key];
  return copy;
}

function hasAny(v: ProfileFormValues, keys: Array<keyof ProfileFormValues>): boolean {
  return keys.some((k) => typeof v[k] === "string" && (v[k] as string).trim() !== "");
}

/** Partner step, first visit: an age range suggested from the member's own age, and their own religion. */
function withPartnerDefaults(v: ProfileFormValues, gender: "MALE" | "FEMALE", ownAge: number): ProfileFormValues {
  if (v.partner.ageMin || v.partner.ageMax) return v;
  // Brides must be 18+ and grooms 21+ (Indian marriage law).
  const [min, max] = gender === "MALE" ? [Math.max(18, ownAge - 5), Math.max(18, ownAge)] : [Math.max(21, ownAge), Math.max(21, ownAge + 6)];
  return {
    ...v,
    partner: { ...v.partner, ageMin: String(min), ageMax: String(Math.min(70, max)), religions: v.partner.religions || v.religion },
  };
}

/** Sensible starting values so most people only confirm instead of typing. */
function withDefaults(v: ProfileFormValues): ProfileFormValues {
  return {
    ...v,
    motherTongue: v.motherTongue || "Kannada",
    state: v.state || "Karnataka",
    country: v.country || "India",
    photoVisibility: v.photoVisibility || "ALL_MEMBERS",
  };
}

function ConsentBox({ checked, onChange, children }: { checked: boolean; onChange: (c: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex cursor-pointer gap-3 rounded-xl p-2 text-sm leading-relaxed transition-colors hover:bg-muted/60">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 size-5 shrink-0 cursor-pointer accent-[var(--primary)]"
      />
      <span>{children}</span>
    </label>
  );
}

function Review({
  v,
  goTo,
  rel,
  person,
  children,
}: {
  v: ProfileFormValues;
  goTo: (s: StepId) => void;
  rel: string | null;
  person: { gender: "MALE" | "FEMALE"; dateOfBirth: string; profileCode: string };
  children: React.ReactNode;
}) {
  const label = <K extends keyof typeof LABELS>(group: K, value: string): string =>
    value ? ((LABELS[group] as Record<string, string>)[value] ?? value) : "";
  const height = HEIGHTS.find((h) => String(h.cm) === v.heightCm)?.short ?? "";
  const join = (...parts: string[]) => parts.filter(Boolean).join(" · ");

  const rows: Array<{ step: StepId; title: string; text: string }> = [
    { step: "basic", title: "About", text: join(`${v.firstName} ${v.lastName}`, height, label("maritalStatus", v.maritalStatus), v.motherTongue, v.religion, v.caste) },
    { step: "location", title: "Location", text: join(v.city, v.state === "Outside India" ? v.country : v.state) },
    { step: "career", title: "Education & work", text: join(v.highestEducation, v.occupation, label("annualIncome", v.annualIncome)) },
    { step: "family", title: "Family", text: join(v.fatherOccupation && `Father: ${v.fatherOccupation}`, v.motherOccupation && `Mother: ${v.motherOccupation}`, label("familyType", v.familyType)) },
    { step: "lifestyle", title: "Lifestyle", text: join(label("diet", v.diet), v.smoking && `Smoking: ${label("habit", v.smoking)}`, v.drinking && `Drinking: ${label("habit", v.drinking)}`) },
    { step: "horoscope", title: "Horoscope", text: join(v.rashi, v.nakshatra, v.manglik && `Manglik: ${label("manglik", v.manglik)}`) || "Skipped" },
    { step: "about", title: rel ? `About your ${rel}` : "About me", text: v.aboutMe.length > 140 ? `${v.aboutMe.slice(0, 140).trim()}…` : v.aboutMe },
    { step: "partner", title: "Looking for", text: join(v.partner.ageMin && `${v.partner.ageMin}–${v.partner.ageMax} yrs`, v.partner.religions, v.partner.locations) },
  ];

  return (
    <div className="space-y-6">
      <p className="rounded-2xl bg-secondary/70 p-4 text-sm">
        Profile ID <span className="font-semibold">{person.profileCode}</span>. Your profile goes live as soon as you publish it.
        Our team monitors profiles and acts quickly on reports.
      </p>
      <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
        {rows.map((r) => (
          <li key={r.step}>
            <button
              type="button"
              onClick={() => goTo(r.step)}
              className="group flex w-full items-start gap-3 p-4 text-left transition-colors hover:bg-muted/50"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-semibold tracking-wide text-muted-foreground uppercase">{r.title}</span>
                <span className="mt-0.5 block text-[0.95rem] break-words">{r.text || <em className="text-destructive">Missing</em>}</span>
              </span>
              <PencilIcon className="mt-1 size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" aria-hidden="true" />
              <span className="sr-only">Edit {r.title}</span>
            </button>
          </li>
        ))}
      </ul>
      {children}
    </div>
  );
}

function Published({ firstName }: { firstName: string }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-6 py-16">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-md text-center"
      >
        <motion.span
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 220, damping: 14, delay: 0.1 }}
          className="mx-auto flex size-20 items-center justify-center rounded-full bg-gold/20 text-primary"
        >
          <CheckCircle2Icon className="size-11" aria-hidden="true" />
        </motion.span>
        <h1 className="mt-6 font-heading text-3xl font-semibold" tabIndex={-1}>
          Thank you, {firstName}!
        </h1>
        <p className="mt-3 text-muted-foreground">
          Your profile is live. Members can now find you in search and recommended matches. Add a few photos from your profile
          page to get more responses.
        </p>
        <div className="mt-8 flex flex-col items-center gap-3">
          {/* Starts with the religion / city the visitor chose before registering, if any. */}
          <Link
            href={intentSearchPath()}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-primary px-8 text-base font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            See matches <ArrowRightIcon className="size-5" aria-hidden="true" />
          </Link>
          <Link href="/account" className="text-sm font-semibold text-primary hover:underline">
            Go to my account
          </Link>
        </div>
      </motion.div>
    </main>
  );
}

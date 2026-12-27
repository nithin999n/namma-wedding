"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { EyeOffIcon, GemIcon, ImagePlusIcon, PartyPopperIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiPost, apiRequest } from "@/lib/api-client";
import { ErrorCode, type ApiResponse } from "@/lib/api-types";
import { STORY_CONSENT_TEXT, STORY_MAX } from "@/lib/match-rules";
import { MAX_PHOTO_MB, PHOTO_ACCEPT, photoFileProblem } from "@/lib/photo-rules";
import type { MatchLink, MyMatch } from "@/server/services/match.service";

const LINK_TEXT: Record<MatchLink["state"], (name: string) => string> = {
  NONE: () => "We're getting married!",
  I_CONFIRMED: (n) => `Waiting for ${n} to confirm`,
  THEY_CONFIRMED: (n) => `${n} says you're getting married`,
  ENGAGED: () => "Getting married: our story",
};

/** On an accepted interest: opens the wedding page of this match. */
export function WeddingLink({ match }: { match: MatchLink }) {
  return (
    <Link
      href={`/account/wedding/${match.id}`}
      className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-full border border-gold/60 bg-gold/10 px-3 py-1.5 text-center text-sm font-semibold text-primary transition-colors hover:bg-gold/20"
    >
      <GemIcon className="size-4 shrink-0" aria-hidden="true" /> {LINK_TEXT[match.state](match.otherName)}
    </Link>
  );
}

const card = "rounded-2xl border bg-card p-5 sm:p-7";

export function Wedding({ initial }: { initial: MyMatch }) {
  const [m, setM] = useState(initial);
  // Fresh data from the server (opened again, or refreshed) replaces it, without losing what is being typed below.
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setM(initial);
  }
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const name = m.other.firstName;

  async function send(method: "POST" | "DELETE", done: (next: MyMatch) => string) {
    setPending(true);
    const res = await apiRequest<MyMatch>(`/me/matches/${m.id}/married`, { method });
    setPending(false);
    if (!res.success) return void toast.error(res.error.message);
    setM(res.data);
    toast.success(done(res.data));
    router.refresh();
  }
  const confirm = () => send("POST", (n) => (n.engaged ? "Congratulations to you both!" : `Saved. We asked ${name} to confirm.`));

  let marriage: React.ReactNode;
  if (m.engaged) {
    marriage = <p className="text-foreground/85">You and {name} are getting married. Congratulations from all of us at Nammawedding!</p>;
  } else if (m.iConfirmed && m.otherConfirmed) {
    marriage = <p className="text-foreground/85">If anything has changed, please <Link href="/contact" className="font-semibold text-primary underline underline-offset-2">contact us</Link>.</p>;
  } else if (m.iConfirmed) {
    marriage = (
      <>
        <p className="text-foreground/85">You told us you are getting married. We asked {name} to confirm it.</p>
        <Button type="button" variant="outline" disabled={pending} onClick={() => void send("DELETE", () => "Taken back.")} className="h-11 rounded-full px-6">Take this back</Button>
      </>
    );
  } else {
    marriage = (
      <>
        <p className="text-foreground/85">
          {m.otherConfirmed ? `${name} told us that you are getting married. Is that right?` : `Are you and ${name} getting married? Tell us, and we ask ${name} to confirm.`}
        </p>
        <Button type="button" disabled={pending} onClick={() => void confirm()} className="h-12 rounded-full px-7 text-base">
          <PartyPopperIcon className="size-5" aria-hidden="true" /> {pending ? "Saving…" : "We're getting married!"}
        </Button>
      </>
    );
  }

  return (
    <div className="max-w-2xl space-y-6">
      <section aria-labelledby="wedding-title" className={`${card} space-y-4`}>
        <h2 id="wedding-title" className="text-2xl font-semibold">{m.engaged ? "Congratulations!" : "Getting married?"}</h2>
        {marriage}
      </section>
      {m.engaged ? <HideProfile live={m.profileLive} hidden={m.profileHidden} name={name} /> : null}
      {m.engaged || m.story ? <Story m={m} onChange={setM} /> : null}
    </div>
  );
}

/** Each member hides their own profile; the other one gets the same offer. */
function HideProfile({ live, hidden: initial, name }: { live: boolean; hidden: boolean; name: string }) {
  const [hidden, setHidden] = useState(initial);
  const [pending, setPending] = useState(false);
  if (!live) return null;
  async function set(paused: boolean) {
    setPending(true);
    const res = await apiPost("/me/profile/pause", { paused });
    setPending(false);
    if (!res.success) return void toast.error(res.error.message);
    setHidden(paused);
    toast.success(paused ? "Your profile is hidden from search." : "Your profile is shown again.");
  }
  return (
    <section aria-labelledby="hide-title" className={`${card} space-y-4`}>
      <h2 id="hide-title" className="text-2xl font-semibold">{hidden ? "Your profile is hidden" : "Hide your profile from search?"}</h2>
      <p className="text-foreground/85">
        {hidden ? "Other members no longer find you, so no new interests arrive." : "You have found each other, so you may not want new interests."} {name} decides about their own profile.
      </p>
      <Button type="button" variant={hidden ? "outline" : "default"} disabled={pending} onClick={() => void set(!hidden)} className="h-11 rounded-full px-6">
        <EyeOffIcon className="size-4" aria-hidden="true" /> {pending ? "Saving…" : hidden ? "Show my profile again" : "Hide my profile"}
      </Button>
    </section>
  );
}

const photoSrc = (m: MyMatch) => `/api/v1/me/matches/${m.id}/story/photo?v=${m.story?.photoVersion ?? 0}`;

function StoryPhoto({ src }: { src: string }) {
  // The saved photo at its own shape, or a local preview (blob:) of the one just chosen.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="Your story photo" className="max-h-80 w-auto max-w-full rounded-xl border" />;
}

function Story({ m, onChange }: { m: MyMatch; onChange: (m: MyMatch) => void }) {
  const [editing, setEditing] = useState(false);
  const s = m.story;
  if (!s || editing) {
    return (
      <StoryForm
        m={m}
        onCancel={s ? () => setEditing(false) : undefined}
        onSaved={(n) => {
          onChange(n);
          setEditing(false);
        }}
      />
    );
  }
  return <StoryView m={m} story={s} onChange={onChange} onEdit={() => setEditing(true)} />;
}

function StoryView({ m, story: s, onChange, onEdit }: { m: MyMatch; story: NonNullable<MyMatch["story"]>; onChange: (m: MyMatch) => void; onEdit: () => void }) {
  const id = useId();
  const name = m.other.firstName;
  const [agree, setAgree] = useState(false);
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);

  async function run(call: Promise<ApiResponse<MyMatch>>, done: string) {
    setPending(true);
    const res = await call;
    setPending(false);
    if (!res.success) return void toast.error(res.error.message);
    onChange(res.data);
    toast.success(done);
  }

  const state = s.published
    ? "Your story is published on our home page."
    : s.status === "REJECTED"
      ? `Our team asks for a change: ${s.rejectedReason ?? "please edit your story."}`
      : !s.iConsent
        ? "Not published: you have not agreed to publish it."
        : !s.otherConsents
          ? `Not published: ${name} has not agreed yet.`
          : "You both agreed. Our team checks it before it is published.";

  return (
    <section aria-labelledby="story-title" className={`${card} space-y-4`}>
      <h2 id="story-title" className="text-2xl font-semibold">Your success story</h2>
      <p role="status" className="rounded-xl bg-secondary/70 px-4 py-3 text-sm font-medium">{state}</p>
      {s.hasPhoto ? <StoryPhoto src={photoSrc(m)} /> : null}
      <p className="break-words whitespace-pre-line text-foreground/90">{s.body}</p>
      {m.engaged && !s.iConsent && s.status !== "REJECTED" ? (
        <div className="space-y-3 rounded-xl border p-4">
          <label htmlFor={`${id}-agree`} className="flex items-start gap-3 text-sm">
            <input id={`${id}-agree`} type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-[var(--primary)]" />
            {STORY_CONSENT_TEXT}
          </label>
          <Button type="button" disabled={!agree || pending} className="h-11 rounded-full px-6" onClick={() => void run(apiPost<MyMatch>(`/me/matches/${m.id}/story/consent`, { consent: true, version: s.photoVersion }), "Thank you. You agreed to publish it.")}>
            Agree to publish
          </Button>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {m.engaged ? <Button type="button" variant="outline" className="h-11 rounded-full px-6" disabled={pending} onClick={onEdit}>Edit</Button> : null}
        {asking ? (
          <>
            <Button type="button" variant="destructive" className="h-11 rounded-full px-6" disabled={pending} onClick={() => void run(apiRequest<MyMatch>(`/me/matches/${m.id}/story`, { method: "DELETE" }), "Your story was withdrawn and deleted.")}>
              {pending ? "Deleting…" : "Yes, delete the story"}
            </Button>
            <Button type="button" variant="ghost" className="h-11 rounded-full px-5" disabled={pending} onClick={() => setAsking(false)}>Keep it</Button>
          </>
        ) : (
          <Button type="button" variant="ghost" className="h-11 rounded-full px-5 text-destructive" onClick={() => setAsking(true)}>
            <Trash2Icon className="size-4" aria-hidden="true" /> Withdraw story
          </Button>
        )}
      </div>
      {asking ? <p className="text-sm text-muted-foreground">The story and photo are deleted for both of you, and leave the website at once.</p> : null}
    </section>
  );
}

function StoryForm({ m, onSaved, onCancel }: { m: MyMatch; onSaved: (m: MyMatch) => void; onCancel?: () => void }) {
  const id = useId();
  const name = m.other.firstName;
  const [text, setText] = useState(m.story?.body ?? "");
  const [photo, setPhoto] = useState<{ file: File; url: string } | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [consent, setConsent] = useState(false); // never ticked for the member
  const [errors, setErrors] = useState<{ text?: string; file?: string }>({});
  const [pending, setPending] = useState(false);

  function choose(file: File | undefined) {
    if (!file) return;
    const problem = photoFileProblem(file);
    if (problem) return setErrors((e) => ({ ...e, file: problem }));
    if (photo) URL.revokeObjectURL(photo.url);
    setPhoto({ file, url: URL.createObjectURL(file) });
    setRemovePhoto(false);
    setErrors((e) => ({ ...e, file: undefined }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setErrors({});
    const form = new FormData();
    form.set("text", text);
    if (consent) form.set("consent", "yes");
    if (photo) form.set("file", photo.file);
    if (removePhoto) form.set("removePhoto", "yes");
    let res: ApiResponse<MyMatch>;
    try {
      const r = await fetch(`/api/v1/me/matches/${m.id}/story`, { method: "POST", body: form, credentials: "same-origin" });
      res = r.status === 413 && !r.headers.get("content-type")?.includes("json") ? { success: false, data: null, error: { code: ErrorCode.VALIDATION_ERROR, message: `Photos can be up to ${MAX_PHOTO_MB} MB.` } } : ((await r.json()) as ApiResponse<MyMatch>);
    } catch {
      res = { success: false, data: null, error: { code: ErrorCode.INTERNAL_ERROR, message: "Network error. Please check your connection and try again." } };
    }
    setPending(false);
    if (!res.success) {
      setErrors({ text: res.error.fields?.text, file: res.error.fields?.file });
      if (!res.error.fields?.text && !res.error.fields?.file) toast.error(res.error.message);
      return;
    }
    if (photo) URL.revokeObjectURL(photo.url);
    toast.success(`Saved. ${name} can read it now.`);
    onSaved(res.data);
  }

  const current = photo?.url ?? (m.story?.hasPhoto && !removePhoto ? photoSrc(m) : null);
  return (
    <section aria-labelledby="story-title" className={card}>
      <h2 id="story-title" className="text-2xl font-semibold">{m.story ? "Edit your story" : "Share your success story"}</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        How did you meet, and what made you sure? {name} sees it too. {m.story ? "After a change, you both agree again and our team checks it again." : "It is published only if you both agree and our team has checked it."}
      </p>
      <form onSubmit={submit} noValidate className="mt-5 space-y-5">
        <div>
          <label htmlFor={`${id}-text`} className="mb-1 block text-sm font-medium">Your story</label>
          <textarea
            id={`${id}-text`}
            rows={7}
            maxLength={STORY_MAX}
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-invalid={errors.text ? true : undefined}
            aria-describedby={errors.text ? `${id}-text-error` : undefined}
            className="w-full rounded-lg border border-input bg-background px-3 py-2 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 aria-invalid:border-destructive"
          />
          {errors.text ? <p id={`${id}-text-error`} role="alert" className="mt-1 text-sm font-medium text-destructive">{errors.text}</p> : null}
        </div>
        <div className="space-y-3">
          <p className="text-sm font-medium">Photo of you both (optional)</p>
          {current ? <StoryPhoto src={current} /> : null}
          <div className="flex flex-wrap gap-2">
            <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-full border px-5 text-sm font-semibold text-primary focus-within:ring-3 focus-within:ring-ring/40 hover:border-gold/60">
              <ImagePlusIcon className="size-4" aria-hidden="true" /> {current ? "Choose another" : "Choose a photo"}
              <input type="file" accept={PHOTO_ACCEPT} className="sr-only" onChange={(e) => choose(e.target.files?.[0])} />
            </label>
            {current ? (
              <Button type="button" variant="ghost" className="h-11 rounded-full px-5" onClick={() => { if (photo) URL.revokeObjectURL(photo.url); setPhoto(null); setRemovePhoto(true); }}>Remove photo</Button>
            ) : null}
          </div>
          {errors.file ? <p role="alert" className="text-sm font-medium text-destructive">{errors.file}</p> : null}
        </div>
        <label htmlFor={`${id}-consent`} className="flex items-start gap-3 rounded-xl border p-4 text-sm">
          <input id={`${id}-consent`} type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-[var(--primary)]" />
          <span>{STORY_CONSENT_TEXT} <span className="text-muted-foreground">(Optional. Without it, your story is saved but not published.)</span></span>
        </label>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending} className="h-11 rounded-full px-7">{pending ? "Saving…" : "Save story"}</Button>
          {onCancel ? <Button type="button" variant="ghost" disabled={pending} onClick={onCancel} className="h-11 rounded-full px-5">Cancel</Button> : null}
        </div>
      </form>
    </section>
  );
}

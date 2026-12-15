import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, BriefcaseIcon, LockIcon, MapPinIcon, SparklesIcon } from "lucide-react";
import { VisitorPhoto } from "@/components/showcase/preview-card";
import { parseShowcaseFilters, showcaseQuery } from "@/lib/validation/showcase";
import { getPreview } from "@/server/services/showcase.service";

/** People's profiles must not end up in search engines: every preview page is noindex (the /browse list may be indexed). */
export const metadata: Metadata = {
  title: "Profile preview",
  robots: { index: false, follow: false, nocache: true },
};

const LOCKED = ["Full name", "Photos", "Education and family", "Horoscope", "Partner preferences", "Contact details (paid members)"];

async function Preview({ params, searchParams }: PageProps<"/browse/[code]">) {
  const [{ code }, sp] = await Promise.all([params, searchParams]);
  const p = await getPreview(code);
  if (!p) notFound();
  const f = parseShowcaseFilters(sp);
  // The visitor is looking for this member's gender; keep the rest of their choices for registration.
  const registerQuery = showcaseQuery({ ...f, lookingFor: p.gender });
  const backQuery = showcaseQuery(f);

  return (
    <div className="grid gap-8 md:grid-cols-[minmax(0,22rem)_1fr] md:items-start">
      <VisitorPhoto name={p.firstName} photo={p.photo} large className="rounded-2xl border" />
      <div className="space-y-6">
        <div>
          <p className="text-xs font-semibold tracking-wide text-muted-foreground">{p.profileCode}</p>
          <h1 className="mt-1 text-4xl font-semibold sm:text-5xl">
            {p.firstName}, {p.age}
          </h1>
          <ul className="mt-4 space-y-2 text-foreground/85">
            {p.city ? (
              <li className="flex items-center gap-2">
                <MapPinIcon className="size-4 text-primary" aria-hidden="true" /> {p.city}
              </li>
            ) : null}
            {p.occupation ? (
              <li className="flex items-center gap-2">
                <BriefcaseIcon className="size-4 text-primary" aria-hidden="true" /> {p.occupation}
              </li>
            ) : null}
            {p.religion ? (
              <li className="flex items-center gap-2">
                <SparklesIcon className="size-4 text-primary" aria-hidden="true" /> {p.religion}
              </li>
            ) : null}
          </ul>
        </div>

        <div className="rounded-2xl border border-gold/50 bg-card p-6">
          <h2 className="text-2xl font-semibold">Register free to see full profile</h2>
          <ul className="mt-4 grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
            {LOCKED.map((l) => (
              <li key={l} className="flex items-center gap-2">
                <LockIcon className="size-3.5 text-gold" aria-hidden="true" /> {l}
              </li>
            ))}
          </ul>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              href={`/register${registerQuery}`}
              className="inline-flex h-12 items-center rounded-full bg-primary px-7 text-sm font-semibold text-primary-foreground transition-colors hover:bg-maroon-deep"
            >
              Register free
            </Link>
            <Link
              href={`/login?next=${encodeURIComponent(`/profile/${p.profileCode}`)}`}
              className="text-sm font-semibold text-primary hover:underline"
            >
              Already a member? Log in
            </Link>
          </div>
        </div>

        <Link href={`/browse${backQuery}`} className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          <ArrowLeftIcon className="size-4" aria-hidden="true" /> Back to profiles
        </Link>
      </div>
    </div>
  );
}

export default function PreviewPage(props: PageProps<"/browse/[code]">) {
  return (
    <section className="mx-auto max-w-5xl px-5 pt-28 pb-16 sm:px-8 sm:pt-32">
      <Suspense fallback={<div className="aspect-[4/5] max-w-[22rem] animate-pulse rounded-2xl bg-muted" />}>
        <Preview {...props} />
      </Suspense>
    </section>
  );
}

import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon, ShieldCheckIcon } from "lucide-react";
import { PageHero } from "@/components/site/page-hero";
import { BrowseFilters } from "@/components/showcase/browse-filters";
import { PreviewCard } from "@/components/showcase/preview-card";
import { ProfileGrid, ProfileGridSkeleton } from "@/components/members/profile-card";
import { Pagination } from "@/components/members/pagination";
import { parseShowcaseFilters, showcaseQuery } from "@/lib/validation/showcase";
import { browsePreviews, previewCities } from "@/server/services/showcase.service";

export const metadata: Metadata = {
  title: "Browse brides and grooms",
  description:
    "Browse a preview of Kannadiga brides and grooms on Nammawedding: first name, age, city, religion and occupation. Register free to see full profiles.",
  alternates: { canonical: "/browse" },
};

function RegisterBanner({ query }: { query: string }) {
  return (
    <div className="mt-10 flex flex-col items-center gap-4 rounded-2xl border border-gold/50 bg-gold/10 p-6 text-center sm:flex-row sm:text-left">
      <ShieldCheckIcon className="size-8 shrink-0 text-primary" aria-hidden="true" />
      <p className="flex-1 text-foreground/85">
        This is a preview. Members choose whether visitors may see them, and photos stay blurred unless the member allows
        otherwise. <strong className="font-semibold">Register free</strong> to see full profiles and photos.
      </p>
      <Link
        href={`/register${query}`}
        className="inline-flex h-12 shrink-0 items-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground transition-colors hover:bg-maroon-deep"
      >
        Register free <ArrowRightIcon className="size-4" aria-hidden="true" />
      </Link>
    </div>
  );
}

async function Results({ searchParams }: { searchParams: PageProps<"/browse">["searchParams"] }) {
  const f = parseShowcaseFilters(await searchParams);
  const [result, cities] = await Promise.all([browsePreviews(f), previewCities()]);
  const query = showcaseQuery(f);
  return (
    <>
      <BrowseFilters f={f} cities={cities} />
      <p className="mt-6 mb-4 text-sm text-muted-foreground" role="status">
        {result.total === 0 ? "No profiles to preview for these choices yet." : `${result.total} profile${result.total === 1 ? "" : "s"} to preview`}
      </p>
      {result.items.length ? (
        <ProfileGrid>
          {result.items.map((p) => (
            <PreviewCard key={p.profileCode} p={p} query={query} />
          ))}
        </ProfileGrid>
      ) : (
        <div className="rounded-2xl border border-dashed p-10 text-center text-muted-foreground">
          Try another city or religion, or register free to search every member.
        </div>
      )}
      <Pagination
        basePath="/browse"
        params={{ lookingFor: f.lookingFor, religion: f.religion, city: f.city }}
        page={result.page}
        pageCount={result.pageCount}
        total={result.total}
      />
      <RegisterBanner query={query} />
    </>
  );
}

export default function BrowsePage(props: PageProps<"/browse">) {
  return (
    <>
      <PageHero
        eyebrow="Browse profiles"
        title="Meet members looking for their match"
        intro="A preview of members who chose to be shown to visitors. Register free to see full profiles."
      />
      <section className="mx-auto max-w-7xl px-5 py-12 sm:px-8">
        <Suspense fallback={<ProfileGridSkeleton />}>
          <Results searchParams={props.searchParams} />
        </Suspense>
      </section>
    </>
  );
}

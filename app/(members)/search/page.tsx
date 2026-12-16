import { Suspense } from "react";
import type { Metadata } from "next";
import { AccountPageHeading } from "@/components/account/section-page";
import { ProfileCard, ProfileGrid, ProfileGridSkeleton } from "@/components/members/profile-card";
import { Pagination } from "@/components/members/pagination";
import { SearchFilters } from "@/components/members/search-filters";
import { NoProfile, NoResults, NotVisibleBanner } from "@/components/members/browse-bits";
import { parseSearchFilters } from "@/lib/validation/search";
import { requireMemberPage } from "@/server/auth/page-guard";
import { AppError } from "@/server/http";
import { filterOptions, getViewer, searchProfiles } from "@/server/services/search.service";

export const metadata: Metadata = { title: "Search" };

async function Results({ searchParams }: { searchParams: PageProps<"/search">["searchParams"] }) {
  const auth = await requireMemberPage();
  const viewer = await getViewer(auth.id).catch((e: unknown) => {
    if (e instanceof AppError) return null;
    throw e;
  });
  if (!viewer) return <NoProfile />;

  const f = parseSearchFilters(await searchParams);
  const [result, options] = await Promise.all([searchProfiles(viewer, f), filterOptions(viewer)]);

  return (
    <>
      <NotVisibleBanner status={viewer.profileStatus} paused={viewer.paused} />
      <SearchFilters f={f} cities={options.cities} educations={options.educations} />
      <p className="mt-6 mb-4 text-sm text-muted-foreground" role="status">
        {result.total === 0 ? "No profiles match these filters." : `${result.total} profile${result.total === 1 ? "" : "s"} found`}
      </p>
      {result.items.length ? (
        <ProfileGrid>
          {result.items.map((p) => (
            <ProfileCard key={p.profileCode} p={p} />
          ))}
        </ProfileGrid>
      ) : (
        <NoResults text="Try a wider age range or clear a filter or two." action={{ href: "/search", label: "Clear filters" }} />
      )}
      <Pagination basePath="/search" params={f} page={result.page} pageCount={result.pageCount} total={result.total} />
    </>
  );
}

export default function SearchPage(props: PageProps<"/search">) {
  return (
    <>
      <AccountPageHeading
        eyebrow="Search"
        title="Find your match"
        intro="Browse member profiles. Filter by age, religion, marital status, city and education."
      />
      <Suspense fallback={<ProfileGridSkeleton />}>
        <Results searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

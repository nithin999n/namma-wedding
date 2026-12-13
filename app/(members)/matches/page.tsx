import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { AccountPageHeading } from "@/components/account/section-page";
import { ProfileCard, ProfileGrid, ProfileGridSkeleton } from "@/components/members/profile-card";
import { Pagination } from "@/components/members/pagination";
import { NoProfile, NoResults, NotVisibleBanner } from "@/components/members/browse-bits";
import { parseSearchFilters } from "@/lib/validation/search";
import { requireMemberPage } from "@/server/auth/page-guard";
import { AppError } from "@/server/http";
import { getViewer, recommendedMatches } from "@/server/services/search.service";

export const metadata: Metadata = { title: "Matches" };

async function Matches({ searchParams }: { searchParams: PageProps<"/matches">["searchParams"] }) {
  const auth = await requireMemberPage();
  const viewer = await getViewer(auth.id).catch((e: unknown) => {
    if (e instanceof AppError) return null;
    throw e;
  });
  if (!viewer) return <NoProfile />;

  const { page } = parseSearchFilters(await searchParams);
  const result = await recommendedMatches(viewer, page);

  return (
    <>
      <NotVisibleBanner status={viewer.profileStatus} />
      <p className="mb-4 text-sm text-muted-foreground">
        {result.usesPreferences
          ? "Picked using your partner preferences (age, height, religion and marital status). "
          : "Add partner preferences to get better suggestions. Showing all approved profiles for now. "}
        <Link href="/account/profile/edit#partner" className="font-semibold text-primary underline underline-offset-2">
          Edit preferences
        </Link>
      </p>
      {result.items.length ? (
        <ProfileGrid>
          {result.items.map((p) => (
            <ProfileCard key={p.profileCode} p={p} />
          ))}
        </ProfileGrid>
      ) : (
        <NoResults
          text="No approved profiles fit your partner preferences right now. Widen them, or browse everyone in Search."
          action={{ href: "/search", label: "Search all profiles" }}
        />
      )}
      <Pagination basePath="/matches" params={{}} page={result.page} pageCount={result.pageCount} total={result.total} />
    </>
  );
}

export default function MatchesPage(props: PageProps<"/matches">) {
  return (
    <>
      <AccountPageHeading
        eyebrow="Matches"
        title="Recommended for you"
        intro="Profiles that fit your partner preferences. Only profiles approved by our team are shown."
      />
      <Suspense fallback={<ProfileGridSkeleton />}>
        <Matches searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

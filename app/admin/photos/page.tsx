import { Suspense } from "react";
import type { Metadata } from "next";
import { ImageIcon } from "lucide-react";
import { AllClear, NewPhotoCard } from "@/components/admin/bits";
import { Tabs } from "@/components/admin/tabs";
import { Pagination } from "@/components/members/pagination";
import { parseQuery, photoFilterSchema, PHOTO_TABS, type PhotoTab } from "@/lib/validation/admin";
import { requireAdminPage } from "@/server/auth/page-guard";
import { photoGallery } from "@/server/services/photo.service";

export const metadata: Metadata = { title: "Photos" };

const LABELS: Record<PhotoTab, string> = { all: "All", new: "New (7 days)", reported: "Reported members", removed: "Removed" };
const HELP: Record<PhotoTab, string> = {
  all: "Every photo members can have on their profile, newest first, including the ones only paid members see.",
  new: "Added in the last 7 days.",
  reported: "Photos of members with an open report. Members report a profile, not one picture, so check each photo.",
  removed: "Photos the team removed. The file stays until the member deletes it.",
};

async function Gallery({ searchParams }: { searchParams: PageProps<"/admin/photos">["searchParams"] }) {
  await requireAdminPage();
  const f = parseQuery(photoFilterSchema, await searchParams);
  const g = await photoGallery(f.tab, f.page);
  return (
    <>
      <Tabs label="Photo filter" items={PHOTO_TABS.map((t) => ({ href: t === "all" ? "/admin/photos" : `/admin/photos?tab=${t}`, label: LABELS[t], count: g.counts[t], active: t === f.tab }))} />
      <p className="text-sm text-muted-foreground">{HELP[f.tab]} Tap a photo to see it at full size.</p>
      {g.items.length ? (
        <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {g.items.map((p) => (
            <NewPhotoCard key={p.id} p={p} />
          ))}
        </div>
      ) : (
        <AllClear icon={ImageIcon} title="No photos here" text="Photos appear here as soon as members add them." />
      )}
      <Pagination basePath="/admin/photos" params={{ tab: f.tab === "all" ? undefined : f.tab }} page={g.page} pageCount={g.pageCount} total={g.total} what="photos" />
    </>
  );
}

export default function AdminPhotosPage(props: PageProps<"/admin/photos">) {
  return (
    <>
      <div>
        <h1 className="text-4xl font-semibold">Photos</h1>
        <p className="mt-1 text-sm text-muted-foreground">Removing a photo hides it from members at once, and the member is emailed your reason.</p>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-muted" aria-hidden="true" />}>
        <Gallery searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

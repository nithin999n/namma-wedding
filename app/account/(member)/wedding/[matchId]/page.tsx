import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { AccountPageHeading } from "@/components/account/section-page";
import { Wedding } from "@/components/members/wedding";
import { requireMemberPage } from "@/server/auth/page-guard";
import { AppError } from "@/server/http";
import { getMyMatch } from "@/server/services/match.service";

export const metadata: Metadata = { title: "Getting married" };

async function Match({ params }: { params: PageProps<"/account/wedding/[matchId]">["params"] }) {
  const auth = await requireMemberPage();
  const { matchId } = await params;
  const m = await getMyMatch(auth.id, matchId).catch((e: unknown) => {
    if (e instanceof AppError) return null;
    throw e;
  });
  if (!m) notFound();
  return (
    <>
      <AccountPageHeading eyebrow="Your match" title={`You and ${m.other.firstName}`} />
      <Wedding key={m.id} initial={m} />
    </>
  );
}

export default function WeddingPage(props: PageProps<"/account/wedding/[matchId]">) {
  return (
    <>
      <Link href="/account/interests" className="mb-5 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
        <ArrowLeftIcon className="size-4" aria-hidden="true" /> Interests
      </Link>
      <Suspense fallback={<div className="h-96 max-w-2xl animate-pulse rounded-2xl bg-muted" aria-hidden="true" />}>
        <Match params={props.params} />
      </Suspense>
    </>
  );
}

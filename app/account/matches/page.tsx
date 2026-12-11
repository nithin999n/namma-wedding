import type { Metadata } from "next";
import { SparklesIcon } from "lucide-react";
import { AccountPageHeading, StatePage } from "@/components/account/section-page";
import { matchesEmptyState } from "@/components/account/member-states";

export const metadata: Metadata = { title: "Matches" };

export default function MatchesPage() {
  return (
    <>
      <AccountPageHeading
        eyebrow="Matches"
        title="Recommended for you"
        intro="Profiles that fit your partner preferences. Only profiles approved by our team are shown."
      />
      <StatePage icon={SparklesIcon} copy={matchesEmptyState} />
    </>
  );
}

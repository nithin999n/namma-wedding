import type { Metadata } from "next";
import { HeartHandshakeIcon } from "lucide-react";
import { AccountPageHeading, StatePage } from "@/components/account/section-page";
import { interestsEmptyState } from "@/components/account/member-states";

export const metadata: Metadata = { title: "Interests" };

export default function InterestsPage() {
  return (
    <>
      <AccountPageHeading
        eyebrow="Interests"
        title="Interests"
        intro="Interests you receive from members, and the ones you send. Accepting an interest lets both families take the next step."
      />
      <StatePage icon={HeartHandshakeIcon} copy={interestsEmptyState} />
    </>
  );
}

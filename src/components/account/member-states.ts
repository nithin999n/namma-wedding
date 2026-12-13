import type { MemberOverview } from "@/server/services/profile.service";

export interface EmptyCopy {
  title: string;
  text: string;
  action: { href: string; label: string };
}

/** The Matches card on the account home page, depending on where the member is in the journey. */
export function matchesEmptyState(o: MemberOverview): EmptyCopy {
  switch (o.profile.status) {
    case "APPROVED":
      return {
        title: "Your recommended matches",
        text: "Matches are picked from approved profiles using your partner preferences. Keep them up to date so we suggest the right people.",
        action: { href: "/matches", label: "See my matches" },
      };
    case "PENDING_REVIEW":
      return {
        title: "Start browsing matches",
        text: "Our team is reviewing your profile. You can already browse approved profiles; members can find you once yours is approved.",
        action: { href: "/matches", label: "See my matches" },
      };
    case "REJECTED":
      return {
        title: "Update your profile to be found",
        text: "Your profile needs a few changes before others can find you. You can still browse matches meanwhile.",
        action: { href: "/account/profile/edit", label: "Update my profile" },
      };
    default:
      return {
        title: "Browse matches",
        text: "See approved profiles that fit your partner preferences. Complete your profile and send it for review so they can find you too.",
        action: { href: "/matches", label: "See my matches" },
      };
  }
}

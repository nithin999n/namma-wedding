import type { MemberOverview } from "@/server/services/profile.service";

export interface EmptyCopy {
  title: string;
  text: string;
  action: { href: string; label: string };
}

/** The Matches card on the account home page, depending on where the member is in the journey. */
export function matchesEmptyState(o: MemberOverview): EmptyCopy {
  switch (o.profile.status) {
    case "LIVE":
      return {
        title: "Your recommended matches",
        text: "Matches are picked from live profiles using your partner preferences. Keep them up to date so we suggest the right people.",
        action: { href: "/matches", label: "See my matches" },
      };
    case "HIDDEN":
    case "BLOCKED":
      return {
        title: "Browse matches",
        text: "Your profile is hidden from other members at the moment, but you can still browse matches. Contact us if you have questions.",
        action: { href: "/matches", label: "See my matches" },
      };
    default:
      return {
        title: "Browse matches",
        text: "See live profiles that fit your partner preferences. Complete and publish your profile so they can find you too.",
        action: { href: "/matches", label: "See my matches" },
      };
  }
}

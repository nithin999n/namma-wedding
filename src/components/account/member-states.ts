import type { MemberOverview } from "@/server/services/profile.service";

export interface EmptyCopy {
  title: string;
  text: string;
  action: { href: string; label: string };
}

/** What the Matches area says, depending on where the member is in the journey. */
export function matchesEmptyState(o: MemberOverview): EmptyCopy {
  switch (o.profile.status) {
    case "PENDING_REVIEW":
      return {
        title: "Matches open after approval",
        text: "Our team is reviewing your profile. As soon as it is approved, recommended matches based on your partner preferences will appear here.",
        action: { href: "/account/profile", label: "View my profile" },
      };
    case "APPROVED":
      return {
        title: "Your recommended matches",
        text: "Matches are picked from approved profiles using your partner preferences. Keep them up to date so we suggest the right people.",
        action: { href: "/account/profile/edit#partner", label: "Review partner preferences" },
      };
    case "REJECTED":
      return {
        title: "Update your profile to see matches",
        text: "Your profile needs a few changes before it can go live. Make the changes and send it for review again.",
        action: { href: "/account/profile/edit", label: "Update my profile" },
      };
    default:
      return {
        title: "Complete your profile to start seeing matches",
        text: "Tell us about yourself, your family and the partner you are looking for. Once our team approves your profile, matches appear here.",
        action: { href: "/account/profile/edit", label: "Complete my profile" },
      };
  }
}

/** What the Interests area says. */
export function interestsEmptyState(o: MemberOverview): EmptyCopy {
  if (o.profile.status !== "APPROVED") {
    return {
      title: "Interests start with an approved profile",
      text: "Once your profile is approved, members can send you interests. You will see them here, ready to accept or decline.",
      action:
        o.profile.status === "PENDING_REVIEW"
          ? { href: "/account/profile", label: "View my profile" }
          : { href: "/account/profile/edit", label: "Complete my profile" },
    };
  }
  if (!o.membership) {
    return {
      title: "No interests yet",
      text: "When members send you an interest, it will appear here. Upgrade to send interests to the profiles you like.",
      action: { href: "/plans", label: "See membership plans" },
    };
  }
  return {
    title: "No interests yet",
    text: "Interests you send and receive will appear here. A complete profile with partner preferences gets more responses.",
    action: { href: "/account/profile/edit", label: "Improve my profile" },
  };
}

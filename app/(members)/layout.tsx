import type { Metadata } from "next";
import { MemberShell } from "@/components/account/member-shell";

/** Member-only pages outside /account: matches, search, other members' profiles and checkout. */
export const metadata: Metadata = {
  title: { default: "Members", template: "%s · Nammawedding" },
  robots: { index: false, follow: false },
};

export default function MembersLayout({ children }: { children: React.ReactNode }) {
  return <MemberShell>{children}</MemberShell>;
}

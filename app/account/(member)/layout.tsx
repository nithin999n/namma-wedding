import type { Metadata } from "next";
import { MemberShell } from "@/components/account/member-shell";

export const metadata: Metadata = {
  title: { default: "My account", template: "%s · Nammawedding" },
  robots: { index: false, follow: false },
};

export default function AccountLayout({ children }: LayoutProps<"/account">) {
  return <MemberShell>{children}</MemberShell>;
}

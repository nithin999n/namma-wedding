import type { Metadata } from "next";
import { MotionProvider } from "@/components/motion-provider";
import { AccountHeader, BottomNav } from "@/components/account/nav";

export const metadata: Metadata = {
  title: { default: "My account", template: "%s · Nammawedding" },
  robots: { index: false, follow: false },
};

export default function AccountLayout({ children }: LayoutProps<"/account">) {
  return (
    <MotionProvider>
      <div className="flex min-h-dvh flex-col bg-background">
        <AccountHeader />
        {/* Bottom padding keeps content clear of the phone tab bar. */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-28 sm:px-6 md:pt-10 md:pb-16">{children}</main>
        <BottomNav />
      </div>
    </MotionProvider>
  );
}

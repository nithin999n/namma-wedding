import { MotionProvider } from "@/components/motion-provider";
import { AccountHeader, BottomNav } from "@/components/account/nav";
import { MemberCountsProvider } from "@/components/account/member-counts";

/** Header, page area and phone tab bar shared by /account, /matches, /search, /profile and /checkout. */
export function MemberShell({ children }: { children: React.ReactNode }) {
  return (
    <MotionProvider>
      <MemberCountsProvider>
        <div className="flex min-h-dvh flex-col bg-background">
          <AccountHeader />
          {/* Bottom padding keeps content clear of the phone tab bar. */}
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-28 sm:px-6 md:pt-10 lg:pb-16">{children}</main>
          <BottomNav />
        </div>
      </MemberCountsProvider>
    </MotionProvider>
  );
}

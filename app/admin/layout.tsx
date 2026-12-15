import { Suspense } from "react";
import type { Metadata } from "next";
import { Logo } from "@/components/brand/logo";
import { MotionProvider } from "@/components/motion-provider";
import { LogoutTextButton } from "@/components/account/nav";
import { AdminNav } from "@/components/admin/admin-nav";
import { requireAdminPage } from "@/server/auth/page-guard";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · Admin" }, robots: { index: false, follow: false } };

async function AdminEmail() {
  const auth = await requireAdminPage();
  return <span className="hidden text-sm text-muted-foreground md:inline">{auth.email}</span>;
}

/** Every admin page: header with the sections, and the ADMIN check (the pages check again). */
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <MotionProvider>
      <div className="min-h-dvh bg-background">
        <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur-md">
          <div className="mx-auto max-w-7xl space-y-2 px-4 pt-3 pb-2 sm:px-6">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Logo variant="responsive" height={38} href="/admin" eager />
                <span className="rounded-full bg-primary px-3 py-1 text-xs font-semibold tracking-[0.14em] text-primary-foreground uppercase">Admin</span>
              </div>
              <div className="flex items-center gap-2">
                <Suspense fallback={null}>
                  <AdminEmail />
                </Suspense>
                <LogoutTextButton />
              </div>
            </div>
            <AdminNav />
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl space-y-10 px-4 py-8 sm:px-6 md:py-10">{children}</main>
      </div>
    </MotionProvider>
  );
}

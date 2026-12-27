import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { MotionProvider } from "@/components/motion-provider";
import { LogoutTextButton } from "@/components/account/nav";
import { AdminBell } from "@/components/admin/admin-bell";
import { StepUpProvider } from "@/components/admin/step-up";
import { AdminNav } from "@/components/admin/admin-nav";
import { TEAM_ROLE_LABELS, isAdminRole, isSuperAdmin } from "@/lib/roles";
import { requireAdminPage } from "@/server/auth/page-guard";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · Admin" }, robots: { index: false, follow: false } };

async function AdminEmail() {
  const auth = await requireAdminPage();
  return (
    <>
      <Link href="/admin/security" className="hidden max-w-56 truncate text-sm text-muted-foreground hover:text-primary hover:underline lg:inline" title="Login and security">{auth.email}</Link>
      <AdminBell />
    </>
  );
}

const badge = "rounded-full bg-primary px-3 py-1 text-xs font-semibold tracking-[0.14em] whitespace-nowrap text-primary-foreground uppercase";

async function RoleBadge() {
  const { role } = await requireAdminPage();
  return <span className={badge}>{isAdminRole(role) ? TEAM_ROLE_LABELS[role] : null}</span>;
}

async function RoleNav() {
  const { role } = await requireAdminPage();
  return <AdminNav superAdmin={isSuperAdmin(role)} />;
}

/** Every admin page: header with the sections, and the ADMIN check (the pages check again). */
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <MotionProvider>
      <div className="min-h-dvh bg-background">
        <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur-md">
          <div className="mx-auto max-w-7xl space-y-2 px-4 pt-3 pb-2 sm:px-6">
            <div className="flex items-center justify-between gap-2 sm:gap-4">
              <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                <Logo variant="responsive" height={38} href="/admin" eager />
                <Suspense fallback={<span className={badge}>Admin</span>}>
                  <RoleBadge />
                </Suspense>
              </div>
              <div className="flex items-center gap-2">
                <Suspense fallback={null}>
                  <AdminEmail />
                </Suspense>
                <LogoutTextButton />
              </div>
            </div>
            <Suspense fallback={<AdminNav />}>
              <RoleNav />
            </Suspense>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl space-y-10 px-4 py-8 sm:px-6 md:py-10">
          <StepUpProvider>{children}</StepUpProvider>
        </main>
      </div>
    </MotionProvider>
  );
}

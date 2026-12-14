"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useState } from "react";
import {
  CrownIcon,
  HeartHandshakeIcon,
  HomeIcon,
  LifeBuoyIcon,
  LogOutIcon,
  SearchIcon,
  SparklesIcon,
  UserRoundIcon,
} from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { apiPost } from "@/lib/api-client";
import { cn } from "@/lib/utils";

/** Phone tab bar (five fits a 360px screen). Plans sits in the header instead. */
export const ACCOUNT_NAV = [
  { href: "/account", label: "Home", icon: HomeIcon },
  { href: "/matches", label: "Matches", icon: SparklesIcon },
  { href: "/search", label: "Search", icon: SearchIcon },
  { href: "/account/interests", label: "Interests", icon: HeartHandshakeIcon },
  { href: "/account/profile", label: "Profile", icon: UserRoundIcon },
] as const;

const HEADER_NAV = [...ACCOUNT_NAV, { href: "/plans", label: "Plans", icon: CrownIcon }] as const;

function isActive(pathname: string | null, href: string): boolean {
  if (pathname === null) return false;
  return href === "/account" ? pathname === "/account" : pathname === href || pathname.startsWith(`${href}/`);
}

/** Logs out on this device, then returns to the login page. */
export function useLogout() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  return {
    pending,
    logout: async () => {
      setPending(true);
      await apiPost("/auth/logout");
      router.replace("/login");
      router.refresh();
    },
  };
}

export function LogoutTextButton({ className }: { className?: string }) {
  const { pending, logout } = useLogout();
  return (
    <button
      type="button"
      onClick={logout}
      disabled={pending}
      className={cn(
        "inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-medium text-foreground/70 transition-colors hover:bg-muted hover:text-primary disabled:opacity-60",
        className,
      )}
    >
      <LogOutIcon className="size-4" aria-hidden="true" />
      {pending ? "Logging out…" : "Log out"}
    </button>
  );
}

/** Desktop section links. `pathname` is null while the URL is still streaming in (no link highlighted). */
function HeaderLinks({ pathname }: { pathname: string | null }) {
  return (
    <nav aria-label="Account" className="hidden items-center gap-1 md:flex">
      {HEADER_NAV.map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative rounded-full px-3.5 py-2 text-sm font-medium transition-colors",
              active ? "text-primary" : "text-foreground/70 hover:text-primary",
            )}
          >
            {item.label}
            {active ? <span className="absolute inset-x-3.5 -bottom-0.5 h-0.5 rounded-full bg-gold" /> : null}
          </Link>
        );
      })}
    </nav>
  );
}

function LiveHeaderLinks() {
  return <HeaderLinks pathname={usePathname()} />;
}

/** Sticky member header: logo, section links (desktop), help and log out. */
export function AccountHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Logo variant="responsive" height={38} href="/account" eager />
        <Suspense fallback={<HeaderLinks pathname={null} />}>
          <LiveHeaderLinks />
        </Suspense>
        <div className="flex items-center gap-1">
          <Link
            href="/plans"
            className="inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-medium text-foreground/70 transition-colors hover:bg-muted hover:text-primary md:hidden"
          >
            <CrownIcon className="size-4" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">Plans</span>
          </Link>
          <Link
            href="/contact"
            className="inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-medium text-foreground/70 transition-colors hover:bg-muted hover:text-primary"
          >
            <LifeBuoyIcon className="size-4" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">Help</span>
          </Link>
          <LogoutTextButton />
        </div>
      </div>
    </header>
  );
}

/** Phone-only tab bar fixed to the bottom of the screen. */
function BottomLinks({ pathname }: { pathname: string | null }) {
  return (
    <nav
      aria-label="Account sections"
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_30px_-12px_rgba(42,26,20,0.25)] backdrop-blur-md md:hidden"
    >
      <ul className="grid grid-cols-5">
        {ACCOUNT_NAV.map((item) => {
          const active = isActive(pathname, item.href);
          const Icon = item.icon;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex flex-col items-center gap-1 py-2.5 text-[0.7rem] font-semibold transition-colors",
                  active ? "text-primary" : "text-foreground/55",
                )}
              >
                <span
                  className={cn(
                    "flex h-7 w-12 items-center justify-center rounded-full transition-colors",
                    active && "bg-gold/20",
                  )}
                >
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function LiveBottomLinks() {
  return <BottomLinks pathname={usePathname()} />;
}

/** Phone-only tab bar. Reading the URL is wrapped in Suspense so pages with a dynamic ID can still be prerendered. */
export function BottomNav() {
  return (
    <Suspense fallback={<BottomLinks pathname={null} />}>
      <LiveBottomLinks />
    </Suspense>
  );
}

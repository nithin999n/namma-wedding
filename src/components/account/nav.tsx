"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState } from "react";
import {
  BellIcon,
  CrownIcon,
  HeartHandshakeIcon,
  HomeIcon,
  LifeBuoyIcon,
  LogOutIcon,
  MessageCircleIcon,
  SearchIcon,
  SparklesIcon,
  UserRoundIcon,
} from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { CountBadge, useMemberCounts } from "@/components/account/member-counts";
import { logoutThisDevice } from "@/lib/logout";
import { cn } from "@/lib/utils";

/** Phone tab bar (five fits a 360px screen). Profile and Plans sit in the header instead. */
export const ACCOUNT_NAV = [
  { href: "/account", label: "Home", icon: HomeIcon },
  { href: "/matches", label: "Matches", icon: SparklesIcon },
  { href: "/search", label: "Search", icon: SearchIcon },
  { href: "/account/interests", label: "Interests", icon: HeartHandshakeIcon },
  { href: "/account/messages", label: "Messages", icon: MessageCircleIcon },
] as const;

const HEADER_NAV = [
  ...ACCOUNT_NAV,
  { href: "/account/profile", label: "Profile", icon: UserRoundIcon },
  { href: "/plans", label: "Plans", icon: CrownIcon },
] as const;

/** The unread count shown on a nav item (Messages only). */
function useItemCount(href: string): number {
  const counts = useMemberCounts();
  return href === "/account/messages" ? counts.messages : 0;
}

function isActive(pathname: string | null, href: string): boolean {
  if (pathname === null) return false;
  return href === "/account" ? pathname === "/account" : pathname === href || pathname.startsWith(`${href}/`);
}

/** Logs out on this device, then loads the home page (see `logoutThisDevice`). Used by the member and admin headers. */
export function useLogout() {
  const [pending, setPending] = useState(false);
  return {
    pending,
    logout: async () => {
      if (pending) return;
      setPending(true);
      await logoutThisDevice(); // always navigates away, so `pending` is never reset
    },
  };
}

export function LogoutTextButton({ className, compact = false }: { className?: string; compact?: boolean }) {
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
      <span className={compact ? "sr-only sm:not-sr-only" : undefined}>{pending ? "Logging out…" : "Log out"}</span>
    </button>
  );
}

/** Desktop section links. `pathname` is null while the URL is still streaming in (no link highlighted). */
function HeaderLinks({ pathname }: { pathname: string | null }) {
  return (
    <nav aria-label="Account" className="hidden items-center gap-0.5 lg:flex">
      {HEADER_NAV.map((item) => (
        <HeaderLink key={item.href} href={item.href} label={item.label} active={isActive(pathname, item.href)} />
      ))}
    </nav>
  );
}

function HeaderLink({ href, label, active }: { href: string; label: string; active: boolean }) {
  const count = useItemCount(href);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-medium transition-colors",
        active ? "text-primary" : "text-foreground/70 hover:text-primary",
      )}
    >
      {label}
      <CountBadge count={count} />
      {active ? <span className="absolute inset-x-3 -bottom-0.5 h-0.5 rounded-full bg-gold" /> : null}
    </Link>
  );
}

/** The bell: unread notifications, polled with the Messages count. */
function BellLink() {
  const { notifications } = useMemberCounts();
  return (
    <Link
      href="/account/notifications"
      aria-label={notifications ? `Notifications, ${notifications} unread` : "Notifications"}
      className="relative inline-flex size-10 items-center justify-center rounded-full text-foreground/70 transition-colors hover:bg-muted hover:text-primary"
    >
      <BellIcon className={cn("size-5", notifications > 0 && "text-primary")} aria-hidden="true" />
      <CountBadge count={notifications} className="absolute -top-0.5 -right-0.5" />
    </Link>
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
        <div className="flex items-center gap-0.5 sm:gap-1">
          <BellLink />
          <Link
            href="/account/profile"
            className="inline-flex items-center gap-2 rounded-full px-3 py-2 text-sm font-medium text-foreground/70 transition-colors hover:bg-muted hover:text-primary lg:hidden"
          >
            <UserRoundIcon className="size-4" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">Profile</span>
          </Link>
          <Link
            href="/plans"
            className="inline-flex items-center gap-2 rounded-full px-3 py-2 text-sm font-medium text-foreground/70 transition-colors hover:bg-muted hover:text-primary lg:hidden"
          >
            <CrownIcon className="size-4" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">Plans</span>
          </Link>
          <Link
            href="/contact"
            className="hidden items-center gap-2 rounded-full px-3 py-2 text-sm font-medium text-foreground/70 transition-colors hover:bg-muted hover:text-primary sm:inline-flex"
          >
            <LifeBuoyIcon className="size-4" aria-hidden="true" />
            <span className="sr-only xl:not-sr-only">Help</span>
          </Link>
          <LogoutTextButton compact />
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
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_30px_-12px_rgba(42,26,20,0.25)] backdrop-blur-md lg:hidden"
    >
      <ul className="grid grid-cols-5">
        {ACCOUNT_NAV.map((item) => (
          <li key={item.href}>
            <BottomLink href={item.href} label={item.label} icon={item.icon} active={isActive(pathname, item.href)} />
          </li>
        ))}
      </ul>
    </nav>
  );
}

function BottomLink({ href, label, icon: Icon, active }: { href: string; label: string; icon: typeof HomeIcon; active: boolean }) {
  const count = useItemCount(href);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex flex-col items-center gap-1 py-2.5 text-[0.7rem] font-semibold transition-colors",
        active ? "text-primary" : "text-foreground/55",
      )}
    >
      <span className={cn("relative flex h-7 w-12 items-center justify-center rounded-full transition-colors", active && "bg-gold/20")}>
        <Icon className="size-5" aria-hidden="true" />
        <CountBadge count={count} className="absolute -top-1 right-0.5" />
      </span>
      {label}
    </Link>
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

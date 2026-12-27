"use client";

import { Suspense, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/admin", label: "Dashboard" },
  { href: "/admin/moderation", label: "Moderation" },
  { href: "/admin/users", label: "Members" },
  { href: "/admin/matches", label: "Matches" },
  { href: "/admin/photos", label: "Photos" },
  { href: "/admin/payments", label: "Payments" },
  { href: "/admin/log", label: "Action log" },
] as const;
const SUPER_ONLY = [
  { href: "/admin/plans", label: "Plans" },
  { href: "/admin/team", label: "Team" },
] as const;
const SECURITY = { href: "/admin/security", label: "Security" } as const;

/** Admin sections. Scrolls sideways on phones. Plans and Team are for super admins only. */
export function AdminNav({ superAdmin = false }: { superAdmin?: boolean }) {
  return (
    <Suspense fallback={<NavView path={null} superAdmin={superAdmin} />}>
      <LiveNav superAdmin={superAdmin} />
    </Suspense>
  );
}

function LiveNav({ superAdmin }: { superAdmin: boolean }) {
  return <NavView path={usePathname()} superAdmin={superAdmin} />;
}

function NavView({ path, superAdmin }: { path: string | null; superAdmin: boolean }) {
  const active = (href: string) => path !== null && (href === "/admin" ? path === "/admin" : path === href || path.startsWith(`${href}/`));
  const list = useRef<HTMLUListElement>(null);
  // Phones: bring the current section into view.
  useEffect(() => {
    const nav = list.current?.parentElement;
    const current = list.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (nav && current) nav.scrollLeft += current.getBoundingClientRect().left - nav.getBoundingClientRect().left - 16;
  }, [path]);
  return (
    <nav aria-label="Admin" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
      <ul ref={list} className="flex gap-1">
        {[...ITEMS, ...(superAdmin ? SUPER_ONLY : []), SECURITY].map((i) => (
          <li key={i.href}>
            <Link
              href={i.href}
              aria-current={active(i.href) ? "page" : undefined}
              className={cn(
                "inline-flex h-10 items-center rounded-full px-4 text-sm font-semibold whitespace-nowrap transition-colors",
                active(i.href) ? "bg-primary text-primary-foreground" : "text-foreground/75 hover:bg-secondary hover:text-primary",
              )}
            >
              {i.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { MenuIcon, XIcon } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { siteFlags } from "@/lib/site";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/browse", label: "Browse profiles" },
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#why-us", label: "Why us" },
  { href: "/plans", label: "Plans" },
  ...(siteFlags.showSuccessStories ? [{ href: "/#stories", label: "Stories" }] : []),
  { href: "/#faq", label: "FAQ" },
];

/**
 * Sticky header. On the home page it starts transparent over the maroon hero
 * and turns ivory once the visitor scrolls; elsewhere it is always ivory.
 */
export function SiteHeader() {
  // Pages with dynamic URLs (e.g. /browse/NW123456) render the plain ivory header until the path is known.
  return (
    <Suspense fallback={<HeaderView pathname={null} />}>
      <LiveHeader />
    </Suspense>
  );
}

function LiveHeader() {
  return <HeaderView pathname={usePathname()} />;
}

function HeaderView({ pathname }: { pathname: string | null }) {
  const overlay = pathname === "/";
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Close the mobile menu after navigating.
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setOpen(false);
  }

  const light = overlay && !scrolled && !open;

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-50 transition-[background-color,box-shadow,color] duration-300",
        light ? "bg-transparent text-primary-foreground" : "bg-background/90 shadow-[0_1px_0_var(--border)] backdrop-blur-md",
      )}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-5 sm:px-8">
        <Logo variant="responsive" tone={light ? "light" : "dark"} height={40} eager />

        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "rounded-full px-3.5 py-2 text-sm font-medium transition-colors",
                light ? "text-primary-foreground/85 hover:text-gold-soft" : "text-foreground/75 hover:text-primary",
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <Button
            asChild
            variant="ghost"
            className={cn(
              "hidden h-10 px-4 sm:inline-flex",
              light && "text-primary-foreground hover:bg-white/10 hover:text-primary-foreground",
            )}
          >
            <Link href="/login">Log in</Link>
          </Button>
          <Button
            asChild
            className={cn(
              "h-10 rounded-full px-5",
              light && "bg-gold text-accent-foreground hover:bg-gold-soft",
            )}
          >
            <Link href="/register">Register free</Link>
          </Button>
          <button
            type="button"
            className={cn(
              "inline-flex size-10 items-center justify-center rounded-full lg:hidden",
              light ? "hover:bg-white/10" : "hover:bg-muted",
            )}
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <XIcon className="size-5" /> : <MenuIcon className="size-5" />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {open ? (
          <motion.nav
            id="mobile-nav"
            aria-label="Mobile"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="border-t bg-background px-5 pb-6 lg:hidden"
          >
            <ul className="divide-y">
              {NAV.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={() => setOpen(false)}
                    className="block py-3.5 font-heading text-xl font-semibold text-foreground"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
              <li>
                <Link href="/login" onClick={() => setOpen(false)} className="block py-3.5 font-heading text-xl font-semibold text-primary">
                  Log in
                </Link>
              </li>
            </ul>
          </motion.nav>
        ) : null}
      </AnimatePresence>
    </header>
  );
}

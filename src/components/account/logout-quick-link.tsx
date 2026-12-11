"use client";

import { LogOutIcon } from "lucide-react";
import { useLogout } from "@/components/account/nav";

/** Quick-link tile that logs the member out on this device. */
export function LogoutQuickLink() {
  const { pending, logout } = useLogout();
  return (
    <button
      type="button"
      onClick={logout}
      disabled={pending}
      className="group flex h-full w-full flex-col gap-3 rounded-2xl border bg-card p-4 text-left transition-[transform,box-shadow,border-color] duration-300 hover:-translate-y-0.5 hover:border-gold/60 hover:shadow-[0_18px_40px_-28px_rgba(42,26,20,0.45)] disabled:opacity-60 sm:p-5"
    >
      <span className="flex size-10 items-center justify-center rounded-full bg-secondary text-primary transition-colors group-hover:bg-gold/20">
        <LogOutIcon className="size-5" aria-hidden="true" />
      </span>
      <span>
        <span className="block font-semibold">{pending ? "Logging out…" : "Log out"}</span>
        <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">Sign out on this device</span>
      </span>
    </button>
  );
}

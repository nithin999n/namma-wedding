import Link from "next/link";
import { nf } from "@/components/admin/bits";
import { cn } from "@/lib/utils";

export interface TabItem {
  href: string;
  label: string;
  count?: number;
  active: boolean;
}

/** Filter tabs as plain links (they work without JavaScript). Scrolls sideways on phones. */
export function Tabs({ label, items }: { label: string; items: TabItem[] }) {
  return (
    <nav aria-label={label} className="-mx-4 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0 lg:overflow-visible [&::-webkit-scrollbar]:hidden">
      <ul className="flex gap-2 lg:flex-wrap">
        {items.map((t) => (
          <li key={t.label}>
            <Link
              href={t.href}
              aria-current={t.active ? "page" : undefined}
              className={cn(
                "inline-flex h-11 items-center gap-2 rounded-full border px-4 text-sm font-semibold whitespace-nowrap transition-colors",
                t.active ? "border-primary bg-primary text-primary-foreground" : "bg-card text-foreground/80 hover:border-gold/60 hover:text-primary",
              )}
            >
              {t.label}
              {t.count !== undefined ? <span className={cn("text-xs tabular-nums", t.active ? "text-primary-foreground/80" : "text-muted-foreground")}>{nf.format(t.count)}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

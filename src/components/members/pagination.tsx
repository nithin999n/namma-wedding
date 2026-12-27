import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Previous / next links that keep the current filters. Plain links, so it works without JavaScript. */
export function Pagination({
  basePath,
  params,
  page,
  pageCount,
  total,
  what = "profiles",
}: {
  basePath: string;
  params: Record<string, string | number | undefined>;
  page: number;
  pageCount: number;
  total: number;
  /** What is being counted. */
  what?: string;
}) {
  if (pageCount <= 1) return null;
  const href = (p: number) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "" && k !== "page") q.set(k, String(v));
    if (p > 1) q.set("page", String(p));
    const s = q.toString();
    return s ? `${basePath}?${s}` : basePath;
  };
  const link = "inline-flex h-11 items-center gap-1.5 rounded-full border bg-card px-5 text-sm font-semibold transition-colors hover:border-gold/60 hover:text-primary";
  const off = "pointer-events-none opacity-40";
  return (
    <nav aria-label="Pages" className="mt-8 flex items-center justify-between gap-3">
      <Link href={href(page - 1)} aria-disabled={page <= 1} tabIndex={page <= 1 ? -1 : undefined} className={cn(link, page <= 1 && off)}>
        <ChevronLeftIcon className="size-4" aria-hidden="true" /> Previous
      </Link>
      <p className="text-center text-sm text-muted-foreground">
        Page {page} of {pageCount}
        <span className="hidden sm:inline"> · {total} {what}</span>
      </p>
      <Link
        href={href(page + 1)}
        aria-disabled={page >= pageCount}
        tabIndex={page >= pageCount ? -1 : undefined}
        className={cn(link, page >= pageCount && off)}
      >
        Next <ChevronRightIcon className="size-4" aria-hidden="true" />
      </Link>
    </nav>
  );
}

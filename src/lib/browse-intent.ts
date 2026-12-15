/**
 * What a visitor was looking for on the public pages (religion, city), kept in this browser through registration,
 * so their first member search starts with the same choices. Nothing is sent to the server.
 */
const KEY = "nw:browse-intent";

export interface BrowseIntent {
  religion?: string;
  city?: string;
}

export function saveBrowseIntent(intent: BrowseIntent): void {
  try {
    if (intent.religion || intent.city) localStorage.setItem(KEY, JSON.stringify(intent));
  } catch {
    /* storage unavailable */
  }
}

/** "/search?religion=Hindu&city=Mysuru", or "/search" when nothing was kept. */
export function intentSearchPath(): string {
  try {
    const raw = localStorage.getItem(KEY);
    const i = raw ? (JSON.parse(raw) as BrowseIntent) : {};
    const q = new URLSearchParams();
    if (typeof i.religion === "string" && i.religion) q.set("religion", i.religion);
    if (typeof i.city === "string" && i.city) q.set("city", i.city);
    const s = q.toString();
    return s ? `/search?${s}` : "/search";
  } catch {
    return "/search";
  }
}

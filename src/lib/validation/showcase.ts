import { z } from "zod";
import { RELIGIONS } from "@/lib/validation/profile";

/** "" and missing both mean "any"; invalid values are dropped rather than failing the page. */
const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const optional = <T extends z.ZodType>(schema: T) => z.preprocess(blank, schema.optional()).catch(undefined);

export const SHOWCASE_PAGE_SIZE = 12;

/**
 * Filters on the public /browse page (and GET /api/v1/public/profiles). The visitor says who they are
 * ("I am Male"); `lookingFor` is the gender shown, so Male → FEMALE. Same names as the home quick search.
 */
export const showcaseFiltersSchema = z.object({
  lookingFor: optional(z.enum(["MALE", "FEMALE"])),
  religion: optional(z.enum(RELIGIONS)),
  city: optional(z.string().trim().max(80)),
  page: z.preprocess(blank, z.coerce.number().int().min(1).max(500)).catch(1).default(1),
});

export type ShowcaseFilters = z.infer<typeof showcaseFiltersSchema>;

export function parseShowcaseFilters(params: URLSearchParams | Record<string, string | string[] | undefined>): ShowcaseFilters {
  const get = (k: string) => {
    const v = params instanceof URLSearchParams ? params.get(k) : params[k];
    return Array.isArray(v) ? v[0] : (v ?? undefined);
  };
  return showcaseFiltersSchema.parse(Object.fromEntries(["lookingFor", "religion", "city", "page"].map((k) => [k, get(k)])));
}

/** The visitor's choices as a query string (for /register and links between preview pages). Page is left out. */
export function showcaseQuery(f: Partial<Pick<ShowcaseFilters, "lookingFor" | "religion" | "city">>): string {
  const q = new URLSearchParams();
  if (f.lookingFor) q.set("lookingFor", f.lookingFor);
  if (f.religion) q.set("religion", f.religion);
  if (f.city) q.set("city", f.city);
  const s = q.toString();
  return s ? `?${s}` : "";
}

/** Member settings for the public preview (the setup wizard and My profile). Both are opt-in. */
export const previewSettingsSchema = z.object({
  showInPreview: z.boolean(),
  showPhotoToVisitors: z.boolean(),
});
export type PreviewSettings = z.infer<typeof previewSettingsSchema>;

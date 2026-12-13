import { z } from "zod";
import { MARITAL_STATUSES, RELIGIONS } from "@/lib/validation/profile";

/** "" and missing both mean "any"; invalid values are dropped rather than failing the page. */
const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const optional = <T extends z.ZodType>(schema: T) => z.preprocess(blank, schema.optional()).catch(undefined);

export const SEARCH_AGE_MIN = 18;
export const SEARCH_AGE_MAX = 70;
export const PAGE_SIZE = 12;

/** Query-string filters for /search and GET /api/v1/search (also used by the mobile app). */
export const searchFiltersSchema = z.object({
  religion: optional(z.enum(RELIGIONS)),
  city: optional(z.string().trim().max(80)),
  education: optional(z.string().trim().max(80)),
  maritalStatus: optional(z.enum(MARITAL_STATUSES)),
  ageMin: optional(z.coerce.number().int().min(SEARCH_AGE_MIN).max(SEARCH_AGE_MAX)),
  ageMax: optional(z.coerce.number().int().min(SEARCH_AGE_MIN).max(SEARCH_AGE_MAX)),
  page: z.preprocess(blank, z.coerce.number().int().min(1).max(1000)).catch(1).default(1),
});

export type SearchFilters = z.infer<typeof searchFiltersSchema>;

/** Reads filters from URLSearchParams or a Next.js searchParams object. */
export function parseSearchFilters(params: URLSearchParams | Record<string, string | string[] | undefined>): SearchFilters {
  const get = (k: string) => {
    const v = params instanceof URLSearchParams ? params.get(k) : params[k];
    return Array.isArray(v) ? v[0] : (v ?? undefined);
  };
  const raw = Object.fromEntries(
    ["religion", "city", "education", "maritalStatus", "ageMin", "ageMax", "page"].map((k) => [k, get(k)]),
  );
  return searchFiltersSchema.parse(raw);
}

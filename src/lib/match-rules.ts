import { z } from "zod";
import { contactInfoMessage, findContactInfo } from "@/lib/contact-filter";

/** Matches (accepted interests): labels and input rules shared by the API and the pages. */

export const MATCH_STATUSES = ["NEW", "TALKING", "FAMILIES_MET", "ENGAGED", "MARRIED", "NOT_PROCEEDING"] as const;
export type MatchStatusName = (typeof MATCH_STATUSES)[number];
export const MATCH_STATUS_LABELS: Record<MatchStatusName, string> = {
  NEW: "New",
  TALKING: "Talking",
  FAMILIES_MET: "Families met",
  ENGAGED: "Engaged",
  MARRIED: "Married",
  NOT_PROCEEDING: "Not proceeding",
};

export type MatchEndName = "BLOCKED" | "ACCOUNT_DELETED";
export const MATCH_END_LABELS: Record<MatchEndName, string> = {
  BLOCKED: "Ended: one member blocked the other",
  ACCOUNT_DELETED: "Ended: an account was deleted",
};

export const STORY_MIN = 30;
export const STORY_MAX = 2000;
export const STORY_CONSENT_TEXT =
  "I agree that Nammawedding may publish this story and photo, with our first names and cities, on its website. I can withdraw this at any time.";

export const matchStatusSchema = z.object({ status: z.enum(MATCH_STATUSES), note: z.string().trim().max(250).optional() });

export const storyTextSchema = z
  .string("Write your story first")
  .trim()
  .min(STORY_MIN, `Please write at least ${STORY_MIN} characters`)
  .max(STORY_MAX, `Keep the story under ${STORY_MAX} characters`)
  .superRefine((v, ctx) => {
    const kinds = findContactInfo(v);
    if (kinds.length) ctx.addIssue({ code: "custom", message: contactInfoMessage(kinds) });
  });

export const storyReviewSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("APPROVE") }),
  z.object({ action: z.literal("REJECT"), reason: z.string().trim().min(3, "Please give a reason. The couple sees it.").max(500) }),
]);

const opt = <T extends z.ZodType>(s: T) => s.optional().catch(undefined);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)));

/** /admin/matches filters. Anything invalid is ignored. Dates are the day the interest was accepted (IST). */
export const matchFilterSchema = z.object({
  q: opt(z.string().trim().min(1).max(120)),
  /** A status, or ENDED for matches that a block or a deleted account ended. */
  status: opt(z.enum([...MATCH_STATUSES, "ENDED"])),
  city: opt(z.string().trim().min(1).max(80)),
  religion: opt(z.string().trim().min(1).max(60)),
  from: opt(day),
  to: opt(day),
  /** "review": the couple's story waits for a decision. */
  story: opt(z.literal("review")),
  page: z.coerce.number().int().min(1).max(10_000).catch(1).default(1),
});
export type MatchFilter = z.infer<typeof matchFilterSchema>;

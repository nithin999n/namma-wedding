import { z } from "zod";

/** Why a member reports a profile (web form, API and, later, the mobile app). */
export const REPORT_REASONS = ["FAKE_PROFILE", "ABUSIVE", "ALREADY_MARRIED", "INAPPROPRIATE_PHOTO", "SCAM", "OTHER"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  FAKE_PROFILE: "Fake profile",
  ABUSIVE: "Abusive or rude behaviour",
  ALREADY_MARRIED: "Already married",
  INAPPROPRIATE_PHOTO: "Inappropriate photo",
  SCAM: "Asking for money, or a scam",
  OTHER: "Something else",
};

export const reportSchema = z
  .object({
    reason: z.enum(REPORT_REASONS, "Choose a reason"),
    details: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? null : typeof v === "string" ? v.trim() : v),
      z.string().max(1000, "Keep this under 1000 characters").nullable().default(null),
    ),
  })
  .superRefine((v, ctx) => {
    if (v.reason === "OTHER" && !v.details) {
      ctx.addIssue({ code: "custom", path: ["details"], message: "Please tell us what is wrong" });
    }
  });

export type ReportInput = z.input<typeof reportSchema>;

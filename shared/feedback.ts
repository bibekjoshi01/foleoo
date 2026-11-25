import { z } from "zod";

export const feedbackMessageSchema = z
  .object({
    message: z.string().trim().min(1).max(2000),
    fullName: z
      .string()
      .trim()
      .max(120)
      .optional()
      .transform((value) => value || undefined),
  })
  .strict();

export const feedbackEnabledSchema = z
  .object({ enabled: z.boolean() })
  .strict();

export const feedbackOffsetSchema = z
  .string()
  .optional()
  .transform((value) => (value === undefined ? 0 : Number(value)))
  .pipe(z.number().int().min(0).max(1_000_000));

export const feedbackIdSchema = z.string().uuid();

export interface VenueFeedbackItem {
  id: string;
  message: string;
  fullName: string | null;
  createdAt: string;
  readAt: string | null;
}

export interface VenueFeedbackResponse {
  enabled: boolean;
  feedback: VenueFeedbackItem[];
  hasMore: boolean;
}

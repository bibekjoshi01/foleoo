import { z } from "zod";

export const analyticsDaysSchema = z
  .enum(["7", "30", "90"])
  .transform((value) => Number(value) as 7 | 30 | 90);

export type AnalyticsDays = z.infer<typeof analyticsDaysSchema>;

export interface VenueAnalyticsResponse {
  days: AnalyticsDays;
  totalViews: number;
  todayViews: number;
  dailyViews: { date: string; views: number }[];
}

export const planLimits = {
  free: { venues: 3, images: 50, venueBytes: 50_000_000 },
  pro: { venues: 10, images: 1_000, venueBytes: 2_000_000_000 },
} as const;
export type AccountPlan = keyof typeof planLimits;
export const planNames = { free: "Free", pro: "Pro" } as const;
export interface AccountPlanResponse {
  plan: AccountPlan;
  venuesUsed: number;
  venuesLimit: number;
  imagesUsed: number;
  imagesLimit: number;
}

export interface ImageUploadResponse {
  url: string;
  imagesUsed: number;
  imagesLimit: number;
  limitReached: boolean;
}

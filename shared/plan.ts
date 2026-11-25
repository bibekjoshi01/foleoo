export const freePlanLimits = {
  venues: 10,
  images: 50,
} as const;

export interface AccountPlanResponse {
  plan: "free";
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

import { z } from "zod";
import {
  currencySchema,
  venueContactNumberSchema,
  venueWebsiteSchema,
} from "./menu.js";

export const vendorLoginSchema = z
  .object({
    username: z.string().min(1).max(128),
    password: z.string().min(1).max(1024),
  })
  .strict();

export const vendorCustomerListSchema = z
  .object({
    q: z.string().trim().max(120).default(""),
    status: z.enum(["all", "active", "banned"]).default("all"),
    limit: z.coerce.number().int().min(1).max(50).default(25),
    offset: z.coerce.number().int().min(0).max(100000).default(0),
  })
  .strict();

export const vendorPlanSchema = z
  .object({ plan: z.enum(["free", "pro"]) })
  .strict();

export const vendorCustomerIdSchema = z.string().uuid();

export const vendorCustomerUpdateSchema = z
  .object({ displayName: z.string().trim().min(1).max(80) })
  .strict();
export type VendorCustomerUpdate = z.infer<typeof vendorCustomerUpdateSchema>;

export const vendorBanSchema = z
  .object({ reason: z.string().trim().min(3).max(500) })
  .strict();

export const vendorVenueIdSchema = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-zA-Z0-9_-]+$/);

export const vendorVenueUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    tagline: z.string().max(160),
    description: z.string().max(500),
    address: z.string().max(200),
    hours: z.string().max(160),
    contactNumber: venueContactNumberSchema,
    website: venueWebsiteSchema,
    currency: currencySchema,
  })
  .strict();
export type VendorVenueUpdate = z.infer<typeof vendorVenueUpdateSchema>;

export type VendorCustomerStatus = "active" | "banned";

export interface VendorCustomerSummary {
  plan: import("./plan.js").AccountPlan;
  id: string;
  displayName: string;
  email: string;
  createdAt: string;
  bannedAt: string | null;
  banReason: string | null;
  venueCount: number;
  publishedVenueCount: number;
  menuViews: number;
  imageCount: number;
  unreadFeedbackCount: number;
}

export interface VendorVenueSummary {
  id: string;
  name: string;
  tagline: string;
  description: string;
  address: string;
  hours: string;
  contactNumber: string;
  website: string;
  currency: z.infer<typeof currencySchema>;
  published: boolean;
  publishedAt: string | null;
  revision: number;
  createdAt: string;
  menuViews: number;
  imageCount: number;
  feedbackCount: number;
  unreadFeedbackCount: number;
}

export interface VendorOverviewResponse {
  customerCount: number;
  venueCount: number;
  publishedVenueCount: number;
  menuViews: number;
  unreadFeedbackCount: number;
  bannedCustomerCount: number;
  latestCustomers: VendorCustomerSummary[];
  recentActivity: VendorAuditItem[];
}

export interface VendorCustomerListResponse {
  customers: VendorCustomerSummary[];
  total: number;
  limit: number;
  offset: number;
}

export interface VendorAuditItem {
  id: string;
  action: string;
  customerId: string | null;
  customerName: string | null;
  venueId: string | null;
  venueName: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface VendorCustomerDetailResponse {
  customer: VendorCustomerSummary;
  venues: VendorVenueSummary[];
  activity: VendorAuditItem[];
}

export interface VendorAuditResponse {
  events: VendorAuditItem[];
}

export interface VendorSessionResponse {
  authenticated: true;
  csrfToken: string;
  expiresAt: string;
}

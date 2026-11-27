import { z } from "zod";
import { currencySchema } from "./menu.js";
import type { Currency } from "./menu.js";

export const orderStatusSchema = z.enum([
  "new",
  "accepted",
  "completed",
  "declined",
  "cancelled",
]);
export type OrderStatus = z.infer<typeof orderStatusSchema>;
export const statusLabels = {
  new: "Pending",
  accepted: "Accepted",
  completed: "Completed",
  declined: "Declined",
  cancelled: "Cancelled",
} as const;
export const orderLinesSchema = z
  .array(
    z
      .object({
        itemId: z.string().min(1).max(100),
        quantity: z.number().int().min(1).max(99),
        unitMinor: z.number().int().min(0).max(1_000_000_000),
      })
      .strict(),
  )
  .min(1)
  .max(50)
  .refine(
    (lines) => new Set(lines.map((line) => line.itemId)).size === lines.length,
    "Combine duplicate items.",
  );
export const orderRequestSchema = z
  .object({
    requestId: z.string().uuid(),
    locationId: z.uuid().optional(),
    table: z.string().trim().min(1).max(40),
    currency: currencySchema,
    lines: orderLinesSchema,
  })
  .strict();
export type OrderRequest = z.infer<typeof orderRequestSchema>;
export interface Ticket {
  id: string;
  table: string;
  currency: Currency;
  lines: (OrderRequest["lines"][number] & { name: string })[];
  totalMinor: number;
  status: OrderStatus;
  createdAt: string;
}

export const ordersPerPage = 20;
export const orderCursorSchema = z
  .string()
  .max(80)
  .transform((value) => value.split("~"))
  .pipe(z.tuple([z.iso.datetime({ precision: 6 }), z.uuid()]))
  .optional();
export interface OrderInbox {
  activeCount: number;
  pendingCount: number;
  arrivals: string;
  serverTime: string;
  enabled: boolean;
  pro: boolean;
  orders: Ticket[];
  hasMore: boolean;
  nextCursor: string | null;
}

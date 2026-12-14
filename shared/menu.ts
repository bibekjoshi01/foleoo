import type { OrderLocation } from "./order-locations.js";
import { z } from "zod";
import { qrTemplates } from "./qr-templates.js";
import { youtubeIdPattern } from "./youtube.js";
import {
  socialPlatforms,
  socialUrlError,
  type PublicSocialLink,
} from "./social.js";

const id = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-zA-Z0-9_-]+$/);
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const uploadedImage = z
  .string()
  .max(200)
  .regex(
    /^$|^\/uploads\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/,
  );
export const itemPriceSchema = z
  .number()
  .finite()
  .min(0)
  .max(10000000)
  .refine(
    (value) => Math.abs(value * 100 - Math.round(value * 100)) < 0.000001,
    "Prices support two decimal places.",
  );

export const menuItemSchema = z
  .object({
    id,
    category: id,
    name: z.string().trim().min(1).max(100),
    description: z.string().max(500),
    price: itemPriceSchema,
    // Optional fields keep existing menus and imports valid without backfilling data.
    offer: z.boolean().optional(),
    offerPrice: itemPriceSchema.optional(),
    youtubeVideoId: z
      .string()
      .regex(youtubeIdPattern, "Invalid YouTube video ID.")
      .optional(),
    image: uploadedImage,
    available: z.boolean(),
    label: z.enum(["", "Popular","Non-Veg", "Veg", "Vegan", "New"]),
  })
  .strict()
  .superRefine((item, context) => {
    if (
      item.offer &&
      (item.offerPrice === undefined || item.offerPrice >= item.price)
    ) {
      context.addIssue({
        code: "custom",
        path: ["offerPrice"],
        message: "Enter an offer price lower than the regular price.",
      });
    }
  });
export const currencySchema = z.enum(["NPR", "USD", "INR", "EUR", "GBP"]);
export const venueContactNumberSchema = z
  .string()
  .trim()
  .max(40)
  .regex(/^[+0-9().\s-]*$/)
  .refine(
    (value) => !value || /\d/.test(value),
    "Enter a valid contact number.",
  )
  .default("");
export const venueWebsiteSchema = z
  .string()
  .trim()
  .max(2048)
  .refine(
    (value) => !value || !socialUrlError(value),
    "Use a full HTTPS website link.",
  )
  .default("");
export const restaurantSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    tagline: z.string().max(160),
    description: z.string().max(500),
    address: z.string().max(200),
    wifi: z.string().max(100),
    wifiPassword: z.string().max(100),
    contactNumber: venueContactNumberSchema,
    website: venueWebsiteSchema,
    currency: currencySchema,
    hours: z.string().max(160),
    accent: color,
  })
  .strict();
export const qrSchema = z
  .object({
    template: z.enum(qrTemplates.map((template) => template.id)),
    color,
    heading: z.string().max(60),
    subtitle: z.string().max(100),
    baseUrl: z
      .string()
      .max(250)
      .refine((value) => {
        try {
          const url = new URL(value);
          return (
            ["https:", "http:"].includes(url.protocol) &&
            url.pathname === "/" &&
            !url.search &&
            !url.hash &&
            !url.username &&
            !url.password
          );
        } catch {
          return value === "";
        }
      }, "Use a base origin without a path."),
  })
  .strict();
const socialUrlSchema = z
  .string()
  .trim()
  .max(2048)
  .refine(
    (value) => !value || !socialUrlError(value),
    "Use a full HTTPS link without sign-in details.",
  );
export const socialQrSchema = z
  .object({
    platform: z.enum(socialPlatforms.map(({ id }) => id)),
    links: z
      .object({
        instagram: socialUrlSchema,
        facebook: socialUrlSchema,
        tiktok: socialUrlSchema,
        youtube: socialUrlSchema,
        whatsapp: socialUrlSchema,
        website: socialUrlSchema,
      })
      .strict(),
    displayPlatforms: z
      .array(z.enum(socialPlatforms.map(({ id }) => id)))
      .max(4)
      .optional(),
    design: qrSchema,
  })
  .strict()
  .superRefine((socialQr, context) => {
    if (
      socialQr.displayPlatforms &&
      new Set(socialQr.displayPlatforms).size !==
        socialQr.displayPlatforms.length
    ) {
      context.addIssue({
        code: "custom",
        path: ["displayPlatforms"],
        message: "Printed social icons must be unique.",
      });
    }
    for (const platform of socialQr.displayPlatforms ?? []) {
      if (
        !socialQr.links[platform].trim() ||
        socialUrlError(socialQr.links[platform])
      ) {
        context.addIssue({
          code: "custom",
          path: ["displayPlatforms"],
          message: `Add a valid ${platform} link before printing its icon.`,
        });
      }
    }
  });
export const advertisementSchema = z
  .object({
    enabled: z.boolean(),
    format: z.enum(["card", "banner", "text", "feature"]).optional(),
    placement: z.enum(["top", "middle", "bottom"]).optional(),
    headline: z.string().trim().max(80),
    message: z.string().trim().max(180),
    image: uploadedImage,
    link: venueWebsiteSchema,
  })
  .strict()
  .superRefine((ad, context) => {
    if ((ad.format === "banner" || ad.format === "feature") && !ad.image) {
      context.addIssue({
        code: "custom",
        path: ["image"],
        message: "Upload an image for your banner.",
      });
    } else if (ad.format !== "banner" && !ad.headline) {
      context.addIssue({
        code: "custom",
        path: ["headline"],
        message: "Enter an ad headline.",
      });
    }
  })
  .transform((ad) => {
    if (ad.format === "banner") return { ...ad, message: "" };
    if (ad.format === "text") return { ...ad, image: "" };
    return ad;
  });
export type Advertisement = z.infer<typeof advertisementSchema>;

export const menuSchema = z
  .object({
    id,
    restaurant: restaurantSchema,
    categories: z
      .array(z.object({ id, name: z.string().trim().min(1).max(60) }).strict())
      .min(1)
      .max(30),
    items: z.array(menuItemSchema).max(500),
    qr: qrSchema,
    wifiQr: qrSchema.optional(),
    socialQr: socialQrSchema.optional(),
    advertisement: advertisementSchema.optional(),
  })
  .strict()
  .superRefine((menu, context) => {
    const categories = new Set(menu.categories.map((category) => category.id));
    if (categories.size !== menu.categories.length)
      context.addIssue({
        code: "custom",
        message: "Category IDs must be unique.",
      });
    if (new Set(menu.items.map((item) => item.id)).size !== menu.items.length)
      context.addIssue({ code: "custom", message: "Item IDs must be unique." });
    if (menu.items.some((item) => !categories.has(item.category)))
      context.addIssue({
        code: "custom",
        message: "Every item must belong to a category.",
      });
  });
export type Menu = z.infer<typeof menuSchema>;
export type Restaurant = Menu["restaurant"];
export type MenuItem = Menu["items"][number];
export type Category = Menu["categories"][number];
export type QrDesign = Menu["qr"];
export type Currency = Restaurant["currency"];
export type SocialQr = z.infer<typeof socialQrSchema>;
export type PublicMenu = Omit<Menu, "qr" | "wifiQr" | "socialQr">;
export interface MenuState {
  draft: Menu;
  published: Menu | null;
  publishedAt: string | null;
  revision: number;
}
export interface PublicMenuResponse {
  orderLocation?: OrderLocation | null;
  menu: PublicMenu;
  publishedAt: string;
  feedbackEnabled: boolean;
  orderingEnabled: boolean;
  socialLinks: PublicSocialLink[];
}
export interface Venue {
  id: string;
  name: string;
}
export interface User {
  plan: import("./plan.js").AccountPlan;
  id: string;
  name: string;
  email: string;
}
export interface AuthSession {
  user: User;
  venues: Venue[];
  csrfToken: string;
}
export const createVenueSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    currency: currencySchema.default("NPR"),
  })
  .strict();
export const revisionSchema = z
  .object({ revision: z.number().int().positive() })
  .strict();
export const saveMenuSchema = revisionSchema.extend({ menu: menuSchema });
export function emptyMenu(
  id: string,
  name: string,
  currency: Currency,
  publicUrl: string,
): Menu {
  return {
    id,
    restaurant: {
      name,
      currency,
      tagline: "",
      description: "",
      address: "",
      wifi: "",
      wifiPassword: "",
      contactNumber: "",
      website: "",
      hours: "",
      accent: "#284f46",
    },
    categories: [
      { id: "food", name: "Food" },
      { id: "drinks", name: "Drinks" },
    ],
    items: [],
    qr: {
      template: "classic",
      color: "#243e37",
      heading: "View Our Menu",
      subtitle: "Scan to view dishes and prices.",
      baseUrl: publicUrl,
    },
  };
}

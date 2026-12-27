import {
  listLocations,
  editLocations,
  saveLocation,
  retireLocation,
} from "./order-locations.js";
import {
  locationInputSchema,
  locationEditSchema,
  locationIdSchema,
  type OrderLocation,
} from "../shared/order-locations.js";
import {
  cancelGuestOrder,
  changeOrderStatus,
  orderInbox,
  placeOrder,
  readReceipt,
  setOrdering,
} from "./orders.js";
import {
  orderCursorSchema,
  orderRequestSchema,
  orderStatusSchema,
} from "../shared/orders.js";
import express, {
  type ErrorRequestHandler,
  type RequestHandler,
} from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import pino from "pino";
import { ipKeyGenerator } from "express-rate-limit";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { ZodError } from "zod";
import sharp from "sharp";
import type { Database } from "./database.js";
import type { Config } from "./config.js";
import { authService } from "./auth.js";
import { vendorAuthService } from "./vendor-auth.js";
import { googleProvider, hashToken, type GoogleProvider } from "./google.js";
import { AppError } from "./errors.js";
import {
  createVenueSchema,
  revisionSchema,
  saveMenuSchema,
  type Menu,
} from "../shared/menu.js";
import { analyticsDaysSchema } from "../shared/analytics.js";
import { planLimits, planNames } from "../shared/plan.js";
import {
  feedbackEnabledSchema,
  feedbackIdSchema,
  feedbackMessageSchema,
  feedbackOffsetSchema,
} from "../shared/feedback.js";
import {
  vendorBanSchema,
  vendorPlanSchema,
  vendorCustomerIdSchema,
  vendorCustomerListSchema,
  vendorCustomerUpdateSchema,
  vendorLoginSchema,
  vendorVenueIdSchema,
  vendorVenueUpdateSchema,
} from "../shared/vendor.js";
import { publicSocialLinks } from "../shared/social.js";
import { itemsForGuestPlan } from "../shared/youtube.js";
import type { AccountPlan } from "../shared/plan.js";

export function createApp(
  config: Config,
  db: Database,
  google: GoogleProvider = googleProvider(config),
) {
  const app = express();
  const logger = pino({ level: config.LOG_LEVEL });
  const auth = authService(db, config, google);
  const vendorAuth = vendorAuthService(config, db);
  app.disable("x-powered-by");
  app.disable("etag");
  app.set("trust proxy", config.TRUST_PROXY || false);
  app.use((_req, res, next) => {
    res.locals.requestId = randomUUID();
    res.set("X-Request-ID", res.locals.requestId);
    next();
  });
  app.use(
    pinoHttp({
      logger,
      genReqId: (_req, res) => res.locals.requestId as string,
      serializers: {
        req: (req) => ({
          id: req.id,
          method: req.method,
          path: String(req.url).split("?")[0],
        }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
      autoLogging: {
        ignore: (req) => req.url?.startsWith("/health/") ?? false,
      },
    }),
  );
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: [
            "'self'",
            "'unsafe-inline'",
            "https://fonts.googleapis.com",
          ],
          fontSrc: ["'self'", "https://fonts.gstatic.com"],
          imgSrc: ["'self'", "data:", "blob:"],
          connectSrc: config.production
            ? ["'self'", "https://api.frankfurter.dev"]
            : ["'self'", "ws:", "wss:", "https://api.frankfurter.dev"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          frameSrc: ["https://www.youtube-nocookie.com"],
          formAction: ["'self'"],
          upgradeInsecureRequests: config.production ? [] : null,
        },
      },
      strictTransportSecurity: config.production ? { maxAge: 31536000 } : false,
      referrerPolicy: { policy: "no-referrer" },
    }),
  );
  app.get("/health/live", (_req, res) => res.json({ status: "ok" }));
  app.get("/health/ready", async (_req, res) => {
    try {
      await db.ready();
      res.json({ status: "ready" });
    } catch {
      res.status(503).json({ status: "unavailable" });
    }
  });
  app.use((req, _res, next) => {
    if (config.production && !req.secure)
      throw new AppError(426, "HTTPS is required.", "HTTPS_REQUIRED");
    next();
  });
  app.use("/api", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.get("/api/internal/cleanup", async (req, res) => {
    if (!config.CRON_SECRET)
      throw new AppError(
        503,
        "Scheduled cleanup is not configured.",
        "NOT_CONFIGURED",
      );
    const actual = hashToken(req.get("authorization") || "");
    const expected = hashToken(`Bearer ${config.CRON_SECRET}`);
    if (!timingSafeEqual(Buffer.from(actual), Buffer.from(expected)))
      throw new AppError(401, "Unauthorized.", "UNAUTHORIZED");
    await db.cleanup();
    res.json({ status: "ok" });
  });
  app.use(express.json({ limit: "300kb" }));
  const limit =
    (prefix: string, count: number, windowMs: number): RequestHandler =>
    async (req, res, next) => {
      const key = `${prefix}:${hashToken(res.locals.session?.user.id ?? ipKeyGenerator(req.ip || req.socket.remoteAddress || "unknown"))}`;
      const result = await db.rateLimit(key, count, windowMs);
      if (!result.allowed) {
        res.set("Retry-After", String(result.retryAfter));
        throw new AppError(
          429,
          "Too many requests. Please try again shortly.",
          "RATE_LIMITED",
        );
      }
      next();
    };
  app.use("/api", limit("api", 600, 300000));
  app.get(
    "/api/account/plan",
    auth.requireSession,
    limit("owner", 180, 60000),
    async (_req, res) => {
      res.json(await db.accountPlan(res.locals.session!.user.id));
    },
  );
  const vendor = express.Router();
  const vendorLoginLimit: RequestHandler = async (req, res, next) => {
    const ip = ipKeyGenerator(req.ip || req.socket.remoteAddress || "unknown");
    const result = await db.rateLimit(
      `vendor-login:${hashToken(ip)}`,
      10,
      900000,
    );
    if (!result.allowed) {
      res.set("Retry-After", String(result.retryAfter));
      throw new AppError(
        429,
        "Too many sign-in attempts. Try again later.",
        "RATE_LIMITED",
      );
    }
    next();
  };
  vendor.post(
    "/auth/login",
    vendorLoginLimit,
    vendorAuth.requireOrigin,
    async (req, res) => {
      req.body = vendorLoginSchema.parse(req.body);
      await vendorAuth.login(req, res);
    },
  );
  vendor.get("/auth/session", vendorAuth.requireSession, (_req, res) =>
    vendorAuth.session(res),
  );
  vendor.post(
    "/auth/logout",
    vendorAuth.requireSession,
    vendorAuth.csrf,
    vendorAuth.logout,
  );
  vendor.get("/overview", vendorAuth.requireSession, async (_req, res) => {
    res.json(await db.vendorOverview());
  });
  vendor.get("/customers", vendorAuth.requireSession, async (req, res) => {
    const query = vendorCustomerListSchema.parse({
      q: req.query.q ?? "",
      status: req.query.status ?? "all",
      limit: req.query.limit ?? "25",
      offset: req.query.offset ?? "0",
    });
    res.json(
      await db.vendorCustomers(
        query.q,
        query.status,
        query.limit,
        query.offset,
      ),
    );
  });
  vendor.get(
    "/customers/:customerId",
    vendorAuth.requireSession,
    async (req, res) => {
      const customerId = vendorCustomerIdSchema.parse(
        String(req.params.customerId),
      );
      res.json(await db.vendorCustomerDetail(customerId));
    },
  );
  vendor.put(
    "/customers/:customerId/plan",
    vendorAuth.requireSession,
    vendorAuth.csrf,
    async (req, res) => {
      const id = vendorCustomerIdSchema.parse(req.params.customerId);
      const { plan } = vendorPlanSchema.parse(req.body);
      await db.vendorSetPlan(id, plan);
      res.sendStatus(204);
    },
  );
  vendor.patch(
    "/customers/:customerId",
    vendorAuth.requireSession,
    vendorAuth.csrf,
    async (req, res) => {
      const customerId = vendorCustomerIdSchema.parse(
        String(req.params.customerId),
      );
      const { displayName } = vendorCustomerUpdateSchema.parse(req.body);
      await db.vendorUpdateCustomerName(customerId, displayName);
      res.sendStatus(204);
    },
  );
  vendor.post(
    "/customers/:customerId/ban",
    vendorAuth.requireSession,
    vendorAuth.csrf,
    async (req, res) => {
      const customerId = vendorCustomerIdSchema.parse(
        String(req.params.customerId),
      );
      const { reason } = vendorBanSchema.parse(req.body);
      await db.vendorSetCustomerBanned(customerId, true, reason);
      res.sendStatus(204);
    },
  );
  vendor.post(
    "/customers/:customerId/unban",
    vendorAuth.requireSession,
    vendorAuth.csrf,
    async (req, res) => {
      const customerId = vendorCustomerIdSchema.parse(
        String(req.params.customerId),
      );
      await db.vendorSetCustomerBanned(customerId, false);
      res.sendStatus(204);
    },
  );
  vendor.put(
    "/venues/:venueId/profile",
    vendorAuth.requireSession,
    vendorAuth.csrf,
    async (req, res) => {
      const venueId = vendorVenueIdSchema.parse(String(req.params.venueId));
      const profile = vendorVenueUpdateSchema.parse(req.body);
      res.json(await db.vendorUpdateVenueProfile(venueId, profile));
    },
  );
  vendor.get("/activity", vendorAuth.requireSession, async (_req, res) => {
    res.json(await db.vendorAudit());
  });
  app.use("/api/vendor", vendor);
  app.get("/api/auth/google", limit("oauth", 20, 900000), auth.begin);
  app.get(
    "/api/auth/google/callback",
    limit("oauth-callback", 40, 900000),
    auth.callback,
  );
  app.get("/api/auth/session", auth.requireSession, async (_req, res) => {
    const session = res.locals.session!;
    res.json({
      user: session.user,
      venues: await db.venues(session.user.id),
      csrfToken: session.csrfToken,
    });
  });
  app.post("/api/auth/logout", auth.requireSession, auth.csrf, auth.logout);
  app.get("/api/public/:id/social", async (req, res) => {
    const result = await db.pool.query<{
      venue_name: string;
      social_links: Record<string, string> | null;
    }>(
      `SELECT COALESCE(venue.draft->'restaurant'->>'name','Venue') AS venue_name,
              venue.draft->'socialQr'->'links' AS social_links
       FROM venues venue JOIN users owner ON owner.id=venue.owner_id
       WHERE venue.id=$1 AND owner.banned_at IS NULL`,
      [req.params.id],
    );
    const row = result.rows[0];
    const links = publicSocialLinks(row?.social_links);
    if (!row || links.length === 0)
      throw new AppError(
        404,
        "These social links could not be found.",
        "NOT_FOUND",
      );
    res.json({ venueName: row.venue_name, links });
  });
  app.get("/api/public/:id", async (req, res) => {
    const scan = locationIdSchema.safeParse(req.query.location);
    const result = await db.pool.query<{
      published: Menu;
      plan: AccountPlan;
      published_at: Date;
      feedback_enabled: boolean;
      ordering_enabled: boolean;
      location: OrderLocation | null;
      social_links: Record<string, string> | null;
    }>(
      `SELECT owner.plan,venue.published,venue.published_at,venue.feedback_enabled,venue.ordering_enabled,
              CASE WHEN l.id IS NOT NULL THEN json_build_object('id',l.id,'name',l.name) END AS location,
              venue.draft->'socialQr'->'links' AS social_links
       FROM venues venue JOIN users owner ON owner.id=venue.owner_id
       LEFT JOIN order_locations l ON l.venue_id=venue.id AND l.id=$2::uuid AND l.active AND owner.plan='pro'
       WHERE venue.id=$1 AND venue.published IS NOT NULL AND owner.banned_at IS NULL`,
      [req.params.id, scan.success ? scan.data : null],
    );
    const row = result.rows[0];
    if (!row)
      throw new AppError(404, "This menu could not be found.", "NOT_FOUND");
    const {
      qr: _qr,
      wifiQr: _wifiQr,
      socialQr: _socialQr,
      advertisement,
      ...menu
    } = row.published;
    res.json({
      menu: {
        ...menu,
        ...(row.plan === "pro" && advertisement?.enabled
          ? { advertisement }
          : {}),
        restaurant: menu.restaurant.wifi.trim()
          ? menu.restaurant
          : { ...menu.restaurant, wifi: "", wifiPassword: "" },
        items: itemsForGuestPlan(
          menu.items.filter((item) => item.available),
          row.plan,
        ),
      },
      ...(req.query.location !== undefined
        ? { orderLocation: row.location }
        : {}),
      publishedAt: row.published_at.toISOString(),
      feedbackEnabled: row.feedback_enabled,
      orderingEnabled: row.plan === "pro" && row.ordering_enabled,
      socialLinks: publicSocialLinks(row.social_links),
    });
  });
  app.post(
    "/api/public/:id/orders",
    limit("place-order", 30, 60000),
    async (req, res) => {
      res
        .status(201)
        .json(
          await placeOrder(
            db,
            String(req.params.id),
            orderRequestSchema.parse(req.body),
          ),
        );
    },
  );
  app.post(
    "/api/public/:id/orders/cancel",
    limit("cancel-order", 30, 60000),
    async (req, res) => {
      const requestId = orderRequestSchema.shape.requestId.parse(
        req.body?.requestId,
      );
      res.json(await cancelGuestOrder(db, String(req.params.id), requestId));
    },
  );
  app.post("/api/public/:id/orders/receipt", async (req, res) => {
    const requestId = orderRequestSchema.shape.requestId.parse(
      req.body?.requestId,
    );
    res.json(await readReceipt(db, String(req.params.id), requestId));
  });
  app.post(
    "/api/public/:id/feedback",
    limit("feedback", 3, 600000),
    async (req, res) => {
      const { message, fullName } = feedbackMessageSchema.parse(req.body);
      if (
        !(await db.submitVenueFeedback(
          String(req.params.id),
          message,
          fullName,
        ))
      )
        throw new AppError(
          404,
          "Feedback is not available for this menu.",
          "NOT_FOUND",
        );
      res.sendStatus(204);
    },
  );
  app.post("/api/public/:id/view", async (req, res) => {
    if (!(await db.recordMenuView(String(req.params.id))))
      throw new AppError(404, "This menu could not be found.", "NOT_FOUND");
    res.sendStatus(204);
  });
  const owner = express.Router();
  owner.use(auth.requireSession, auth.csrf, limit("owner", 180, 60000));
  owner.post("/", async (req, res) => {
    const data = createVenueSchema.parse(req.body);
    res
      .status(201)
      .json(
        await db.createVenue(
          res.locals.session!.user.id,
          data.name,
          data.currency,
          config.PUBLIC_URL,
        ),
      );
  });
  owner.get("/:id/menu", async (req, res) =>
    res.json(await db.menu(String(req.params.id), res.locals.session!.user.id)),
  );
  owner.get("/:id/analytics", async (req, res) => {
    const days = analyticsDaysSchema.parse(req.query.days ?? "30");
    res.json(
      await db.venueAnalytics(
        String(req.params.id),
        res.locals.session!.user.id,
        days,
      ),
    );
  });
  owner.get("/:id/order-locations", async (req, res) =>
    res.json(
      await listLocations(
        db,
        String(req.params.id),
        res.locals.session!.user.id,
      ),
    ),
  );
  owner.put("/:id/order-locations", async (req, res) =>
    res.json(
      await editLocations(
        db,
        String(req.params.id),
        res.locals.session!.user.id,
        locationEditSchema.parse(req.body),
      ),
    ),
  );
  owner.post("/:id/order-locations", async (req, res) =>
    res
      .status(201)
      .json(
        await saveLocation(
          db,
          String(req.params.id),
          res.locals.session!.user.id,
          locationInputSchema.parse(req.body).name,
        ),
      ),
  );
  owner.put("/:id/order-locations/:locationId", async (req, res) =>
    res.json(
      await saveLocation(
        db,
        String(req.params.id),
        res.locals.session!.user.id,
        locationInputSchema.parse(req.body).name,
        locationIdSchema.parse(req.params.locationId),
      ),
    ),
  );
  owner.delete("/:id/order-locations/:locationId", async (req, res) => {
    await retireLocation(
      db,
      String(req.params.id),
      res.locals.session!.user.id,
      locationIdSchema.parse(req.params.locationId),
    );
    res.sendStatus(204);
  });
  owner.get("/:id/orders", async (req, res) => {
    res.json(
      await orderInbox(
        db,
        String(req.params.id),
        res.locals.session!.user.id,
        req.query.view === "history",
        feedbackOffsetSchema.parse(req.query.offset),
        orderCursorSchema.parse(req.query.cursor),
      ),
    );
  });
  owner.post("/:id/orders", async (req, res) => {
    res
      .status(201)
      .json(
        await placeOrder(
          db,
          String(req.params.id),
          orderRequestSchema.parse(req.body),
          res.locals.session!.user.id,
        ),
      );
  });
  owner.put("/:id/orders/enabled", async (req, res) => {
    const { enabled } = feedbackEnabledSchema.parse(req.body);
    await setOrdering(
      db,
      String(req.params.id),
      res.locals.session!.user.id,
      enabled,
    );
    res.json({ enabled });
  });
  owner.put("/:id/orders/:orderId/status", async (req, res) => {
    await changeOrderStatus(
      db,
      String(req.params.id),
      res.locals.session!.user.id,
      orderRequestSchema.shape.requestId.parse(req.params.orderId),
      orderStatusSchema.exclude(["new", "cancelled"]).parse(req.body?.status),
    );
    res.sendStatus(204);
  });
  owner.get("/:id/feedback", async (req, res) => {
    const offset = feedbackOffsetSchema.parse(req.query.offset);
    res.json(
      await db.venueFeedback(
        String(req.params.id),
        res.locals.session!.user.id,
        offset,
      ),
    );
  });
  owner.put("/:id/feedback/enabled", async (req, res) => {
    const { enabled } = feedbackEnabledSchema.parse(req.body);
    res.json({
      enabled: await db.setFeedbackEnabled(
        String(req.params.id),
        res.locals.session!.user.id,
        enabled,
      ),
    });
  });
  owner.post("/:id/feedback/:feedbackId/read", async (req, res) => {
    const feedbackId = feedbackIdSchema.parse(String(req.params.feedbackId));
    const readAt = await db.markVenueFeedbackRead(
      String(req.params.id),
      feedbackId,
      res.locals.session!.user.id,
    );
    res.json({ readAt });
  });
  owner.put("/:id/menu", async (req, res) => {
    const data = saveMenuSchema.parse(req.body);
    res.json(
      await db.save(
        String(req.params.id),
        res.locals.session!.user.id,
        data.menu,
        data.revision,
        config.PUBLIC_URL,
      ),
    );
  });
  owner.post("/:id/publish", async (req, res) => {
    const { revision } = revisionSchema.parse(req.body);
    res.json(
      await db.publish(
        String(req.params.id),
        res.locals.session!.user.id,
        revision,
      ),
    );
  });
  owner.post(
    "/:id/images",
    limit("upload", 20, 600000),
    express.raw({
      type: ["image/jpeg", "image/png", "image/webp"],
      limit: "2mb",
    }),
    async (req, res) => {
      const venueId = String(req.params.id);
      const userId = res.locals.session!.user.id;
      await db.menu(venueId, userId);
      if (!Buffer.isBuffer(req.body) || !req.body.length)
        throw new AppError(
          400,
          "Upload a JPG, PNG, or WebP image under 2 MB.",
          "INVALID_IMAGE",
        );
      let data: Buffer;
      try {
        const image = sharp(req.body, {
          limitInputPixels: 20000000,
          animated: false,
        });
        const metadata = await image.metadata();
        if (
          !["jpeg", "png", "webp"].includes(metadata.format) ||
          (metadata.pages ?? 1) > 1
        )
          throw new Error("Unsupported image.");
        data = await image
          .rotate()
          .resize({
            width: 1600,
            height: 1600,
            fit: "inside",
            withoutEnlargement: true,
          })
          .webp({ quality: 90, effort: 5, smartSubsample: true })
          .toBuffer();
        if (data.length > 1500000) throw new Error("Image too large.");
      } catch {
        throw new AppError(
          400,
          "That file is not a supported photo. Choose a JPG, PNG, or WebP under 2 MB and 20 megapixels.",
          "INVALID_IMAGE",
        );
      }
      const id = randomUUID();
      const { imagesUsed, imagesLimit } = await db.transaction(
        async (client) => {
          await db.lockVenue(client, venueId, userId);
          const plan = await db.lockAccountPlan(client, userId);
          const limits = planLimits[plan];
          const quota = await client.query<{
            account_images: string;
            venue_bytes: string;
          }>(
            `SELECT
             (SELECT count(*)::text FROM uploads
              JOIN venues ON venues.id=uploads.venue_id
              WHERE venues.owner_id=$2) AS account_images,
             (SELECT COALESCE(sum(size),0)::text FROM uploads
              WHERE venue_id=$1) AS venue_bytes`,
            [venueId, userId],
          );
          if (Number(quota.rows[0]!.account_images) >= limits.images)
            throw new AppError(
              429,
              `Your ${planNames[plan]} plan includes ${limits.images} menu photos across all venues.`,
              "IMAGE_LIMIT",
            );
          if (
            Number(quota.rows[0]!.venue_bytes) + data.length >
            limits.venueBytes
          )
            throw new AppError(
              429,
              "This venue has reached its photo storage limit.",
              "STORAGE_LIMIT",
            );
          await client.query(
            "INSERT INTO uploads(id,venue_id,data,size) VALUES($1,$2,$3,$4)",
            [id, venueId, data, data.length],
          );
          return {
            imagesUsed: Number(quota.rows[0]!.account_images) + 1,
            imagesLimit: limits.images,
          };
        },
      );
      res.status(201).json({
        url: `/uploads/${id}.webp`,
        imagesUsed,
        imagesLimit,
        limitReached: imagesUsed >= imagesLimit,
      });
    },
  );
  app.use("/api/venues", owner);
  app.get("/uploads/:file", limit("images", 1200, 300000), async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    const match =
      /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.webp$/.exec(
        String(req.params.file),
      );
    if (!match) throw new AppError(404, "Image not found.", "NOT_FOUND");
    const session = await auth.session(req);
    const result = await db.pool.query<{ data: Buffer; public: boolean }>(
      `SELECT uploads.data, visibility.public
       FROM uploads JOIN venues ON venues.id=uploads.venue_id
       JOIN users owner ON owner.id=venues.owner_id
       CROSS JOIN LATERAL (SELECT COALESCE(venues.published->'items' @>
         jsonb_build_array(jsonb_build_object('image',$2::text,'available',true)),false)
         OR (owner.plan='pro' AND COALESCE(venues.published->'advertisement' @>
             jsonb_build_object('image',$2::text,'enabled',true),false)) AS public) visibility
       WHERE uploads.id=$1 AND owner.banned_at IS NULL
         AND (venues.owner_id=$3::uuid OR visibility.public)`,
      [match[1], `/uploads/${req.params.file}`, session?.user.id ?? null],
    );
    const image = result.rows[0];
    if (!image) throw new AppError(404, "Image not found.", "NOT_FOUND");
    if (image.public) {
      res
        .set("Cache-Control", "private, no-cache")
        .set("ETag", `"${match[1]}"`);
      if (req.fresh) return res.status(304).end();
    }
    res.type("image/webp").send(image.data);
  });
  app.use("/api", (_req, _res) => {
    throw new AppError(404, "Endpoint not found.", "NOT_FOUND");
  });
  const handleError: ErrorRequestHandler = (
    error: unknown,
    req,
    res,
    _next,
  ) => {
    if (res.headersSent) return;
    let status = 500;
    let message = "Something went wrong. Please try again.";
    let code = "INTERNAL_ERROR";
    if (error instanceof AppError) {
      status = error.status;
      message = error.message;
      code = error.code;
    } else if (error instanceof ZodError) {
      status = 400;
      message = error.issues[0]?.message || "Invalid request.";
      code = "INVALID_INPUT";
    } else if (typeof error === "object" && error && "type" in error) {
      if (error.type === "entity.too.large") {
        status = 413;
        message = "The request is too large.";
        code = "PAYLOAD_TOO_LARGE";
      }
      if (error.type === "entity.parse.failed") {
        status = 400;
        message = "Invalid JSON request.";
        code = "INVALID_JSON";
      }
    }
    if (status === 500)
      req.log.error(
        { err: error, requestId: res.locals.requestId },
        "Request failed",
      );
    res
      .status(status)
      .json({ error: message, code, requestId: res.locals.requestId });
  };
  return { app, logger, handleError };
}

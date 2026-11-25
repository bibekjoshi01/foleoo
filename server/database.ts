import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { randomUUID } from "node:crypto";
import type { Config } from "./config.js";
import type { Menu, MenuState, Venue } from "../shared/menu.js";
import type {
  AnalyticsDays,
  VenueAnalyticsResponse,
} from "../shared/analytics.js";
import type {
  VenueFeedbackItem,
  VenueFeedbackResponse,
} from "../shared/feedback.js";
import { freePlanLimits } from "../shared/plan.js";
import type { AccountPlanResponse } from "../shared/plan.js";
import { emptyMenu } from "../shared/menu.js";
import { AppError } from "./errors.js";

const migrations = [
  {
    version: 1,
    sql: `
      CREATE TABLE users (id uuid PRIMARY KEY, google_sub text NOT NULL UNIQUE, email text NOT NULL, name text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
      CREATE TABLE venues (id text PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, draft jsonb NOT NULL CHECK(jsonb_typeof(draft) = 'object'), published jsonb, published_at timestamptz, revision integer NOT NULL DEFAULT 1 CHECK(revision > 0), created_at timestamptz NOT NULL DEFAULT now());
      CREATE INDEX venues_owner ON venues(owner_id);
      CREATE TABLE sessions (token_hash text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, csrf_token text NOT NULL, expires_at timestamptz NOT NULL, last_seen timestamptz NOT NULL DEFAULT now());
      CREATE INDEX sessions_expiry ON sessions(expires_at);
      CREATE TABLE auth_flows (state_hash text PRIMARY KEY, code_verifier text NOT NULL, nonce text NOT NULL, expires_at timestamptz NOT NULL);
      CREATE TABLE uploads (id uuid PRIMARY KEY, venue_id text NOT NULL REFERENCES venues(id) ON DELETE CASCADE, data bytea NOT NULL, size integer NOT NULL CHECK(size > 0 AND size <= 1500000), created_at timestamptz NOT NULL DEFAULT now());
      CREATE INDEX uploads_venue ON uploads(venue_id);
      CREATE TABLE rate_limits (key text PRIMARY KEY, count integer NOT NULL, reset_at timestamptz NOT NULL);
      CREATE INDEX rate_limits_expiry ON rate_limits(reset_at);
      CREATE TABLE audit_events (id bigserial PRIMARY KEY, user_id uuid REFERENCES users(id) ON DELETE SET NULL, venue_id text REFERENCES venues(id) ON DELETE SET NULL, action text NOT NULL, revision integer, created_at timestamptz NOT NULL DEFAULT now());
    `,
  },
  {
    version: 2,
    sql: `
      CREATE TABLE venue_analytics_daily (
        venue_id text NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
        day date NOT NULL,
        metric text NOT NULL CHECK (metric ~ '^[a-z][a-z0-9_]{0,63}$'),
        total bigint NOT NULL DEFAULT 0 CHECK (total >= 0),
        PRIMARY KEY (venue_id, day, metric)
      );
      CREATE INDEX venue_analytics_daily_rollup ON venue_analytics_daily(day, metric);
    `,
  },
  {
    version: 3,
    sql: `
      ALTER TABLE venues ADD COLUMN feedback_enabled boolean NOT NULL DEFAULT false;
      CREATE TABLE venue_feedback (
        id uuid PRIMARY KEY,
        venue_id text NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
        message text NOT NULL CHECK (char_length(btrim(message)) BETWEEN 1 AND 2000),
        created_at timestamptz NOT NULL DEFAULT now(),
        read_at timestamptz
      );
      CREATE INDEX venue_feedback_inbox ON venue_feedback(venue_id, created_at DESC, id DESC);
    `,
  },
] as const;

export class Database {
  readonly pool: Pool;
  constructor(
    config: Pick<
      Config,
      "DATABASE_URL" | "DATABASE_SSL" | "DATABASE_CA" | "DB_POOL_SIZE"
    >,
    schema?: string,
  ) {
    if (schema && !/^[a-z0-9_]+$/.test(schema))
      throw new Error("Invalid database schema.");
    this.pool = new Pool({
      ...(schema ? { options: `-c search_path=${schema}` } : {}),
      connectionString: config.DATABASE_URL,
      max: config.DB_POOL_SIZE,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 30000,
      statement_timeout: 10000,
      query_timeout: 15000,
      application_name: "folio",
      ssl:
        config.DATABASE_SSL === "verify-full"
          ? {
              rejectUnauthorized: true,
              ...(config.DATABASE_CA
                ? { ca: config.DATABASE_CA.replace(/\\n/g, "\n") }
                : {}),
            }
          : false,
    });
  }
  async transaction<T>(
    operation: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await operation(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
  async migrate() {
    await this.transaction(async (client) => {
      await client.query("SELECT pg_advisory_xact_lock(724124319)");
      await client.query(
        "CREATE TABLE IF NOT EXISTS schema_migrations (version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
      );
      const applied = new Set(
        (
          await client.query<{ version: number }>(
            "SELECT version FROM schema_migrations ORDER BY version",
          )
        ).rows.map((row) => row.version),
      );
      const latestKnown = migrations.at(-1)!.version;
      if ([...applied].some((version) => version > latestKnown))
        throw new Error("Database schema is newer than this application.");
      for (const migration of migrations) {
        if (applied.has(migration.version)) continue;
        if (migration.version > 1 && !applied.has(migration.version - 1))
          throw new Error("Database migration history has a missing version.");
        await client.query(migration.sql);
        await client.query(
          "INSERT INTO schema_migrations(version) VALUES($1)",
          [migration.version],
        );
        applied.add(migration.version);
      }
    });
  }
  async ready() {
    await this.pool.query("SELECT 1");
  }
  close() {
    return this.pool.end();
  }
  async cleanup() {
    await this.pool.query(
      "DELETE FROM sessions WHERE expires_at < now() OR last_seen < now() - interval '24 hours'",
    );
    await this.pool.query("DELETE FROM auth_flows WHERE expires_at < now()");
    await this.pool.query("DELETE FROM rate_limits WHERE reset_at < now()");
    await this.pool.query(
      "DELETE FROM audit_events WHERE created_at < now() - interval '180 days'",
    );
  }
  async rateLimit(key: string, limit: number, windowMs: number) {
    const result = await this.pool.query<{ count: number; reset_at: Date }>(
      `INSERT INTO rate_limits(key, count, reset_at) VALUES($1, 1, now() + $2 * interval '1 millisecond') ON CONFLICT(key) DO UPDATE SET count = CASE WHEN rate_limits.reset_at <= now() THEN 1 ELSE rate_limits.count + 1 END, reset_at = CASE WHEN rate_limits.reset_at <= now() THEN EXCLUDED.reset_at ELSE rate_limits.reset_at END RETURNING count, reset_at`,
      [key, windowMs],
    );
    const row = result.rows[0]!;
    return {
      allowed: row.count <= limit,
      retryAfter: Math.max(
        1,
        Math.ceil((row.reset_at.getTime() - Date.now()) / 1000),
      ),
    };
  }
  async venues(userId: string): Promise<Venue[]> {
    return (
      await this.pool.query<Venue>(
        "SELECT id, draft->'restaurant'->>'name' AS name FROM venues WHERE owner_id=$1 ORDER BY created_at",
        [userId],
      )
    ).rows;
  }
  async recordMenuView(venueId: string): Promise<boolean> {
    const result = await this.pool.query(
      `INSERT INTO venue_analytics_daily(venue_id,day,metric,total)
       SELECT id,(now() AT TIME ZONE 'UTC')::date,'menu_view',1
       FROM venues WHERE id=$1 AND published IS NOT NULL
       ON CONFLICT(venue_id,day,metric)
       DO UPDATE SET total=venue_analytics_daily.total+1
       RETURNING venue_id`,
      [venueId],
    );
    return result.rowCount === 1;
  }
  async venueAnalytics(
    venueId: string,
    userId: string,
    days: AnalyticsDays,
  ): Promise<VenueAnalyticsResponse> {
    const venue = await this.pool.query<{ today: string }>(
      `SELECT (now() AT TIME ZONE 'UTC')::date::text AS today
       FROM venues WHERE id=$1 AND owner_id=$2`,
      [venueId, userId],
    );
    if (!venue.rows[0])
      throw new AppError(404, "Venue not found.", "NOT_FOUND");
    const today = venue.rows[0].today;
    const result = await this.pool.query<{ day: string; total: string }>(
      `SELECT day::text AS day,total::text AS total
       FROM venue_analytics_daily
       WHERE venue_id=$1 AND metric='menu_view'
         AND day >= ($2::date - ($3::integer - 1)) AND day <= $2::date
       ORDER BY day`,
      [venueId, today, days],
    );
    const totals = new Map(
      result.rows.map((row) => [row.day, Number(row.total)]),
    );
    const todayDate = new Date(`${today}T00:00:00.000Z`);
    const dailyViews = Array.from({ length: days }, (_, index) => {
      const date = new Date(todayDate);
      date.setUTCDate(date.getUTCDate() - (days - index - 1));
      const day = date.toISOString().slice(0, 10);
      return { date: day, views: totals.get(day) ?? 0 };
    });
    return {
      days,
      totalViews: dailyViews.reduce((sum, day) => sum + day.views, 0),
      todayViews: dailyViews.at(-1)?.views ?? 0,
      dailyViews,
    };
  }
  async accountPlan(userId: string): Promise<AccountPlanResponse> {
    const result = await this.pool.query<{
      venues_used: string;
      images_used: string;
    }>(
      `SELECT
         (SELECT count(*)::text FROM venues WHERE owner_id=$1) AS venues_used,
         (SELECT count(*)::text FROM uploads
          JOIN venues ON venues.id=uploads.venue_id
          WHERE venues.owner_id=$1) AS images_used`,
      [userId],
    );
    return {
      plan: "free",
      venuesUsed: Number(result.rows[0]!.venues_used),
      venuesLimit: freePlanLimits.venues,
      imagesUsed: Number(result.rows[0]!.images_used),
      imagesLimit: freePlanLimits.images,
    };
  }
  async venueFeedback(
    venueId: string,
    userId: string,
    offset: number,
  ): Promise<VenueFeedbackResponse> {
    const venue = await this.pool.query<{ feedback_enabled: boolean }>(
      "SELECT feedback_enabled FROM venues WHERE id=$1 AND owner_id=$2",
      [venueId, userId],
    );
    if (!venue.rows[0])
      throw new AppError(404, "Venue not found.", "NOT_FOUND");
    const result = await this.pool.query<{
      id: string;
      message: string;
      created_at: Date;
      read_at: Date | null;
    }>(
      `SELECT id,message,created_at,read_at
       FROM venue_feedback WHERE venue_id=$1
       ORDER BY created_at DESC,id DESC LIMIT 51 OFFSET $2`,
      [venueId, offset],
    );
    const rows = result.rows.slice(0, 50);
    const feedback: VenueFeedbackItem[] = rows.map((row) => ({
      id: row.id,
      message: row.message,
      createdAt: row.created_at.toISOString(),
      readAt: row.read_at?.toISOString() ?? null,
    }));
    return {
      enabled: venue.rows[0].feedback_enabled,
      feedback,
      hasMore: result.rows.length > 50,
    };
  }
  async setFeedbackEnabled(
    venueId: string,
    userId: string,
    enabled: boolean,
  ): Promise<boolean> {
    const result = await this.pool.query<{ feedback_enabled: boolean }>(
      `UPDATE venues SET feedback_enabled=$3
       WHERE id=$1 AND owner_id=$2 RETURNING feedback_enabled`,
      [venueId, userId, enabled],
    );
    if (!result.rows[0])
      throw new AppError(404, "Venue not found.", "NOT_FOUND");
    return result.rows[0].feedback_enabled;
  }
  async submitVenueFeedback(
    venueId: string,
    message: string,
  ): Promise<boolean> {
    const result = await this.pool.query(
      `INSERT INTO venue_feedback(id,venue_id,message)
       SELECT $2,$1,$3 FROM venues
       WHERE id=$1 AND published IS NOT NULL AND feedback_enabled=true
       RETURNING id`,
      [venueId, randomUUID(), message],
    );
    return result.rowCount === 1;
  }
  async markVenueFeedbackRead(
    venueId: string,
    feedbackId: string,
    userId: string,
  ): Promise<string> {
    const result = await this.pool.query<{ read_at: Date }>(
      `UPDATE venue_feedback AS feedback SET read_at=COALESCE(feedback.read_at,now())
       FROM venues AS venue
       WHERE feedback.id=$2 AND feedback.venue_id=$1
         AND venue.id=feedback.venue_id AND venue.owner_id=$3
       RETURNING feedback.read_at`,
      [venueId, feedbackId, userId],
    );
    if (!result.rows[0])
      throw new AppError(404, "Feedback not found.", "NOT_FOUND");
    return result.rows[0].read_at.toISOString();
  }
  async createVenue(
    userId: string,
    name: string,
    currency: Menu["restaurant"]["currency"],
    origin: string,
  ) {
    return this.transaction(async (client) => {
      await client.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [
        userId,
      ]);
      const { rows } = await client.query<{ count: string }>(
        "SELECT count(*) FROM venues WHERE owner_id=$1",
        [userId],
      );
      if (Number(rows[0]!.count) >= freePlanLimits.venues)
        throw new AppError(
          429,
          `Free accounts can create up to ${freePlanLimits.venues} venues.`,
          "VENUE_LIMIT",
        );
      const id = randomUUID();
      const menu = emptyMenu(id, name, currency, origin);
      await client.query(
        "INSERT INTO venues(id,owner_id,draft) VALUES($1,$2,$3)",
        [id, userId, JSON.stringify(menu)],
      );
      await client.query(
        "INSERT INTO audit_events(user_id,venue_id,action,revision) VALUES($1,$2,$3,1)",
        [userId, id, "venue.created"],
      );
      return { id, name };
    });
  }
  async menu(venueId: string, userId: string): Promise<MenuState> {
    const result = await this.pool.query<MenuRow>(
      "SELECT draft,published,published_at,revision FROM venues WHERE id=$1 AND owner_id=$2",
      [venueId, userId],
    );
    if (!result.rows[0])
      throw new AppError(404, "Venue not found.", "NOT_FOUND");
    return state(result.rows[0]);
  }
  async save(
    venueId: string,
    userId: string,
    menu: Menu,
    revision: number,
    origin: string,
  ) {
    if (menu.id !== venueId || menu.qr.baseUrl !== origin)
      throw new AppError(
        400,
        "The permanent venue ID and public address cannot be changed.",
        "IMMUTABLE_LINK",
      );
    return this.transaction(async (client) => {
      const row = await this.lockVenue(client, venueId, userId, revision);
      const images = [
        ...new Set(
          menu.items
            .map((item) => item.image)
            .filter((image) => image.startsWith("/uploads/"))
            .map((image) => image.slice(9, -5)),
        ),
      ];
      if (images.length) {
        const uploads = await client.query(
          "SELECT id FROM uploads WHERE venue_id=$1 AND id=ANY($2::uuid[])",
          [venueId, images],
        );
        if (uploads.rowCount !== images.length)
          throw new AppError(
            400,
            "Every photo must belong to this venue.",
            "INVALID_IMAGE",
          );
      }
      const result = await client.query<MenuRow>(
        "UPDATE venues SET draft=$1,revision=revision+1 WHERE id=$2 RETURNING draft,published,published_at,revision",
        [JSON.stringify(menu), venueId],
      );
      await client.query(
        "INSERT INTO audit_events(user_id,venue_id,action,revision) VALUES($1,$2,$3,$4)",
        [userId, venueId, "menu.saved", row.revision + 1],
      );
      return state(result.rows[0]!);
    });
  }
  async publish(venueId: string, userId: string, revision: number) {
    return this.transaction(async (client) => {
      const row = await this.lockVenue(client, venueId, userId, revision);
      if (!row.published && !row.draft.items.some((item) => item.available)) {
        throw new AppError(
          400,
          "Add at least one available item before publishing.",
          "EMPTY_MENU",
        );
      }
      const result = await client.query<MenuRow>(
        "UPDATE venues SET published=draft,published_at=now(),revision=revision+1 WHERE id=$1 RETURNING draft,published,published_at,revision",
        [venueId],
      );
      await client.query(
        "INSERT INTO audit_events(user_id,venue_id,action,revision) VALUES($1,$2,$3,$4)",
        [userId, venueId, "menu.published", row.revision + 1],
      );
      return state(result.rows[0]!);
    });
  }
  async lockVenue(
    client: PoolClient,
    venueId: string,
    userId: string,
    revision?: number,
  ) {
    const result = await client.query<MenuRow>(
      "SELECT draft,published,published_at,revision FROM venues WHERE id=$1 AND owner_id=$2 FOR UPDATE",
      [venueId, userId],
    );
    const row = result.rows[0];
    if (!row) throw new AppError(404, "Venue not found.", "NOT_FOUND");
    if (revision !== undefined && revision !== row.revision)
      throw new AppError(
        409,
        "This menu changed in another tab. Reload the latest version before saving.",
        "REVISION_CONFLICT",
      );
    return row;
  }
}
interface MenuRow extends QueryResultRow {
  draft: Menu;
  published: Menu | null;
  published_at: Date | null;
  revision: number;
}
function state(row: MenuRow): MenuState {
  return {
    draft: row.draft,
    published: row.published,
    publishedAt: row.published_at?.toISOString() ?? null,
    revision: row.revision,
  };
}

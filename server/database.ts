import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { Config } from "./config.js";
import type { Menu, MenuState, Venue } from "../shared/menu.js";
import type {
  AnalyticsDays,
  VenueAnalyticsResponse,
} from "../shared/analytics.js";
import type { Currency } from "../shared/menu.js";
import type {
  VenueFeedbackItem,
  VenueFeedbackResponse,
} from "../shared/feedback.js";
import { planLimits, planNames, type AccountPlan } from "../shared/plan.js";
import type { AccountPlanResponse } from "../shared/plan.js";
import { emptyMenu } from "../shared/menu.js";
import { AppError } from "./errors.js";
import type {
  VendorAuditItem,
  VendorAuditResponse,
  VendorCustomerDetailResponse,
  VendorCustomerListResponse,
  VendorCustomerSummary,
  VendorOverviewResponse,
  VendorVenueSummary,
  VendorVenueUpdate,
} from "../shared/vendor.js";

interface Migration {
  version: number;
  sql?: string;
  apply?: (client: PoolClient, publicUrl: string) => Promise<unknown>;
}

const migrations: Migration[] = [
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
  {
    version: 4,
    sql: `
      ALTER TABLE users
        ADD COLUMN display_name_override text CHECK (display_name_override IS NULL OR char_length(btrim(display_name_override)) BETWEEN 1 AND 80),
        ADD COLUMN banned_at timestamptz,
        ADD COLUMN ban_reason text CHECK (ban_reason IS NULL OR char_length(btrim(ban_reason)) BETWEEN 1 AND 500);
      CREATE TABLE vendor_audit_events (
        id bigserial PRIMARY KEY,
        action text NOT NULL CHECK (char_length(action) BETWEEN 1 AND 80),
        target_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
        target_venue_id text REFERENCES venues(id) ON DELETE SET NULL,
        details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object'),
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX vendor_audit_recent ON vendor_audit_events(created_at DESC, id DESC);
      CREATE INDEX vendor_audit_user ON vendor_audit_events(target_user_id, created_at DESC) WHERE target_user_id IS NOT NULL;
      CREATE INDEX vendor_audit_venue ON vendor_audit_events(target_venue_id, created_at DESC) WHERE target_venue_id IS NOT NULL;
    `,
  },
  {
    version: 5,
    sql: `
      ALTER TABLE venue_feedback
        ADD COLUMN full_name text
        CHECK (full_name IS NULL OR char_length(btrim(full_name)) BETWEEN 1 AND 120);
    `,
  },
  {
    version: 6,
    apply: (client, publicUrl) =>
      client.query(
        `UPDATE venues
         SET draft=jsonb_set(draft,'{qr,baseUrl}',to_jsonb($1::text),false),
             published=CASE WHEN published IS NULL THEN NULL
               ELSE jsonb_set(published,'{qr,baseUrl}',to_jsonb($1::text),false) END,
             revision=revision+1
         WHERE draft #>> '{qr,baseUrl}' IS DISTINCT FROM $1
            OR published #>> '{qr,baseUrl}' IS DISTINCT FROM $1`,
        [publicUrl],
      ),
  },
  {
    version: 7,
    sql: `
      UPDATE venues
      SET draft=jsonb_set(
            jsonb_set(draft,'{restaurant,contactNumber}',to_jsonb(COALESCE(draft->'restaurant'->>'contactNumber','')),true),
            '{restaurant,website}',to_jsonb(COALESCE(draft->'restaurant'->>'website','')),true),
          published=CASE WHEN published IS NULL THEN NULL ELSE jsonb_set(
            jsonb_set(published,'{restaurant,contactNumber}',to_jsonb(COALESCE(published->'restaurant'->>'contactNumber','')),true),
            '{restaurant,website}',to_jsonb(COALESCE(published->'restaurant'->>'website','')),true) END,
          revision=revision+1;
    `,
  },
  {
    version: 8,
    sql: "ALTER TABLE users ADD COLUMN plan text NOT NULL DEFAULT 'free' CHECK (plan IN ('free','pro'))",
  },
  {
    version: 9,
    sql: `CREATE TABLE revoked_vendor_sessions (
      id uuid PRIMARY KEY,
      expires_at timestamptz NOT NULL
    )`,
  },
  {
    version: 10,
    sql: `ALTER TABLE venues ADD COLUMN ordering_enabled boolean NOT NULL DEFAULT false;
      CREATE TABLE venue_orders (
        id uuid PRIMARY KEY,
        venue_id text NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
        request_id uuid NOT NULL,
        request_hash text NOT NULL,
        table_label text NOT NULL,
        currency text NOT NULL,
        lines jsonb NOT NULL CHECK (jsonb_typeof(lines)='array'),
        total_minor bigint NOT NULL CHECK (total_minor>=0),
        status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','accepted','completed','declined')),
        created_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE(venue_id,request_id)
      );
      CREATE INDEX venue_order_queue ON venue_orders(venue_id,created_at,id) WHERE status IN ('new','accepted');
      CREATE INDEX venue_order_history ON venue_orders(venue_id,created_at DESC,id DESC) WHERE status IN ('completed','declined');`,
  },
  {
    version: 11,
    sql: `ALTER TABLE venue_orders DROP CONSTRAINT venue_orders_status_check,
      ADD CONSTRAINT venue_orders_status_check CHECK(status IN ('new','accepted','completed','declined','cancelled'));
      DROP INDEX venue_order_history;
      CREATE INDEX venue_order_history ON venue_orders(venue_id,created_at DESC,id DESC) WHERE status IN ('completed','declined','cancelled');`,
  },
  {
    version: 12,
    sql: `ALTER TABLE venues ADD COLUMN order_arrivals bigint NOT NULL DEFAULT 0;
      CREATE TABLE order_locations (
        id uuid PRIMARY KEY,
        venue_id text NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
        name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 40),
        active boolean NOT NULL DEFAULT true
      );
      CREATE UNIQUE INDEX venue_active_location_names ON order_locations(venue_id,lower(name)) WHERE active;
      ALTER TABLE venue_orders ADD COLUMN location_id uuid REFERENCES order_locations(id) ON DELETE SET NULL;`,
  },
];

interface VendorCustomerRow {
  plan: AccountPlan;
  id: string;
  display_name: string;
  email: string;
  created_at: Date;
  banned_at: Date | null;
  ban_reason: string | null;
  venue_count: string;
  published_venue_count: string;
  menu_views: string;
  image_count: string;
  unread_feedback_count: string;
}

interface VendorVenueRow {
  id: string;
  name: string;
  tagline: string;
  description: string;
  address: string;
  hours: string;
  contact_number: string | null;
  website: string | null;
  currency: VendorVenueSummary["currency"];
  published: boolean;
  published_at: Date | null;
  revision: number;
  created_at: Date;
  menu_views: string;
  image_count: string;
  feedback_count: string;
  unread_feedback_count: string;
}

interface VendorAuditRow {
  id: string;
  action: string;
  customer_id: string | null;
  customer_name: string | null;
  venue_id: string | null;
  venue_name: string | null;
  details: Record<string, unknown>;
  created_at: Date;
}

function toVendorCustomer(row: VendorCustomerRow): VendorCustomerSummary {
  return {
    id: row.id,
    plan: row.plan,
    displayName: row.display_name,
    email: row.email,
    createdAt: row.created_at.toISOString(),
    bannedAt: row.banned_at?.toISOString() ?? null,
    banReason: row.ban_reason,
    venueCount: Number(row.venue_count),
    publishedVenueCount: Number(row.published_venue_count),
    menuViews: Number(row.menu_views),
    imageCount: Number(row.image_count),
    unreadFeedbackCount: Number(row.unread_feedback_count),
  };
}

function toVendorVenue(row: VendorVenueRow): VendorVenueSummary {
  return {
    id: row.id,
    name: row.name,
    tagline: row.tagline,
    description: row.description,
    address: row.address,
    hours: row.hours,
    contactNumber: row.contact_number ?? "",
    website: row.website ?? "",
    currency: row.currency,
    published: row.published,
    publishedAt: row.published_at?.toISOString() ?? null,
    revision: row.revision,
    createdAt: row.created_at.toISOString(),
    menuViews: Number(row.menu_views),
    imageCount: Number(row.image_count),
    feedbackCount: Number(row.feedback_count),
    unreadFeedbackCount: Number(row.unread_feedback_count),
  };
}

function toVendorAudit(row: VendorAuditRow): VendorAuditItem {
  return {
    id: row.id,
    action: row.action,
    customerId: row.customer_id,
    customerName: row.customer_name,
    venueId: row.venue_id,
    venueName: row.venue_name,
    details: row.details,
    createdAt: row.created_at.toISOString(),
  };
}

export class Database {
  readonly pool: Pool;
  private readonly publicUrl: string;
  constructor(
    config: Pick<
      Config,
      | "DATABASE_URL"
      | "DATABASE_SSL"
      | "DATABASE_CA"
      | "DB_POOL_SIZE"
      | "PUBLIC_URL"
    >,
    schema?: string,
  ) {
    if (schema && !/^[a-z0-9_]+$/.test(schema))
      throw new Error("Invalid database schema.");
    this.publicUrl = config.PUBLIC_URL;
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
        if (migration.apply) await migration.apply(client, this.publicUrl);
        else if (migration.sql) await client.query(migration.sql);
        else throw new Error(`Migration ${migration.version} has no action.`);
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
    await this.pool.query(
      "DELETE FROM revoked_vendor_sessions WHERE expires_at < now()",
    );
    await this.pool.query("DELETE FROM rate_limits WHERE reset_at < now()");
    await this.pool.query(
      "DELETE FROM audit_events WHERE created_at < now() - interval '180 days'",
    );
    await this.pool.query(
      "DELETE FROM vendor_audit_events WHERE created_at < now() - interval '365 days'",
    );
  }
  async vendorSessionRevoked(id: string) {
    const result = await this.pool.query(
      "SELECT 1 FROM revoked_vendor_sessions WHERE id=$1",
      [id],
    );
    return result.rowCount === 1;
  }
  async revokeVendorSession(id: string, expiry: number) {
    await this.transaction(async (client) => {
      const inserted = await client.query(
        "INSERT INTO revoked_vendor_sessions(id,expires_at) VALUES($1,to_timestamp($2)) ON CONFLICT DO NOTHING",
        [id, expiry],
      );
      if (inserted.rowCount)
        await client.query(
          "INSERT INTO vendor_audit_events(action) VALUES('admin.logout')",
        );
    });
  }
  async recordVendorAudit(
    action: string,
    targetUserId: string | null,
    targetVenueId: string | null,
    details: Record<string, unknown>,
  ) {
    await this.pool.query(
      `INSERT INTO vendor_audit_events(action,target_user_id,target_venue_id,details)
       VALUES($1,$2,$3,$4::jsonb)`,
      [action, targetUserId, targetVenueId, JSON.stringify(details)],
    );
  }
  private vendorCustomerColumns() {
    return `
      u.id::text AS id,
      COALESCE(u.display_name_override,u.name) AS display_name,
      u.plan, u.email,
      u.created_at,
      u.banned_at,
      u.ban_reason,
      (SELECT count(*)::text FROM venues v WHERE v.owner_id=u.id) AS venue_count,
      (SELECT count(*)::text FROM venues v WHERE v.owner_id=u.id AND v.published IS NOT NULL) AS published_venue_count,
      (SELECT COALESCE(sum(a.total),0)::text FROM venue_analytics_daily a JOIN venues v ON v.id=a.venue_id WHERE v.owner_id=u.id AND a.metric='menu_view') AS menu_views,
      (SELECT count(*)::text FROM uploads i JOIN venues v ON v.id=i.venue_id WHERE v.owner_id=u.id) AS image_count,
      (SELECT count(*)::text FROM venue_feedback f JOIN venues v ON v.id=f.venue_id WHERE v.owner_id=u.id AND f.read_at IS NULL) AS unread_feedback_count`;
  }
  private vendorCustomerFilters() {
    return `WHERE
      ($1='' OR u.email ILIKE $2 OR COALESCE(u.display_name_override,u.name) ILIKE $2 OR
        EXISTS (SELECT 1 FROM venues searched WHERE searched.owner_id=u.id AND searched.draft->'restaurant'->>'name' ILIKE $2))
      AND ($3='all' OR ($3='banned' AND u.banned_at IS NOT NULL) OR ($3='active' AND u.banned_at IS NULL))`;
  }
  private async vendorCustomerRows(
    query: string,
    status: "all" | "active" | "banned",
    limit: number,
    offset: number,
  ) {
    const searchPattern = query ? `%${query}%` : "";
    const filterValues = [query, searchPattern, status];
    const [count, rows] = await Promise.all([
      this.pool.query<{ total: string }>(
        `SELECT count(*)::text AS total FROM users u ${this.vendorCustomerFilters()}`,
        filterValues,
      ),
      this.pool.query<VendorCustomerRow>(
        `SELECT ${this.vendorCustomerColumns()} FROM users u ${this.vendorCustomerFilters()}
         ORDER BY u.created_at DESC,u.id LIMIT $4 OFFSET $5`,
        [...filterValues, limit, offset],
      ),
    ]);
    return { total: Number(count.rows[0]!.total), rows: rows.rows };
  }
  private async vendorAuditRows(
    limit: number,
    customerId: string | null = null,
  ) {
    const result = await this.pool.query<VendorAuditRow>(
      `SELECT
         event.id::text AS id,event.action,
         event.target_user_id::text AS customer_id,
         COALESCE(owner.display_name_override,owner.name) AS customer_name,
         event.target_venue_id AS venue_id,
         venue.draft->'restaurant'->>'name' AS venue_name,
         event.details,event.created_at
       FROM vendor_audit_events event
       LEFT JOIN users owner ON owner.id=event.target_user_id
       LEFT JOIN venues venue ON venue.id=event.target_venue_id
       WHERE $2::uuid IS NULL OR event.target_user_id=$2
       ORDER BY event.created_at DESC,event.id DESC LIMIT $1`,
      [limit, customerId],
    );
    return result.rows.map(toVendorAudit);
  }
  async vendorOverview(): Promise<VendorOverviewResponse> {
    const [counts, customers, recentActivity] = await Promise.all([
      this.pool.query<{
        customer_count: string;
        venue_count: string;
        published_venue_count: string;
        menu_views: string;
        unread_feedback_count: string;
        banned_customer_count: string;
      }>(`SELECT
        (SELECT count(*)::text FROM users) AS customer_count,
        (SELECT count(*)::text FROM venues) AS venue_count,
        (SELECT count(*)::text FROM venues WHERE published IS NOT NULL) AS published_venue_count,
        (SELECT COALESCE(sum(total),0)::text FROM venue_analytics_daily WHERE metric='menu_view') AS menu_views,
        (SELECT count(*)::text FROM venue_feedback WHERE read_at IS NULL) AS unread_feedback_count,
        (SELECT count(*)::text FROM users WHERE banned_at IS NOT NULL) AS banned_customer_count`),
      this.vendorCustomerRows("", "all", 8, 0),
      this.vendorAuditRows(8),
    ]);
    const row = counts.rows[0]!;
    return {
      customerCount: Number(row.customer_count),
      venueCount: Number(row.venue_count),
      publishedVenueCount: Number(row.published_venue_count),
      menuViews: Number(row.menu_views),
      unreadFeedbackCount: Number(row.unread_feedback_count),
      bannedCustomerCount: Number(row.banned_customer_count),
      latestCustomers: customers.rows.map(toVendorCustomer),
      recentActivity,
    };
  }
  async vendorCustomers(
    query: string,
    status: "all" | "active" | "banned",
    limit: number,
    offset: number,
  ): Promise<VendorCustomerListResponse> {
    const result = await this.vendorCustomerRows(query, status, limit, offset);
    return {
      customers: result.rows.map(toVendorCustomer),
      total: result.total,
      limit,
      offset,
    };
  }
  async vendorCustomerDetail(
    customerId: string,
  ): Promise<VendorCustomerDetailResponse> {
    const customerResult = await this.pool.query<VendorCustomerRow>(
      `SELECT ${this.vendorCustomerColumns()} FROM users u WHERE u.id=$1`,
      [customerId],
    );
    const customer = customerResult.rows[0];
    if (!customer) throw new AppError(404, "Customer not found.", "NOT_FOUND");
    const [venueRows, activity] = await Promise.all([
      this.pool.query<VendorVenueRow>(
        `SELECT
           venue.id,
           venue.draft->'restaurant'->>'name' AS name,
           venue.draft->'restaurant'->>'tagline' AS tagline,
           venue.draft->'restaurant'->>'description' AS description,
           venue.draft->'restaurant'->>'address' AS address,
           venue.draft->'restaurant'->>'hours' AS hours,
           venue.draft->'restaurant'->>'contactNumber' AS contact_number,
           venue.draft->'restaurant'->>'website' AS website,
           venue.draft->'restaurant'->>'currency' AS currency,
           venue.published IS NOT NULL AS published,
           venue.published_at,
           venue.revision,
           venue.created_at,
           COALESCE((SELECT sum(a.total) FROM venue_analytics_daily a WHERE a.venue_id=venue.id AND a.metric='menu_view'),0)::text AS menu_views,
           (SELECT count(*)::text FROM uploads image WHERE image.venue_id=venue.id) AS image_count,
           (SELECT count(*)::text FROM venue_feedback feedback WHERE feedback.venue_id=venue.id) AS feedback_count,
           (SELECT count(*)::text FROM venue_feedback feedback WHERE feedback.venue_id=venue.id AND feedback.read_at IS NULL) AS unread_feedback_count
         FROM venues venue WHERE venue.owner_id=$1 ORDER BY venue.created_at DESC`,
        [customerId],
      ),
      this.vendorAuditRows(30, customerId),
    ]);
    return {
      customer: toVendorCustomer(customer),
      venues: venueRows.rows.map(toVendorVenue),
      activity,
    };
  }
  async vendorAudit(): Promise<VendorAuditResponse> {
    return { events: await this.vendorAuditRows(100) };
  }
  async vendorUpdateCustomerName(customerId: string, displayName: string) {
    await this.transaction(async (client) => {
      const current = await client.query<{ id: string }>(
        "SELECT id FROM users WHERE id=$1 FOR UPDATE",
        [customerId],
      );
      if (!current.rows[0])
        throw new AppError(404, "Customer not found.", "NOT_FOUND");
      await client.query(
        "UPDATE users SET display_name_override=$2 WHERE id=$1",
        [customerId, displayName],
      );
      await client.query(
        `INSERT INTO vendor_audit_events(action,target_user_id,details)
         VALUES('customer.name.updated',$1,$2::jsonb)`,
        [customerId, JSON.stringify({ changedFields: ["displayName"] })],
      );
    });
  }
  async vendorSetPlan(customerId: string, plan: AccountPlan) {
    await this.transaction(async (client) => {
      const previous = await this.lockAccountPlan(client, customerId);
      if (previous === plan) return;
      await client.query("UPDATE users SET plan=$2 WHERE id=$1", [
        customerId,
        plan,
      ]);
      await client.query(
        `INSERT INTO vendor_audit_events(action,target_user_id,details)
         VALUES('customer.plan.changed',$1,$2::jsonb)`,
        [customerId, JSON.stringify({ previous, plan })],
      );
    });
  }
  async lockAccountPlan(
    client: PoolClient,
    userId: string,
  ): Promise<AccountPlan> {
    const { rows } = await client.query<{ plan: AccountPlan }>(
      "SELECT plan FROM users WHERE id=$1 FOR UPDATE",
      [userId],
    );
    if (!rows[0]) throw new AppError(404, "Account not found.", "NOT_FOUND");
    return rows[0].plan;
  }
  async vendorSetCustomerBanned(
    customerId: string,
    banned: boolean,
    reason?: string,
  ) {
    await this.transaction(async (client) => {
      const current = await client.query<{ id: string }>(
        "SELECT id FROM users WHERE id=$1 FOR UPDATE",
        [customerId],
      );
      if (!current.rows[0])
        throw new AppError(404, "Customer not found.", "NOT_FOUND");
      if (banned) {
        await client.query(
          "UPDATE users SET banned_at=COALESCE(banned_at,now()),ban_reason=$2 WHERE id=$1",
          [customerId, reason],
        );
        await client.query("DELETE FROM sessions WHERE user_id=$1", [
          customerId,
        ]);
        await client.query(
          `INSERT INTO vendor_audit_events(action,target_user_id,details)
           VALUES('customer.banned',$1,$2::jsonb)`,
          [customerId, JSON.stringify({ reason })],
        );
      } else {
        await client.query(
          "UPDATE users SET banned_at=NULL,ban_reason=NULL WHERE id=$1",
          [customerId],
        );
        await client.query(
          `INSERT INTO vendor_audit_events(action,target_user_id,details)
           VALUES('customer.unbanned',$1,'{}'::jsonb)`,
          [customerId],
        );
      }
    });
  }
  async vendorUpdateVenueProfile(venueId: string, profile: VendorVenueUpdate) {
    return this.transaction(async (client) => {
      const result = await client.query<{
        id: string;
        owner_id: string;
        draft: Menu;
        published: Menu | null;
        revision: number;
      }>(
        "SELECT id,owner_id,draft,published,revision FROM venues WHERE id=$1 FOR UPDATE",
        [venueId],
      );
      const row = result.rows[0];
      if (!row) throw new AppError(404, "Venue not found.", "NOT_FOUND");
      const changedFields = (
        [
          "name",
          "tagline",
          "description",
          "address",
          "hours",
          "contactNumber",
          "website",
          "currency",
        ] as const
      ).filter((field) => row.draft.restaurant[field] !== profile[field]);
      const draft = structuredClone(row.draft);
      draft.restaurant = { ...draft.restaurant, ...profile };
      const published = row.published
        ? {
            ...structuredClone(row.published),
            restaurant: { ...row.published.restaurant, ...profile },
          }
        : null;
      const updated = await client.query<{ revision: number }>(
        `UPDATE venues SET draft=$2::jsonb,published=$3::jsonb,revision=revision+1
         WHERE id=$1 RETURNING revision`,
        [
          venueId,
          JSON.stringify(draft),
          published ? JSON.stringify(published) : null,
        ],
      );
      await client.query(
        `INSERT INTO vendor_audit_events(action,target_user_id,target_venue_id,details)
         VALUES('venue.profile.updated',$1,$2,$3::jsonb)`,
        [row.owner_id, venueId, JSON.stringify({ changedFields })],
      );
      return { revision: updated.rows[0]!.revision, changedFields };
    });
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
       SELECT venue.id,(now() AT TIME ZONE 'UTC')::date,'menu_view',1
       FROM venues venue JOIN users owner ON owner.id=venue.owner_id
       WHERE venue.id=$1 AND venue.published IS NOT NULL AND owner.banned_at IS NULL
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
    const venue = await this.pool.query<{ today: string; currency: Currency }>(
      `SELECT (now() AT TIME ZONE 'UTC')::date::text AS today,
         COALESCE(published,draft)->'restaurant'->>'currency' AS currency
       FROM venues WHERE id=$1 AND owner_id=$2`,
      [venueId, userId],
    );
    if (!venue.rows[0])
      throw new AppError(404, "Venue not found.", "NOT_FOUND");
    const { today, currency } = venue.rows[0];
    const [views, revenue] = await Promise.all([
      this.pool.query<{ day: string; total: string }>(
        `SELECT day::text AS day,total::text AS total
         FROM venue_analytics_daily
         WHERE venue_id=$1 AND metric='menu_view'
           AND day >= ($2::date - ($3::integer - 1)) AND day <= $2::date
         ORDER BY day`,
        [venueId, today, days],
      ),
      this.pool.query<{ day: string; total: string }>(
        `SELECT (created_at AT TIME ZONE 'UTC')::date::text AS day,
           sum(total_minor)::text AS total
         FROM venue_orders
         WHERE venue_id=$1 AND status='completed' AND currency=$4
           AND created_at >= ($2::date - ($3::integer - 1))::timestamp AT TIME ZONE 'UTC'
           AND created_at < ($2::date + 1)::timestamp AT TIME ZONE 'UTC'
         GROUP BY 1`,
        [venueId, today, days, currency],
      ),
    ]);
    const viewTotals = new Map(
      views.rows.map((row) => [row.day, Number(row.total)]),
    );
    const revenueTotals = new Map(
      revenue.rows.map((row) => [row.day, Number(row.total)]),
    );
    const todayDate = new Date(`${today}T00:00:00.000Z`);
    const dates = Array.from({ length: days }, (_, index) => {
      const date = new Date(todayDate);
      date.setUTCDate(date.getUTCDate() - (days - index - 1));
      return date.toISOString().slice(0, 10);
    });
    const dailyViews = dates.map((date) => ({
      date,
      views: viewTotals.get(date) ?? 0,
    }));
    const dailyRevenue = dates.map((date) => ({
      date,
      revenueMinor: revenueTotals.get(date) ?? 0,
    }));
    return {
      days,
      totalViews: dailyViews.reduce((sum, day) => sum + day.views, 0),
      todayViews: dailyViews.at(-1)?.views ?? 0,
      dailyViews,
      currency,
      totalRevenueMinor: dailyRevenue.reduce(
        (sum, day) => sum + day.revenueMinor,
        0,
      ),
      todayRevenueMinor: dailyRevenue.at(-1)?.revenueMinor ?? 0,
      dailyRevenue,
    };
  }
  async accountPlan(userId: string): Promise<AccountPlanResponse> {
    const result = await this.pool.query<{
      plan: AccountPlan;
      venues_used: string;
      images_used: string;
    }>(
      `SELECT
         (SELECT count(*)::text FROM venues WHERE owner_id=$1) AS venues_used,
         (SELECT count(*)::text FROM uploads
          JOIN venues ON venues.id=uploads.venue_id
          WHERE venues.owner_id=$1) AS images_used, users.plan FROM users WHERE users.id=$1`,
      [userId],
    );
    const plan = result.rows[0]!.plan;
    return {
      plan,
      venuesUsed: Number(result.rows[0]!.venues_used),
      venuesLimit: planLimits[plan].venues,
      imagesUsed: Number(result.rows[0]!.images_used),
      imagesLimit: planLimits[plan].images,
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
      full_name: string | null;
      created_at: Date;
      read_at: Date | null;
    }>(
      `SELECT id,message,full_name,created_at,read_at
       FROM venue_feedback WHERE venue_id=$1
       ORDER BY created_at DESC,id DESC LIMIT 51 OFFSET $2`,
      [venueId, offset],
    );
    const rows = result.rows.slice(0, 50);
    const feedback: VenueFeedbackItem[] = rows.map((row) => ({
      id: row.id,
      message: row.message,
      fullName: row.full_name,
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
    fullName?: string,
  ): Promise<boolean> {
    const result = await this.pool.query(
      `INSERT INTO venue_feedback(id,venue_id,message,full_name)
       SELECT $2,venue.id,$3,$4 FROM venues venue
       JOIN users owner ON owner.id=venue.owner_id
       WHERE venue.id=$1 AND venue.published IS NOT NULL
         AND venue.feedback_enabled=true AND owner.banned_at IS NULL
       RETURNING id`,
      [venueId, randomUUID(), message, fullName ?? null],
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
      const plan = await this.lockAccountPlan(client, userId);
      const { rows } = await client.query<{ count: string }>(
        "SELECT count(*) FROM venues WHERE owner_id=$1",
        [userId],
      );
      if (Number(rows[0]!.count) >= planLimits[plan].venues)
        throw new AppError(
          429,
          `${planNames[plan]} accounts can create up to ${planLimits[plan].venues} venues.`,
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
      // Older clients omit the ad when saving unrelated menu changes.
      if (!menu.advertisement && row.draft.advertisement)
        menu = { ...menu, advertisement: row.draft.advertisement };
      if (
        menu.advertisement &&
        !isDeepStrictEqual(menu.advertisement, row.draft.advertisement) &&
        (await this.lockAccountPlan(client, userId)) !== "pro"
      )
        throw new AppError(
          403,
          "Menu advertising requires a Pro plan.",
          "PRO_REQUIRED",
        );
      if (menu.items.some((item) => item.youtubeVideoId)) {
        const previousVideos = new Map(
          row.draft.items.map((item) => [item.id, item.youtubeVideoId]),
        );
        const addsVideo = menu.items.some(
          (item) =>
            item.youtubeVideoId &&
            previousVideos.get(item.id) !== item.youtubeVideoId,
        );
        if (addsVideo && (await this.lockAccountPlan(client, userId)) !== "pro")
          throw new AppError(
            403,
            "A Pro plan is required to add menu videos.",
            "PRO_REQUIRED",
          );
      }
      const images = [
        ...new Set(
          menu.items
            .map((item) => item.image)
            .concat(menu.advertisement?.image || "")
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

import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { randomUUID } from "node:crypto";
import type { Config } from "./config.js";
import type { Menu, MenuState, Venue } from "../shared/menu.js";
import { emptyMenu } from "../shared/menu.js";
import { AppError } from "./errors.js";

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
      if (
        (
          await client.query(
            "SELECT version FROM schema_migrations WHERE version = 1",
          )
        ).rowCount
      )
        return;
      await client.query(`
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
        INSERT INTO schema_migrations(version) VALUES(1);
      `);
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
      if (Number(rows[0]!.count) >= 10)
        throw new AppError(
          429,
          "Each account supports up to ten venues.",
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

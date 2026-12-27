import { createHash, randomUUID } from "node:crypto";
import type { Database } from "./database.js";
import { AppError } from "./errors.js";
import type { Menu } from "../shared/menu.js";
import { getItemOffer } from "../shared/pricing.js";
import { ordersPerPage } from "../shared/orders.js";
import type { OrderRequest, OrderStatus, Ticket } from "../shared/orders.js";

type TicketRow = Omit<Ticket, "createdAt" | "totalMinor"> & {
  createdAt: Date;
  totalMinor: string;
};
const ticketColumns = `o.id, o.table_label AS "table", o.currency, o.lines, o.total_minor AS "totalMinor", o.status, o.created_at AS "createdAt"`;
function ticketFromRow(row: TicketRow): Ticket {
  return {
    id: row.id,
    table: row.table,
    currency: row.currency,
    lines: row.lines,
    status: row.status,
    totalMinor: Number(row.totalMinor),
    createdAt: row.createdAt.toISOString(),
  };
}

export async function placeOrder(
  db: Database,
  venueId: string,
  input: OrderRequest,
  /** Set when staff order from the workspace, which works while guest ordering is paused. */
  ownerId?: string,
): Promise<Ticket> {
  return db.transaction(async (client) => {
    const venue = (
      await client.query<{ published: Menu | null; accepting: boolean }>(
        `
      SELECT v.published, (u.plan='pro' AND (v.ordering_enabled OR $2::uuid IS NOT NULL)) AS accepting
      FROM venues v JOIN users u ON u.id=v.owner_id
      WHERE v.id=$1 AND u.banned_at IS NULL AND ($2::uuid IS NULL OR v.owner_id=$2)
      FOR UPDATE OF v FOR SHARE OF u`,
        [venueId, ownerId ?? null],
      )
    ).rows[0];
    if (!venue) throw new AppError(404, "Menu unavailable.");
    const requestHash = createHash("sha256")
      .update(JSON.stringify(input))
      .digest("hex");
    const prior = (
      await client.query<TicketRow & { same: boolean }>(
        `SELECT ${ticketColumns}, o.request_hash=$3 AS same FROM venue_orders o WHERE o.venue_id=$1 AND o.request_id=$2`,
        [venueId, input.requestId, requestHash],
      )
    ).rows[0];
    if (prior) {
      if (!prior.same)
        throw new AppError(
          409,
          "This order was already submitted. Check its receipt.",
        );
      return ticketFromRow(prior);
    }
    if (!venue.accepting || !venue.published)
      throw new AppError(
        409,
        ownerId
          ? "Publish your menu on a Pro plan to place orders."
          : "This venue is not taking orders right now.",
        "ORDERING_PAUSED",
      );
    if (input.locationId) {
      const location = await client.query<{ name: string }>(
        "SELECT name FROM order_locations WHERE venue_id=$1 AND id=$2 AND active FOR SHARE",
        [venueId, input.locationId],
      );
      if (location.rows[0]?.name !== input.table)
        throw new AppError(
          409,
          "The order location has changed. Confirm your location before sending.",
          "LOCATION_CHANGED",
        );
    }
    const { items, restaurant } = venue.published;
    const changed = () =>
      new AppError(
        409,
        "The menu has changed. Review the latest items and prices before sending.",
        "MENU_CHANGED",
      );
    if (input.currency !== restaurant.currency) throw changed();
    const lines = input.lines.map((line) => {
      const item = items.find((i) => i.id === line.itemId && i.available);
      if (!item) throw changed();
      const unitMinor = Math.round(
        (getItemOffer(item)?.price ?? item.price) * 100,
      );
      if (unitMinor !== line.unitMinor) throw changed();
      return {
        itemId: item.id,
        name: item.name,
        quantity: line.quantity,
        unitMinor,
      };
    });
    const totalMinor = lines.reduce(
      (total, line) => total + line.unitMinor * line.quantity,
      0,
    );
    const result = await client.query<TicketRow>(
      `INSERT INTO venue_orders AS o(id,venue_id,request_id,request_hash,table_label,currency,lines,total_minor,location_id,status)
      VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10) RETURNING ${ticketColumns}`,
      [
        randomUUID(),
        venueId,
        input.requestId,
        requestHash,
        input.table,
        restaurant.currency,
        JSON.stringify(lines),
        totalMinor,
        input.locationId ?? null,
        ownerId ? "accepted" : "new",
      ],
    );
    await client.query(
      "UPDATE venues SET order_arrivals=order_arrivals+1 WHERE id=$1",
      [venueId],
    );
    return ticketFromRow(result.rows[0]!);
  });
}

export async function readReceipt(
  db: Database,
  venueId: string,
  requestId: string,
): Promise<Ticket> {
  const row = (
    await db.pool.query<TicketRow>(
      `SELECT ${ticketColumns} FROM venue_orders o JOIN venues v ON v.id=o.venue_id JOIN users u ON u.id=v.owner_id WHERE o.venue_id=$1 AND o.request_id=$2 AND u.banned_at IS NULL`,
      [venueId, requestId],
    )
  ).rows[0];
  if (!row) throw new AppError(404, "Receipt unavailable.");
  return ticketFromRow(row);
}
export async function cancelGuestOrder(
  db: Database,
  venueId: string,
  requestId: string,
): Promise<Ticket> {
  const result = await db.pool.query<TicketRow>(
    `
    UPDATE venue_orders o SET status='cancelled' FROM venues v JOIN users u ON u.id=v.owner_id
    WHERE o.venue_id=v.id AND v.id=$1 AND o.request_id=$2 AND u.banned_at IS NULL
      AND o.status IN ('new','cancelled') RETURNING ${ticketColumns}`,
    [venueId, requestId],
  );
  if (result.rows[0]) return ticketFromRow(result.rows[0]);
  await readReceipt(db, venueId, requestId);
  throw new AppError(
    409,
    "Only pending orders can be cancelled.",
    "ORDER_STATUS_CHANGED",
  );
}
export async function orderInbox(
  db: Database,
  venueId: string,
  ownerId: string,
  history: boolean,
  offset: number,
  cursor?: [string, string],
) {
  const venue = (
    await db.pool.query<{
      enabled: boolean;
      pro: boolean;
      activeCount: string;
      pendingCount: string;
      arrivals: string;
      serverTime: Date;
    }>(
      `SELECT v.ordering_enabled AND u.plan='pro' AS enabled,u.plan='pro' AS pro,
      counts.*, v.order_arrivals::text AS arrivals, now() AS "serverTime"
      FROM venues v JOIN users u ON u.id=v.owner_id
      CROSS JOIN LATERAL (SELECT count(*) AS "activeCount", count(*) FILTER(WHERE o.status='new') AS "pendingCount"
        FROM venue_orders o WHERE o.venue_id=v.id AND o.status IN ('new','accepted')) counts WHERE v.id=$1 AND v.owner_id=$2`,
      [venueId, ownerId],
    )
  ).rows[0];
  if (!venue) throw new AppError(404, "Venue not found.");
  const statuses = history
    ? "('completed','declined','cancelled')"
    : "('new','accepted')";
  const direction = history ? "DESC" : "ASC";
  const boundary = cursor
    ? `AND (o.created_at,o.id) ${history ? "<" : ">"} ($5::timestamptz,$6::uuid)`
    : "";
  const rows = (
    await db.pool.query<TicketRow & { cursor_time: string }>(
      `
    SELECT ${ticketColumns},to_char(o.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_time
    FROM venue_orders o JOIN venues v ON v.id=o.venue_id
    WHERE v.id=$1 AND v.owner_id=$2 AND o.status IN ${statuses} ${boundary}
    ORDER BY o.created_at ${direction},o.id ${direction} LIMIT $3 OFFSET $4`,
      [
        venueId,
        ownerId,
        ordersPerPage + 1,
        cursor ? 0 : offset,
        ...(cursor ?? []),
      ],
    )
  ).rows;
  const page = rows.slice(0, ordersPerPage);
  const last = page.at(-1);
  const hasMore = rows.length > ordersPerPage;
  return {
    ...venue,
    activeCount: Number(venue.activeCount),
    pendingCount: Number(venue.pendingCount),
    serverTime: venue.serverTime.toISOString(),
    orders: page.map(ticketFromRow),
    hasMore,
    nextCursor: hasMore && last ? last.cursor_time + "~" + last.id : null,
  };
}
export async function setOrdering(
  db: Database,
  venueId: string,
  ownerId: string,
  enabled: boolean,
) {
  const result = await db.pool.query(
    "UPDATE venues v SET ordering_enabled=$3 FROM users u WHERE v.id=$1 AND v.owner_id=$2 AND u.id=v.owner_id AND u.plan='pro'",
    [venueId, ownerId, enabled],
  );
  if (!result.rowCount)
    throw new AppError(403, "A Pro venue is required to change ordering.");
}
export async function changeOrderStatus(
  db: Database,
  venueId: string,
  ownerId: string,
  id: string,
  status: Exclude<OrderStatus, "new" | "cancelled">,
) {
  const from = status === "completed" ? "accepted" : "new";
  const result = await db.pool.query(
    `UPDATE venue_orders o SET status=$4 FROM venues v
    WHERE o.id=$3 AND o.venue_id=$1 AND v.id=o.venue_id AND v.owner_id=$2 AND o.status IN ($5,$4) RETURNING o.id`,
    [venueId, ownerId, id, status, from],
  );
  if (!result.rowCount)
    throw new AppError(
      409,
      "This order is unavailable or its status has changed. Refresh the queue.",
    );
}

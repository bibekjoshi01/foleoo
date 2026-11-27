import { randomUUID } from "node:crypto";
import type { Database } from "./database.js";
import { AppError } from "./errors.js";
import type { PoolClient } from "pg";
import type { OrderLocation, LocationEdit } from "../shared/order-locations.js";

export async function listLocations(
  db: Database,
  venueId: string,
  ownerId: string,
) {
  const result = await db.pool.query<{ locations: OrderLocation[] }>(
    `
    SELECT COALESCE((SELECT json_agg(json_build_object('id',l.id,'name',l.name) ORDER BY lower(l.name),l.id)
      FROM order_locations l WHERE l.venue_id=v.id AND l.active),'[]'::json) AS locations
    FROM venues v JOIN users u ON v.owner_id=u.id WHERE v.id=$1 AND u.id=$2 AND u.plan='pro'`,
    [venueId, ownerId],
  );
  if (!result.rows[0]) throw new AppError(404, "Pro venue not found.");
  return result.rows[0].locations;
}

async function lockProVenue(
  client: PoolClient,
  venueId: string,
  ownerId: string,
) {
  const venue = await client.query(
    `SELECT v.id FROM venues v JOIN users u ON u.id=v.owner_id
      WHERE v.id=$1 AND u.id=$2 AND u.plan='pro' FOR UPDATE OF v FOR SHARE OF u`,
    [venueId, ownerId],
  );
  if (!venue.rowCount) throw new AppError(404, "Pro venue not found.");
}

export async function editLocations(
  db: Database,
  venueId: string,
  ownerId: string,
  edit: LocationEdit,
) {
  return db.transaction(async (client) => {
    await lockProVenue(client, venueId, ownerId);
    const current = (
      await client.query<OrderLocation>(
        "SELECT id,name FROM order_locations WHERE venue_id=$1 AND active ORDER BY lower(name),id FOR UPDATE",
        [venueId],
      )
    ).rows;
    const currentNames = new Map(current.map((item) => [item.id, item.name]));
    const matchesCurrent = (items: OrderLocation[]) =>
      items.length === current.length &&
      items.every((item) => currentNames.get(item.id) === item.name);
    if (matchesCurrent(edit.locations)) return current;
    if (!matchesCurrent(edit.previous))
      throw new AppError(
        409,
        "Locations changed since you opened this list.",
        "LOCATIONS_CHANGED",
      );
    const nextNames = new Map(
      edit.locations.map((item) => [item.id, item.name]),
    );
    const changed = current.filter(
      (item) => nextNames.get(item.id) !== item.name,
    );
    const renamed = edit.locations.filter(
      (item) =>
        currentNames.has(item.id) && currentNames.get(item.id) !== item.name,
    );
    const added = edit.locations.filter((item) => !currentNames.has(item.id));
    // Release the active names together so two locations can exchange names.
    await client.query(
      "UPDATE order_locations SET active=false WHERE venue_id=$1 AND id=ANY($2::uuid[])",
      [venueId, changed.map((item) => item.id)],
    );
    try {
      await client.query(
        `UPDATE order_locations l SET name=r.name,active=true FROM jsonb_to_recordset($2::jsonb) AS r(id uuid,name text)
        WHERE l.venue_id=$1 AND l.id=r.id`,
        [venueId, JSON.stringify(renamed)],
      );
      await client.query(
        `INSERT INTO order_locations(venue_id,id,name) SELECT $1,r.id,r.name FROM jsonb_to_recordset($2::jsonb) AS r(id uuid,name text)`,
        [venueId, JSON.stringify(added)],
      );
    } catch (error) {
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === "23505"
      )
        throw new AppError(
          409,
          "Give each location a different name or reload the list.",
        );
      throw error;
    }
    return (
      await client.query<OrderLocation>(
        "SELECT id,name FROM order_locations WHERE venue_id=$1 AND active ORDER BY lower(name),id",
        [venueId],
      )
    ).rows;
  });
}

export async function saveLocation(
  db: Database,
  venueId: string,
  ownerId: string,
  name: string,
  id?: string,
) {
  return db.transaction(async (client) => {
    await lockProVenue(client, venueId, ownerId);
    const duplicate = await client.query(
      "SELECT id FROM order_locations WHERE venue_id=$1 AND active AND lower(name)=lower($2) AND id IS DISTINCT FROM $3::uuid",
      [venueId, name, id ?? null],
    );
    if (duplicate.rowCount)
      throw new AppError(409, "A location with this name already exists.");
    const result = id
      ? await client.query<OrderLocation>(
          "UPDATE order_locations SET name=$2 WHERE venue_id=$1 AND id=$3 AND active RETURNING id,name",
          [venueId, name, id],
        )
      : await client.query<OrderLocation>(
          "INSERT INTO order_locations(venue_id,name,id) VALUES($1,$2,$3) RETURNING id,name",
          [venueId, name, randomUUID()],
        );
    if (!result.rows[0]) throw new AppError(404, "Location not found.");
    return result.rows[0];
  });
}
export async function retireLocation(
  db: Database,
  venueId: string,
  ownerId: string,
  id: string,
) {
  const result = await db.pool.query(
    `UPDATE order_locations l SET active=false FROM venues v JOIN users u ON v.owner_id=u.id
    WHERE l.venue_id=v.id AND v.id=$1 AND u.id=$2 AND u.plan='pro' AND l.id=$3`,
    [venueId, ownerId, id],
  );
  if (!result.rowCount) throw new AppError(404, "Location not found.");
}

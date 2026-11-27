import { randomUUID } from "node:crypto";
import type { Database } from "./database.js";
import { AppError } from "./errors.js";
import type { OrderLocation } from "../shared/order-locations.js";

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

export async function saveLocation(
  db: Database,
  venueId: string,
  ownerId: string,
  name: string,
  id?: string,
) {
  return db.transaction(async (client) => {
    const venue = await client.query(
      `SELECT v.id FROM venues v JOIN users u ON u.id=v.owner_id
      WHERE v.id=$1 AND u.id=$2 AND u.plan='pro' FOR UPDATE OF v FOR SHARE OF u`,
      [venueId, ownerId],
    );
    if (!venue.rowCount) throw new AppError(404, "Pro venue not found.");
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

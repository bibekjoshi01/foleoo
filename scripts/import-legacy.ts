import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { Database } from "../server/database.js";
import { loadConfig } from "../server/config.js";
import { menuSchema, type Menu } from "../shared/menu.js";
// Explicit operator action: legacy data is never assigned to an arbitrary signup.
const email = process.argv[2]?.trim().toLowerCase();
const sourceFile = process.argv[3];
if (!email || !sourceFile)
  throw new Error(
    "Usage: npm run migrate:legacy -- owner@example.com path/to/menu.json. Sign in with Google first.",
  );
const config = loadConfig();
const db = new Database(config);
try {
  await db.migrate();
  const raw: unknown = JSON.parse(
    await fs.readFile(path.resolve(sourceFile), "utf8"),
  );
  if (
    typeof raw !== "object" ||
    !raw ||
    !("draft" in raw) ||
    !("published" in raw)
  )
    throw new Error("Invalid legacy menu file.");
  const source = raw as { draft: Menu; published: Menu | null };
  const uploads = new Map<string, { id: string; data: Buffer }>();
  async function convert(value: Menu): Promise<Menu> {
    const menu = structuredClone(value);
    menu.qr.baseUrl = config.PUBLIC_URL;
    if (!Array.isArray(menu.items) || menu.items.length > 500)
      throw new Error("Invalid legacy items.");
    for (const item of menu.items) {
      if (typeof item.image !== "string")
        throw new Error("Invalid legacy photo.");
      if (
        item.image &&
        !item.image.startsWith("data:") &&
        !item.image.startsWith("/uploads/")
      )
        throw new Error(
          "Import photos as embedded JPG, PNG, or WebP data. Bundled and remote image paths are not supported.",
        );
      if (item.image.startsWith("/uploads/"))
        throw new Error(
          "The legacy file refers to uploads from another database. Use the original JSON export.",
        );
      if (!item.image.startsWith("data:")) continue;
      const match =
        /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(
          item.image,
        );
      if (!match || match[2]!.length > 2800000)
        throw new Error(
          "A legacy embedded photo exceeds the supported format or size.",
        );
      let upload = uploads.get(item.image);
      if (!upload) {
        const buffer = Buffer.from(match[2]!, "base64");
        if (buffer.length > 2000000)
          throw new Error("A legacy embedded photo exceeds 2 MB.");
        const image = sharp(buffer, {
          limitInputPixels: 20000000,
          animated: false,
        });
        const metadata = await image.metadata();
        if (
          !["jpeg", "png", "webp"].includes(metadata.format) ||
          (metadata.pages ?? 1) > 1
        )
          throw new Error("Unsupported legacy photo.");
        const data = await image
          .rotate()
          .resize({
            width: 1600,
            height: 1600,
            fit: "inside",
            withoutEnlargement: true,
          })
          .webp({ quality: 82 })
          .toBuffer();
        if (data.length > 1500000)
          throw new Error("Legacy photo exceeds storage size.");
        upload = { id: randomUUID(), data };
        uploads.set(item.image, upload);
      }
      item.image = `/uploads/${upload.id}.webp`;
    }
    return menuSchema.parse(menu);
  }
  const draft = await convert(source.draft);
  const published = source.published ? await convert(source.published) : null;
  if (
    uploads.size > 500 ||
    [...uploads.values()].reduce(
      (total, image) => total + image.data.length,
      0,
    ) > 50000000
  )
    throw new Error("Legacy photos exceed the per-venue storage quota.");
  await db.transaction(async (client) => {
    const owners = await client.query<{ id: string }>(
      "SELECT id FROM users WHERE lower(email)=$1",
      [email],
    );
    if (owners.rows.length !== 1)
      throw new Error(
        "Exactly one Google owner account must match this email.",
      );
    const ownerId = owners.rows[0]!.id;
    await client.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [
      ownerId,
    ]);
    const existing = await client.query<{ count: string }>(
      "SELECT count(*) FROM venues WHERE owner_id=$1",
      [ownerId],
    );
    if (Number(existing.rows[0]!.count) >= 10)
      throw new Error("This owner has reached the ten-venue limit.");
    await client.query(
      "INSERT INTO venues(id,owner_id,draft,published,published_at) VALUES($1,$2,$3,$4,$5)",
      [
        draft.id,
        ownerId,
        JSON.stringify(draft),
        published ? JSON.stringify(published) : null,
        published ? new Date() : null,
      ],
    );
    for (const upload of uploads.values())
      await client.query(
        "INSERT INTO uploads(id,venue_id,data,size) VALUES($1,$2,$3,$4)",
        [upload.id, draft.id, upload.data, upload.data.length],
      );
    await client.query(
      "INSERT INTO audit_events(user_id,venue_id,action,revision) VALUES($1,$2,$3,1)",
      [ownerId, draft.id, "venue.imported"],
    );
  });
  console.log(
    `Legacy menu imported with ${uploads.size} migrated photos. Its permanent ID is preserved. The original JSON file was not changed.`,
  );
} finally {
  await db.close();
}

import type { Request, Response } from "express";
import path from "node:path";
import { attachDatabasePool } from "@vercel/functions";
import { createApp } from "../server/app.js";
import { loadVercelConfig } from "../server/vercel-config.js";
import { Database } from "../server/database.js";
import { mountFrontend } from "../server/frontend.js";

const config = loadVercelConfig();
const db = new Database(config);
attachDatabasePool(db.pool);
const { app, logger, handleError } = createApp(config, db);
db.pool.on("error", (error) =>
  logger.error({ err: error }, "PostgreSQL pool error"),
);
mountFrontend(app, path.join(process.cwd(), "dist"), false);
app.use(handleError);

let initialization: Promise<void> | undefined;
export default async function handler(req: Request, res: Response) {
  try {
    // One migration check per warm instance; the database lock protects cold starts.
    initialization ??= db.migrate().catch((error: unknown) => {
      initialization = undefined;
      throw error;
    });
    await initialization;
  } catch (error) {
    logger.error({ err: error }, "Database initialization failed");
    res.setHeader("Cache-Control", "no-store");
    res.statusCode = 503;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        error: "Service temporarily unavailable.",
        code: "DATABASE_UNAVAILABLE",
      }),
    );
    return;
  }
  app(req, res);
}

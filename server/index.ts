import express from "express";
import path from "node:path";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { Database } from "./database.js";

let vite: import("vite").ViteDevServer | undefined;
const config = loadConfig();
const db = new Database(config);
await db.migrate();
const { app, logger, handleError } = createApp(config, db);
db.pool.on("error", (error) =>
  logger.error({ err: error }, "PostgreSQL pool error"),
);
if (config.production) {
  app.use(
    express.static(path.join(config.root, "dist"), {
      index: false,
      maxAge: "1h",
      setHeaders(res, file) {
        if (file.includes(`${path.sep}assets${path.sep}`))
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      },
    }),
  );
  app.get(["/", "/login", "/m/:id"], (_req, res) =>
    res
      .set("Cache-Control", "no-store")
      .sendFile(path.join(config.root, "dist", "index.html")),
  );
  app.use((_req, res) =>
    res.status(404).json({ error: "Page not found.", code: "NOT_FOUND" }),
  );
} else {
  const { createServer } = await import("vite");
  vite = await createServer({
    server: { middlewareMode: true },
    appType: "spa",
  });
  app.use(vite.middlewares);
}
app.use(handleError);
const server = app.listen(config.PORT, config.HOST, () =>
  logger.info({ port: config.PORT }, "Foleoo ready"),
);
server.requestTimeout = 30000;
server.headersTimeout = 15000;
server.keepAliveTimeout = 5000;
const cleanup = setInterval(() => {
  void db
    .cleanup()
    .catch((error) => logger.error({ err: error }, "Cleanup failed"));
}, 600000);
cleanup.unref();
let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  clearInterval(cleanup);
  const deadline = setTimeout(() => {
    server.closeAllConnections();
    logger.error("Graceful shutdown timed out");
    process.exit(1);
  }, 30000);
  deadline.unref();
  server.close(async () => {
    try {
      await Promise.all([db.close(), vite?.close()]);
    } finally {
      clearTimeout(deadline);
    }
  });
}
process.on("SIGTERM", () => {
  void shutdown();
});
process.on("SIGINT", () => {
  void shutdown();
});

import express, { type Express } from "express";
import path from "node:path";

export function mountFrontend(
  app: Express,
  directory: string,
  serveAssets = true,
) {
  if (serveAssets) {
    app.use(
      express.static(directory, {
        index: false,
        maxAge: "1h",
        setHeaders(res, file) {
          if (file.includes(`${path.sep}assets${path.sep}`))
            res.setHeader(
              "Cache-Control",
              "public, max-age=31536000, immutable",
            );
        },
      }),
    );
  }
  app.get(
    ["/", "/login", "/privacy", "/terms", "/m/:id", "/s/:id", "/vendor-login"],
    (req, res) => {
      res.set("Cache-Control", "no-store");
      if (req.path === "/vendor-login")
        res.set("X-Robots-Tag", "noindex, nofollow");
      res.sendFile("index.html", { root: directory });
    },
  );
  app.use((_req, res) =>
    res.status(404).json({ error: "Page not found.", code: "NOT_FOUND" }),
  );
}

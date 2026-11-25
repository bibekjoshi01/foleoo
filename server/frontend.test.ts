import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import supertest from "supertest";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { mountFrontend } from "./frontend.js";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import type { Database } from "./database.js";

test("SPA pages are uncached and retain routes when Vercel serves assets separately", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "foleoo-frontend-"));
  try {
    await writeFile(
      path.join(directory, "index.html"),
      "<!doctype html><title>Foleoo</title>",
    );
    await mkdir(path.join(directory, "assets"));
    await writeFile(path.join(directory, "assets/app.js"), "export {};");
    for (const serveAssets of [true, false]) {
      const app = express();
      mountFrontend(app, directory, serveAssets);
      for (const url of ["/", "/login", "/m/venue-id"]) {
        const response = await supertest(app).get(url).expect(200);
        assert.match(response.text, /<title>Foleoo<\/title>/);
        assert.equal(response.headers["cache-control"], "no-store");
      }
      const asset = await supertest(app)
        .get("/assets/app.js")
        .expect(serveAssets ? 200 : 404);
      if (serveAssets)
        assert.match(asset.headers["cache-control"], /immutable/);
      await supertest(app).get("/missing").expect(404);
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("scheduled cleanup requires its own secret and never runs for unauthenticated requests", async () => {
  let calls = 0;
  const db = {
    async cleanup() {
      calls++;
    },
  } as unknown as Database;
  const secret = "a-test-cron-secret-at-least-32-characters";
  const config = loadConfig({
    NODE_ENV: "test",
    DATABASE_URL: "postgresql://test@localhost/test",
    GOOGLE_CLIENT_ID: "test-client",
    GOOGLE_CLIENT_SECRET: "test-secret",
    LOG_LEVEL: "silent",
    CRON_SECRET: secret,
  });
  const { app, handleError } = createApp(config, db);
  app.use(handleError);
  await supertest(app).get("/api/internal/cleanup").expect(401);
  await supertest(app)
    .get("/api/internal/cleanup")
    .set("Authorization", "Bearer wrong")
    .expect(401);
  assert.equal(calls, 0);
  const result = await supertest(app)
    .get("/api/internal/cleanup")
    .set("Authorization", `Bearer ${secret}`)
    .expect(200);
  assert.equal(calls, 1);
  assert.equal(result.headers["cache-control"], "no-store");
  const disabled = createApp({ ...config, CRON_SECRET: undefined }, db);
  disabled.app.use(disabled.handleError);
  await supertest(disabled.app).get("/api/internal/cleanup").expect(503);
  assert.equal(calls, 1);
});

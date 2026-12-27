import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import supertest from "supertest";
import sharp from "sharp";
import { createApp } from "./app.js";
import { Database } from "./database.js";
import { loadConfig } from "./config.js";
import type { GoogleProvider } from "./google.js";
import type { AuthSession, MenuState, Menu } from "../shared/menu.js";
import { createTestMenu } from "../tests/fixtures/menu.js";

const testMenu = createTestMenu();

const url = process.env.TEST_DATABASE_URL;
if (!url)
  throw new Error(
    "Set TEST_DATABASE_URL to a disposable PostgreSQL database before running integration tests.",
  );
const schema = `folio_test_${randomUUID().replaceAll("-", "")}`;
const config = loadConfig({
  NODE_ENV: "test",
  DATABASE_URL: url,
  PUBLIC_URL: "http://localhost:3000",
  GOOGLE_CLIENT_ID: "test-client",
  GOOGLE_CLIENT_SECRET: "test-secret",
  VENDOR_USERNAME: "vendor-test",
  VENDOR_PASSWORD: "vendor-test-password-at-least-sixteen",
  LOG_LEVEL: "silent",
});
const bootstrap = new Pool({ connectionString: url });
const db = new Database(config, schema);
// The Google boundary is substituted; every session, authorization, mutation,
// image, conflict, and public read below uses the real app and PostgreSQL.
const google: GoogleProvider = {
  async begin(state, nonce) {
    return {
      url: `https://accounts.google.test/auth?state=${state}&nonce=${nonce}`,
      verifier: "test-pkce-verifier",
    };
  },
  async complete(code, verifier, nonce) {
    if (
      !code.startsWith("owner-") ||
      verifier !== "test-pkce-verifier" ||
      !nonce
    )
      throw new Error("Rejected identity.");
    return { sub: code, email: `${code}@example.com`, name: code };
  },
};
const { app, handleError } = createApp(config, db, google);
app.use(handleError);
type Agent = ReturnType<typeof supertest.agent>;
let ownerA: { agent: Agent; session: AuthSession };
let ownerB: { agent: Agent; session: AuthSession };
let venueA: string;
let venueB: string;
let imageUrl: string;
async function login(code: string) {
  const agent = supertest.agent(app);
  const start = await agent.get("/api/auth/google").expect(302);
  const state = new URL(start.headers.location as string).searchParams.get(
    "state",
  )!;
  await agent
    .get("/api/auth/google/callback")
    .query({ state, code })
    .expect(302)
    .expect("Location", "/");
  const response = await agent.get("/api/auth/session").expect(200);
  return { agent, session: response.body as AuthSession };
}
async function loginVendor() {
  const agent = supertest.agent(app);
  const signedIn = await agent
    .post("/api/vendor/auth/login")
    .set("Origin", config.PUBLIC_URL)
    .send({
      username: config.VENDOR_USERNAME,
      password: config.VENDOR_PASSWORD,
    })
    .expect(200);
  const session = await agent.get("/api/vendor/auth/session").expect(200);
  const cookie = (
    signedIn.headers["set-cookie"] as unknown as string[]
  )[0]!.split(";")[0]!;
  return { agent, csrfToken: session.body.csrfToken as string, cookie };
}
async function read(owner: typeof ownerA, id: string) {
  return (await owner.agent.get(`/api/venues/${id}/menu`).expect(200))
    .body as MenuState;
}
function draftFor(state: MenuState): Menu {
  return {
    ...structuredClone(testMenu),
    id: state.draft.id,
    qr: state.draft.qr,
    restaurant: {
      ...testMenu.restaurant,
      name: state.draft.restaurant.name,
    },
  };
}
function put(owner: typeof ownerA, id: string, menu: Menu, revision: number) {
  return owner.agent
    .put(`/api/venues/${id}/menu`)
    .set("Origin", config.PUBLIC_URL)
    .set("X-CSRF-Token", owner.session.csrfToken)
    .send({ menu, revision });
}
function publish(owner: typeof ownerA, id: string, revision: number) {
  return owner.agent
    .post(`/api/venues/${id}/publish`)
    .set("Origin", config.PUBLIC_URL)
    .set("X-CSRF-Token", owner.session.csrfToken)
    .send({ revision });
}

before(async () => {
  await bootstrap.query(`CREATE SCHEMA ${schema}`);
  await db.migrate();
  await db.migrate();
  ownerA = await login("owner-a");
  ownerB = await login("owner-b");
  for (const [owner, name] of [
    [ownerA, "Venue A"],
    [ownerB, "Venue B"],
  ] as const) {
    const response = await owner.agent
      .post("/api/venues")
      .set("Origin", config.PUBLIC_URL)
      .set("X-CSRF-Token", owner.session.csrfToken)
      .send({ name, currency: "NPR" })
      .expect(201);
    if (name === "Venue A") venueA = response.body.id as string;
    else venueB = response.body.id as string;
  }
});
after(async () => {
  await db.close();
  await bootstrap.query(`DROP SCHEMA ${schema} CASCADE`);
  await bootstrap.end();
});

test("the QR origin migration updates existing venue links to the configured domain", async () => {
  await db.pool.query(
    `UPDATE venues
     SET draft=jsonb_set(
           draft #- '{restaurant,contactNumber}' #- '{restaurant,website}',
           '{qr,baseUrl}',to_jsonb($2::text),false),
         published=jsonb_set(
           draft #- '{restaurant,contactNumber}' #- '{restaurant,website}',
           '{qr,baseUrl}',to_jsonb($2::text),false),
         revision=1
     WHERE id=$1`,
    [venueA, "https://old-domain.example"],
  );
  await db.pool.query("DELETE FROM schema_migrations WHERE version IN (6,7)");

  await db.migrate();

  const state = await read(ownerA, venueA);
  assert.equal(state.draft.qr.baseUrl, config.PUBLIC_URL);
  assert.equal(state.published?.qr.baseUrl, config.PUBLIC_URL);
  assert.equal(state.draft.restaurant.contactNumber, "");
  assert.equal(state.draft.restaurant.website, "");
  assert.equal(state.published?.restaurant.contactNumber, "");
  assert.equal(state.published?.restaurant.website, "");
  assert.equal(state.revision, 3);
  await db.pool.query("UPDATE venues SET published=NULL WHERE id=$1", [venueA]);
});

test("invalid vendor credentials disable vendor login without taking down the app", async () => {
  const credentialSets = [
    { VENDOR_USERNAME: "operator" },
    { VENDOR_USERNAME: "operator", VENDOR_PASSWORD: "short" },
    {
      VENDOR_USERNAME: "operator",
      VENDOR_PASSWORD: "x".repeat(257),
    },
    {
      VENDOR_USERNAME: " ",
      VENDOR_PASSWORD: "a-unique-password-at-least-16-chars",
    },
  ];

  for (const credentials of credentialSets) {
    const invalidConfig = loadConfig({
      NODE_ENV: "test",
      DATABASE_URL: url,
      PUBLIC_URL: config.PUBLIC_URL,
      GOOGLE_CLIENT_ID: "test-client",
      GOOGLE_CLIENT_SECRET: "test-secret",
      LOG_LEVEL: "silent",
      ...credentials,
    });
    const invalidCredentialApp = createApp(invalidConfig, db, google);
    invalidCredentialApp.app.use(invalidCredentialApp.handleError);

    await supertest(invalidCredentialApp.app)
      .get("/health/live")
      .expect(200)
      .expect({ status: "ok" });
    const login = await supertest(invalidCredentialApp.app)
      .post("/api/vendor/auth/login")
      .set("Origin", config.PUBLIC_URL)
      .send({
        username: "operator",
        password: "a-unique-password-at-least-16-chars",
      })
      .expect(503);
    assert.equal(login.body.code, "VENDOR_NOT_CONFIGURED");
  }
});

test("owner routes require authentication; guest route does not expose a draft", async () => {
  await supertest(app).get("/api/auth/session").expect(401);
  await supertest(app).get(`/api/venues/${venueA}/menu`).expect(401);
  await supertest(app).get(`/api/public/${venueA}`).expect(404);
  const state = await read(ownerA, venueA);
  assert.equal(state.published, null);
  assert.equal(state.draft.items.length, 0);
  assert.equal(state.draft.restaurant.name, "Venue A");
  for (const field of [
    "tagline",
    "description",
    "address",
    "wifi",
    "wifiPassword",
    "hours",
    "contactNumber",
    "website",
  ] as const)
    assert.equal(state.draft.restaurant[field], "");
});
test("a venue needs an available item before its first publication", async () => {
  const empty = await read(ownerA, venueA);
  const result = await publish(ownerA, venueA, empty.revision).expect(400);
  assert.equal(result.body.code, "EMPTY_MENU");
  assert.equal((await read(ownerA, venueA)).published, null);
});
test("sessions use HttpOnly SameSite cookies; production adds Secure and __Host prefix", async () => {
  const start = await supertest(app).get("/api/auth/google").expect(302);
  const cookie = String(start.headers["set-cookie"]);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  const prodConfig = loadConfig({
    ...process.env,
    NODE_ENV: "production",
    PUBLIC_URL: "https://folio.example.com",
    DATABASE_URL: url,
    GOOGLE_CLIENT_ID: "test-client",
    GOOGLE_CLIENT_SECRET: "test-secret",
    VENDOR_USERNAME: config.VENDOR_USERNAME,
    VENDOR_PASSWORD: config.VENDOR_PASSWORD,
    TRUST_PROXY: "1",
    LOG_LEVEL: "silent",
  });
  const prod = createApp(prodConfig, db, google);
  prod.app.use(prod.handleError);
  await supertest(prod.app).get("/api/auth/google").expect(426);
  const secure = await supertest(prod.app)
    .get("/api/auth/google")
    .set("X-Forwarded-Proto", "https")
    .expect(302);
  assert.match(String(secure.headers["set-cookie"]), /__Host-folio_oauth=/);
  assert.match(String(secure.headers["set-cookie"]), /; Secure/);
  const vendorSecure = await supertest(prod.app)
    .post("/api/vendor/auth/login")
    .set("X-Forwarded-Proto", "https")
    .set("Origin", "https://folio.example.com")
    .send({
      username: config.VENDOR_USERNAME,
      password: config.VENDOR_PASSWORD,
    })
    .expect(200);
  const vendorCookie = String(vendorSecure.headers["set-cookie"]);
  assert.match(vendorCookie, /__Secure-foleoo_vendor=/);
  assert.match(vendorCookie, /; Path=\/api\/vendor/);
  assert.match(vendorCookie, /HttpOnly/);
  assert.match(vendorCookie, /SameSite=Strict/);
  assert.match(vendorCookie, /; Secure/);
});
test("OAuth callback rejects missing, foreign, tampered, and replayed state", async () => {
  await supertest(app)
    .get("/api/auth/google/callback?state=bad&code=owner-attacker")
    .expect("Location", "/login?error=login_failed");
  const agent = supertest.agent(app);
  const start = await agent.get("/api/auth/google").expect(302);
  const state = new URL(start.headers.location as string).searchParams.get(
    "state",
  )!;
  const cookie = (start.headers["set-cookie"] as unknown as string[])[0]!.split(
    ";",
  )[0]!;
  await supertest(app)
    .get("/api/auth/google/callback")
    .query({ state, code: "owner-a" })
    .expect("Location", "/login?error=login_failed");
  await agent
    .get("/api/auth/google/callback")
    .query({ state, code: "owner-a" })
    .expect("Location", "/");
  await supertest(app)
    .get("/api/auth/google/callback")
    .set("Cookie", cookie)
    .query({ state, code: "owner-a" })
    .expect("Location", "/login?error=login_failed");
  await supertest(app)
    .get("/api/auth/google/callback")
    .set("Cookie", cookie)
    .query({ state: state.slice(0, -1) + "x", code: "owner-a" })
    .expect("Location", "/login?error=login_failed");
});
test("Google failure does not create a session", async () => {
  const agent = supertest.agent(app);
  const start = await agent.get("/api/auth/google");
  const state = new URL(start.headers.location as string).searchParams.get(
    "state",
  );
  await agent
    .get("/api/auth/google/callback")
    .query({ state, code: "rejected" })
    .expect("Location", "/login?error=login_failed");
  await agent.get("/api/auth/session").expect(401);
});
test("all tenant reads, writes, publishing, and uploads reject other owners", async () => {
  const state = await read(ownerA, venueA);
  await ownerB.agent.get(`/api/venues/${venueA}/menu`).expect(404);
  await put(ownerB, venueA, state.draft, state.revision).expect(404);
  await publish(ownerB, venueA, state.revision).expect(404);
  await ownerB.agent
    .post(`/api/venues/${venueA}/images`)
    .set("Origin", config.PUBLIC_URL)
    .set("X-CSRF-Token", ownerB.session.csrfToken)
    .set("Content-Type", "image/png")
    .send(Buffer.from("invalid"))
    .expect(404);
});
test("CSRF token and same-origin checks protect every mutation", async () => {
  await ownerA.agent
    .post("/api/venues")
    .set("Origin", config.PUBLIC_URL)
    .set("X-CSRF-Token", "é".repeat(43))
    .send({ name: "Forbidden" })
    .expect(403);
  await ownerA.agent
    .post("/api/venues")
    .set("Origin", "https://evil.example")
    .set("X-CSRF-Token", ownerA.session.csrfToken)
    .send({ name: "Forbidden" })
    .expect(403);
  await ownerA.agent
    .post("/api/venues")
    .set("Origin", config.PUBLIC_URL)
    .send({ name: "Forbidden" })
    .expect(403);
  await ownerA.agent
    .post("/api/venues")
    .set("X-CSRF-Token", ownerA.session.csrfToken)
    .send({ name: "Forbidden" })
    .expect(403);
  await ownerA.agent
    .post("/api/auth/logout")
    .set("Origin", config.PUBLIC_URL)
    .expect(403);
});
test("publishing exposes available dishes only, and draft changes do not leak", async () => {
  const initial = await read(ownerA, venueA);
  const menu = draftFor(initial);
  menu.restaurant.wifiPassword = "leftover-test-password";
  menu.wifiQr = { ...menu.qr, template: "orbit", heading: "Guest Wi-Fi" };
  menu.socialQr = {
    platform: "instagram",
    links: {
      instagram: "https://www.instagram.com/testvenue",
      facebook: "",
      tiktok: "",
      youtube: "",
      whatsapp: "",
      website: "",
    },
    design: { ...menu.qr, template: "bold", heading: "Follow Us" },
  };
  const saved = await put(ownerA, venueA, menu, initial.revision).expect(200);
  const persisted = await read(ownerA, venueA);
  assert.deepEqual(persisted.draft.wifiQr, menu.wifiQr);
  assert.deepEqual(persisted.draft.socialQr, menu.socialQr);
  await publish(ownerA, venueA, saved.body.revision as number).expect(200);
  const before = await supertest(app).get(`/api/public/${venueA}`).expect(200);
  assert.equal(before.body.menu.restaurant.wifiPassword, "");
  assert.equal(before.body.menu.qr, undefined);
  assert.equal(before.body.menu.wifiQr, undefined);
  assert.equal(before.body.menu.socialQr, undefined);
  assert.ok(
    before.body.menu.items.every(
      (item: Menu["items"][number]) => item.available,
    ),
  );
  assert.equal(before.body.menu.items.length, 3);
  assert.equal(before.headers["cache-control"], "no-store");
  const state = await read(ownerA, venueA);
  menu.items[0]!.price = 777;
  menu.restaurant.name = "A renamed venue";
  await put(ownerA, venueA, menu, state.revision).expect(200);
  const after = await supertest(app).get(`/api/public/${venueA}`).expect(200);
  assert.equal(after.body.menu.items[0].price, 250);
  assert.equal(after.body.menu.restaurant.name, "Venue A");
});
test("guest feedback trims a supplied name and stores an empty name as null", async () => {
  await ownerA.agent
    .put(`/api/venues/${venueA}/feedback/enabled`)
    .set("Origin", config.PUBLIC_URL)
    .set("X-CSRF-Token", ownerA.session.csrfToken)
    .send({ enabled: true })
    .expect(200);
  await supertest(app)
    .post(`/api/public/${venueA}/feedback`)
    .send({
      message: "  Lovely coffee and friendly service.  ",
      fullName: "  Bibek Joshi  ",
    })
    .expect(204);
  await supertest(app)
    .post(`/api/public/${venueA}/feedback`)
    .send({ message: "Thanks for a great visit." })
    .expect(204);

  const inbox = await ownerA.agent
    .get(`/api/venues/${venueA}/feedback`)
    .expect(200);
  assert.equal(inbox.body.enabled, true);
  assert.equal(inbox.body.feedback[0].message, "Thanks for a great visit.");
  assert.equal(inbox.body.feedback[0].fullName, null);
  assert.equal(inbox.body.feedback[1].fullName, "Bibek Joshi");
  assert.equal(
    inbox.body.feedback[1].message,
    "Lovely coffee and friendly service.",
  );
});
test("order pages return 20 tickets and continue from the last ticket when the queue changes", async () => {
  const url = `/api/venues/${venueA}/orders`;
  const lines = JSON.stringify([
    { itemId: "drink", name: "Coffee", unitMinor: 200, quantity: 1 },
  ]);
  await db.pool.query(
    `INSERT INTO venue_orders (id,venue_id,request_id,request_hash,table_label,currency,lines,total_minor,status,created_at)
    SELECT gen_random_uuid(),$1,gen_random_uuid(),'qa','8','NPR',$2::jsonb,200,status,
      timestamptz '2026-01-01 10:00:00+00' + (n/2)*interval '1 microsecond'
    FROM generate_series(1,45) n CROSS JOIN (VALUES ('new'),('completed')) AS groups(status)`,
    [venueA, lines],
  );
  for (const view of ["active", "history"]) {
    const readPage = async (cursor?: string) =>
      (
        await ownerA.agent
          .get(url)
          .query({ view, ...(cursor ? { cursor } : {}) })
          .expect(200)
      ).body;
    const first = await readPage();
    assert.equal(first.orders.length, 20);
    assert.equal(first.activeCount, view === "active" ? 45 : 44);
    if (view === "active")
      await db.pool.query(
        "UPDATE venue_orders SET status='cancelled' WHERE id=$1",
        [first.orders[0].id],
      );
    const second = await readPage(first.nextCursor);
    const third = await readPage(second.nextCursor);
    assert.equal(second.orders.length, 20);
    assert.equal(second.activeCount, 44);
    assert.equal(third.orders.length, view === "active" ? 5 : 6);
    assert.equal(third.nextCursor, null);
    const tickets = [...first.orders, ...second.orders, ...third.orders];
    assert.equal(new Set(tickets.map((t) => t.id)).size, tickets.length);
  }
  await ownerA.agent.get(url).query({ cursor: "invalid" }).expect(400);
});

test("published menu openings aggregate by venue and stay owner-scoped", async () => {
  const versions = await db.pool.query<{ version: number }>(
    "SELECT version FROM schema_migrations ORDER BY version",
  );
  assert.deepEqual(
    versions.rows.map((row) => row.version),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  );

  await supertest(app).post(`/api/public/${venueA}/view`).expect(204);
  await supertest(app).post(`/api/public/${venueA}/view`).expect(204);
  await supertest(app).post(`/api/public/${venueB}/view`).expect(404);

  const analytics = await ownerA.agent
    .get(`/api/venues/${venueA}/analytics?days=7`)
    .expect(200);
  assert.equal(analytics.body.days, 7);
  assert.equal(analytics.body.totalViews, 2);
  assert.equal(analytics.body.todayViews, 2);
  assert.equal(analytics.body.dailyViews.length, 7);
  assert.equal(analytics.body.dailyViews.at(-1).views, 2);
  assert.equal(analytics.body.dailyViews[0].views, 0);

  await ownerB.agent.get(`/api/venues/${venueA}/analytics`).expect(404);
  const otherVenue = await ownerB.agent
    .get(`/api/venues/${venueB}/analytics?days=7`)
    .expect(200);
  assert.equal(otherVenue.body.totalViews, 0);
  await ownerA.agent
    .get(`/api/venues/${venueA}/analytics?days=365`)
    .expect(400);
});
test("concurrent stale edits cannot silently overwrite each other", async () => {
  const state = await read(ownerA, venueA);
  const a = structuredClone(state.draft);
  const b = structuredClone(state.draft);
  a.items[0]!.price = 111;
  b.items[0]!.price = 222;
  const results = await Promise.all([
    put(ownerA, venueA, a, state.revision),
    put(ownerA, venueA, b, state.revision),
  ]);
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
  await publish(ownerA, venueA, state.revision).expect(409);
  const latest = await read(ownerA, venueA);
  assert.ok([111, 222].includes(latest.draft.items[0]!.price));
  await publish(ownerA, venueA, latest.revision).expect(200);
  const guest = await supertest(app).get(`/api/public/${venueA}`).expect(200);
  assert.equal(guest.body.menu.id, venueA);
});
test("offer prices persist privately, publish explicitly and can be toggled off", async () => {
  const created = await ownerA.agent
    .post("/api/venues")
    .set("Origin", config.PUBLIC_URL)
    .set("X-CSRF-Token", ownerA.session.csrfToken)
    .send({ name: "Offer Test Venue" })
    .expect(201);
  const id = created.body.id as string;
  let state = await read(ownerA, id);
  const menu = draftFor(state);
  await put(ownerA, id, menu, state.revision).expect(200);
  state = await read(ownerA, id);
  await publish(ownerA, id, state.revision).expect(200);
  state = await read(ownerA, id);
  menu.items[0] = { ...menu.items[0], offer: true, offerPrice: 200 };
  const saved = await put(ownerA, id, menu, state.revision).expect(200);
  assert.equal(saved.body.draft.items[0].offerPrice, 200);
  const privateGuest = await supertest(app)
    .get(`/api/public/${id}`)
    .expect(200);
  assert.equal(privateGuest.body.menu.items[0].offer, undefined);
  await publish(ownerA, id, saved.body.revision as number).expect(200);
  const published = await supertest(app).get(`/api/public/${id}`).expect(200);
  assert.equal(published.body.menu.items[0].offer, true);
  assert.equal(published.body.menu.items[0].offerPrice, 200);
  assert.equal(published.body.menu.items[0].price, 250);
  state = await read(ownerA, id);
  const invalid = structuredClone(state.draft);
  invalid.items[0].offerPrice = 250;
  await put(ownerA, id, invalid, state.revision).expect(400);
  assert.equal((await read(ownerA, id)).revision, state.revision);
  menu.items[0].offer = false;
  const disabled = await put(ownerA, id, menu, state.revision).expect(200);
  assert.equal(
    (await supertest(app).get(`/api/public/${id}`).expect(200)).body.menu
      .items[0].offer,
    true,
  );
  await publish(ownerA, id, disabled.body.revision as number).expect(200);
  const after = await supertest(app).get(`/api/public/${id}`).expect(200);
  assert.equal(after.body.menu.items[0].offer, false);
  assert.equal(after.body.menu.items[0].offerPrice, 200);
  assert.equal(after.body.menu.items[0].price, 250);
});
test("permanent links and schema constraints cannot be changed by clients", async () => {
  const state = await read(ownerA, venueA);
  const menu = structuredClone(state.draft);
  menu.id = "another-id";
  await put(ownerA, venueA, menu, state.revision).expect(400);
  menu.id = venueA;
  menu.qr.baseUrl = "https://evil.example";
  await put(ownerA, venueA, menu, state.revision).expect(400);
  menu.qr.baseUrl = config.PUBLIC_URL;
  menu.items[0]!.price = -1;
  await put(ownerA, venueA, menu, state.revision).expect(400);
  menu.items[0]!.price = 10.001;
  await put(ownerA, venueA, menu, state.revision).expect(400);
  menu.items[0]!.price = 10;
  menu.items[0]!.image = "javascript:alert(1)";
  await put(ownerA, venueA, menu, state.revision).expect(400);
  menu.items[0]!.image = "/images/removed-demo.jpg";
  await put(ownerA, venueA, menu, state.revision).expect(400);
});
test("uploads reject spoofed and oversized files, strip metadata, and keep drafts private", async () => {
  const upload = (buffer: Buffer) =>
    ownerA.agent
      .post(`/api/venues/${venueA}/images`)
      .set("Origin", config.PUBLIC_URL)
      .set("X-CSRF-Token", ownerA.session.csrfToken)
      .set("Content-Type", "image/png")
      .send(buffer);
  await upload(Buffer.from("<script>bad file</script>")).expect(400);
  await upload(Buffer.alloc(2100000)).expect(413);
  const png = await sharp({
    create: { width: 10, height: 10, channels: 3, background: "#ff0000" },
  })
    .png()
    .toBuffer();
  const result = await upload(png).expect(201);
  imageUrl = result.body.url as string;
  assert.match(imageUrl, /^\/uploads\/[0-9a-f-]{36}\.webp$/);
  await supertest(app)
    .get(imageUrl)
    .expect("Cache-Control", "private, no-store")
    .expect(404);
  await ownerB.agent.get(imageUrl).expect(404);
  const image = await ownerA.agent
    .get(imageUrl)
    .expect(200)
    .expect("Content-Type", /image\/webp/);
  assert.equal(image.headers["cache-control"], "private, no-store");
  const metadata = await sharp(image.body as Buffer).metadata();
  assert.equal(metadata.format, "webp");
  assert.equal(metadata.exif, undefined);
});
test("a tenant cannot attach another tenant’s image; published photos become public", async () => {
  const b = await read(ownerB, venueB);
  const otherMenu = draftFor(b);
  otherMenu.items[0]!.image = imageUrl;
  await put(ownerB, venueB, otherMenu, b.revision).expect(400);
  const a = await read(ownerA, venueA);
  a.draft.items[0]!.image = imageUrl;
  const saved = await put(ownerA, venueA, a.draft, a.revision).expect(200);
  await publish(ownerA, venueA, saved.body.revision as number).expect(200);
  const image = await supertest(app).get(imageUrl).expect(200);
  assert.equal(image.headers["cache-control"], "private, no-cache");
  await supertest(app)
    .get(imageUrl)
    .set("If-None-Match", image.headers.etag)
    .expect(304);
  const latest = await read(ownerA, venueA);
  latest.draft.items[0]!.available = false;
  const hidden = await put(
    ownerA,
    venueA,
    latest.draft,
    latest.revision,
  ).expect(200);
  await publish(ownerA, venueA, hidden.body.revision).expect(200);
  await supertest(app)
    .get(imageUrl)
    .set("If-None-Match", image.headers.etag)
    .expect(404);
  await ownerA.agent
    .get(imageUrl)
    .expect("Cache-Control", "private, no-store")
    .expect(200);
});
test("storage and rate-limit state survive new database connections", async () => {
  const key = `test:${randomUUID()}`;
  assert.equal((await db.rateLimit(key, 2, 60000)).allowed, true);
  assert.equal((await db.rateLimit(key, 2, 60000)).allowed, true);
  const restarted = new Database(config, schema);
  try {
    assert.equal((await restarted.rateLimit(key, 2, 60000)).allowed, false);
    const state = await restarted.menu(venueA, ownerA.session.user.id);
    assert.ok(state.published);
    assert.equal(state.published.id, venueA);
  } finally {
    await restarted.close();
  }
});
test("unknown endpoints and malformed JSON return safe errors with request IDs", async () => {
  const missing = await supertest(app).get("/api/missing").expect(404);
  assert.equal(missing.body.code, "NOT_FOUND");
  assert.equal(missing.body.requestId, missing.headers["x-request-id"]);
  assert.ok(!missing.body.stack);
  await ownerA.agent
    .post("/api/venues")
    .set("Origin", config.PUBLIC_URL)
    .set("X-CSRF-Token", ownerA.session.csrfToken)
    .set("Content-Type", "application/json")
    .send("{broken")
    .expect(400);
  const headers = await supertest(app).get("/health/ready").expect(200);
  assert.equal(headers.headers["x-content-type-options"], "nosniff");
  assert.match(
    headers.headers["content-security-policy"],
    /frame-ancestors 'none'/,
  );
  assert.equal(headers.headers["x-powered-by"], undefined);
});
test("legacy migration preserves the original file and imports photos atomically", async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "folio-import-"));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const menu = structuredClone(testMenu);
  menu.id = "legacy-import-fixture";
  const photo = await sharp({
    create: { width: 5, height: 5, channels: 3, background: "#00ff00" },
  })
    .png()
    .toBuffer();
  menu.items[0]!.image = `data:image/png;base64,${photo.toString("base64")}`;
  const original = JSON.stringify({ draft: menu, published: menu });
  const file = path.join(directory, "menu.json");
  await fs.writeFile(file, original);
  const connection = new URL(url!);
  connection.searchParams.set("options", `-c search_path=${schema}`);
  const options = {
    cwd: config.root,
    env: {
      ...process.env,
      NODE_ENV: "test",
      DATABASE_URL: connection.toString(),
      GOOGLE_CLIENT_ID: "test-client",
      GOOGLE_CLIENT_SECRET: "test-secret",
      PUBLIC_URL: config.PUBLIC_URL,
    },
  };
  const run = () =>
    promisify(execFile)(
      process.execPath,
      [
        "--import",
        "tsx",
        "scripts/import-legacy.ts",
        ownerA.session.user.email,
        file,
      ],
      options,
    );
  await run();
  const imported = await db.menu(menu.id, ownerA.session.user.id);
  assert.equal(imported.draft.items[0]!.price, 250);
  assert.match(imported.draft.items[0]!.image, /^\/uploads\//);
  assert.equal(await fs.readFile(file, "utf8"), original);
  const photos = await db.pool.query(
    "SELECT id FROM uploads WHERE venue_id=$1",
    [menu.id],
  );
  assert.equal(photos.rowCount, 1);
  await assert.rejects(run());
  assert.equal(
    (await db.pool.query("SELECT id FROM uploads WHERE venue_id=$1", [menu.id]))
      .rowCount,
    1,
  );
});
test("venue quotas are enforced transactionally", async () => {
  for (let i = 0; i < 2; i++)
    await ownerB.agent
      .post("/api/venues")
      .set("Origin", config.PUBLIC_URL)
      .set("X-CSRF-Token", ownerB.session.csrfToken)
      .send({ name: `Extra venue ${i}` })
      .expect(201);
  await ownerB.agent
    .post("/api/venues")
    .set("Origin", config.PUBLIC_URL)
    .set("X-CSRF-Token", ownerB.session.csrfToken)
    .send({ name: "Fourth Free venue" })
    .expect(429);
});
test("a published venue can hide every item without exposing stale availability", async () => {
  const state = await read(ownerA, venueA);
  state.draft.items = state.draft.items.map((item) => ({
    ...item,
    available: false,
  }));
  const saved = await put(ownerA, venueA, state.draft, state.revision).expect(
    200,
  );
  await publish(ownerA, venueA, saved.body.revision as number).expect(200);
  const guest = await supertest(app).get(`/api/public/${venueA}`).expect(200);
  assert.equal(guest.body.menu.items.length, 0);
  assert.equal(guest.body.menu.id, venueA);
});
test("logout revokes the server session and returning Google users keep their venues", async () => {
  await ownerB.agent
    .post("/api/auth/logout")
    .set("Origin", config.PUBLIC_URL)
    .set("X-CSRF-Token", ownerB.session.csrfToken)
    .expect(204);
  await ownerB.agent.get("/api/auth/session").expect(401);
  const returning = await login("owner-b");
  assert.equal(returning.session.user.id, ownerB.session.user.id);
  assert.equal(returning.session.venues[0]?.id, venueB);
});
test("expired sessions are rejected", async () => {
  await db.pool.query(
    "UPDATE sessions SET expires_at=now()-interval '1 second' WHERE user_id=$1",
    [ownerA.session.user.id],
  );
  await ownerA.agent.get("/api/auth/session").expect(401);
});
test("vendor admin is isolated from owner auth and can safely manage accounts", async () => {
  await supertest(app).get("/api/vendor/overview").expect(401);
  await ownerA.agent.get("/api/vendor/overview").expect(401);

  const rejected = await supertest(app)
    .post("/api/vendor/auth/login")
    .set("Origin", config.PUBLIC_URL)
    .send({ username: "wrong", password: "wrong-password" })
    .expect(401);
  assert.equal(rejected.headers["set-cookie"], undefined);
  await supertest(app)
    .post("/api/vendor/auth/login")
    .set("Origin", "https://attacker.example")
    .send({
      username: config.VENDOR_USERNAME,
      password: config.VENDOR_PASSWORD,
    })
    .expect(403);

  const admin = await loginVendor();
  const adminSession = await admin.agent
    .get("/api/vendor/auth/session")
    .expect(200);
  assert.equal(adminSession.body.authenticated, true);
  assert.ok(adminSession.body.expiresAt);
  await admin.agent.get("/api/auth/session").expect(401);
  await admin.agent.get("/api/vendor/overview").expect(200);
  await admin.agent
    .post("/api/vendor/auth/logout")
    .set("Origin", config.PUBLIC_URL)
    .expect(403);

  const customer = await login("owner-vendor-test");
  const createdVenue = await customer.agent
    .post("/api/venues")
    .set("Origin", config.PUBLIC_URL)
    .set("X-CSRF-Token", customer.session.csrfToken)
    .send({ name: "Vendor Test Cafe", currency: "NPR" })
    .expect(201);
  const venueId = createdVenue.body.id as string;
  let state = await read(customer, venueId);
  const menu = draftFor(state);
  const saved = await put(customer, venueId, menu, state.revision).expect(200);
  await publish(customer, venueId, saved.body.revision as number).expect(200);

  const list = await admin.agent
    .get("/api/vendor/customers")
    .query({ q: "owner-vendor-test@example.com", status: "active" })
    .expect(200);
  assert.equal(list.body.total, 1);
  const customerId = list.body.customers[0].id as string;
  const detail = await admin.agent
    .get(`/api/vendor/customers/${customerId}`)
    .expect(200);
  assert.equal(detail.body.customer.email, "owner-vendor-test@example.com");
  assert.equal(detail.body.venues[0].name, "Vendor Test Cafe");
  assert.equal(JSON.stringify(detail.body).includes("wifiPassword"), false);

  const noCsrf = await admin.agent
    .patch(`/api/vendor/customers/${customerId}`)
    .set("Origin", config.PUBLIC_URL)
    .send({ displayName: "Updated Owner" })
    .expect(403);
  assert.equal(noCsrf.body.code, "CSRF_FAILED");
  await admin.agent
    .patch(`/api/vendor/customers/${customerId}`)
    .set("Origin", config.PUBLIC_URL)
    .set("X-CSRF-Token", admin.csrfToken)
    .send({ displayName: "Updated Owner" })
    .expect(204);
  const ownerSession = await customer.agent
    .get("/api/auth/session")
    .expect(200);
  assert.equal(ownerSession.body.user.name, "Updated Owner");

  const updatedProfile = {
    name: "Updated Test Cafe",
    tagline: "A vendor-edited tagline",
    description: "Profile updates preserve the QR and menu data.",
    address: "Buddhanagar, Kathmandu",
    hours: "Daily, 8 AM–8 PM",
    contactNumber: "+977 9800000000",
    website: "https://updated-cafe.example",
    currency: "USD",
  };
  const update = await admin.agent
    .put(`/api/vendor/venues/${venueId}/profile`)
    .set("Origin", config.PUBLIC_URL)
    .set("X-CSRF-Token", admin.csrfToken)
    .send(updatedProfile)
    .expect(200);
  assert.deepEqual(update.body.changedFields, [
    "name",
    "tagline",
    "description",
    "address",
    "hours",
    "contactNumber",
    "website",
    "currency",
  ]);
  state = await read(customer, venueId);
  assert.equal(state.draft.restaurant.name, "Updated Test Cafe");
  assert.equal(state.published?.restaurant.name, "Updated Test Cafe");
  assert.equal(state.draft.restaurant.contactNumber, "+977 9800000000");
  assert.equal(
    state.published?.restaurant.website,
    "https://updated-cafe.example",
  );
  assert.equal(state.draft.qr.baseUrl, config.PUBLIC_URL);
  assert.equal(
    (await supertest(app).get(`/api/public/${venueId}`).expect(200)).body.menu
      .restaurant.name,
    "Updated Test Cafe",
  );
  const updatedDetails = await admin.agent
    .get(`/api/vendor/customers/${customerId}`)
    .expect(200);
  assert.equal(updatedDetails.body.venues[0].contactNumber, "+977 9800000000");
  assert.equal(
    updatedDetails.body.venues[0].website,
    "https://updated-cafe.example",
  );

  await admin.agent
    .post(`/api/vendor/customers/${customerId}/ban`)
    .set("Origin", config.PUBLIC_URL)
    .set("X-CSRF-Token", admin.csrfToken)
    .send({ reason: "Test account suspension" })
    .expect(204);
  await customer.agent.get("/api/auth/session").expect(401);
  await customer.agent.get(`/api/venues/${venueId}/menu`).expect(401);
  await supertest(app).get(`/api/public/${venueId}`).expect(404);
  await supertest(app).post(`/api/public/${venueId}/view`).expect(404);
  const banned = await admin.agent
    .get(`/api/vendor/customers/${customerId}`)
    .expect(200);
  assert.ok(banned.body.customer.bannedAt);
  assert.equal(banned.body.customer.banReason, "Test account suspension");
  assert.equal(banned.body.venues[0].published, true);

  await admin.agent
    .post(`/api/vendor/customers/${customerId}/unban`)
    .set("Origin", config.PUBLIC_URL)
    .set("X-CSRF-Token", admin.csrfToken)
    .expect(204);
  await supertest(app).get(`/api/public/${venueId}`).expect(200);
  await customer.agent.get("/api/auth/session").expect(401);
  const audit = await admin.agent.get("/api/vendor/activity").expect(200);
  assert.ok(
    audit.body.events.some(
      (event: { action: string }) => event.action === "customer.banned",
    ),
  );
  assert.ok(
    audit.body.events.some(
      (event: { action: string }) => event.action === "venue.profile.updated",
    ),
  );
  await admin.agent
    .post("/api/vendor/auth/logout")
    .set("Origin", config.PUBLIC_URL)
    .set("X-CSRF-Token", admin.csrfToken)
    .expect(204);
  await admin.agent.get("/api/vendor/auth/session").expect(401);
  await supertest(app)
    .get("/api/vendor/auth/session")
    .set("Cookie", admin.cookie)
    .expect(401);
  await admin.agent.get("/api/vendor/overview").expect(401);
});

test("only a vendor can change plans and quotas follow the account through upgrade and downgrade", async () => {
  const owner = await login("owner-plan");
  const admin = await loginVendor();
  const path = `/api/vendor/customers/${owner.session.user.id}/plan`;
  const vendorHeaders = {
    Origin: config.PUBLIC_URL,
    "X-CSRF-Token": admin.csrfToken,
  };
  const ownerHeaders = {
    Origin: config.PUBLIC_URL,
    "X-CSRF-Token": owner.session.csrfToken,
  };
  const setPlan = (plan: string) =>
    admin.agent.put(path).set(vendorHeaders).send({ plan });
  const create = () =>
    owner.agent
      .post("/api/venues")
      .set(ownerHeaders)
      .send({ name: "Plan venue" });
  assert.equal(owner.session.user.plan, "free");
  await owner.agent
    .put(path)
    .set(ownerHeaders)
    .send({ plan: "pro" })
    .expect(401);
  await admin.agent
    .put(path)
    .set("Origin", config.PUBLIC_URL)
    .send({ plan: "pro" })
    .expect(403);
  await setPlan("invalid").expect(400);
  const first = (await create().expect(201)).body.id;
  await create().expect(201);
  await create().expect(201);
  await create().expect(429);
  const png = await sharp({
    create: { width: 2, height: 2, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  const upload = () =>
    owner.agent
      .post(`/api/venues/${first}/images`)
      .set(ownerHeaders)
      .set("Content-Type", "image/png")
      .send(png);
  const seedPhotos = (count: number) =>
    db.pool.query(
      "INSERT INTO uploads(id,venue_id,data,size) SELECT gen_random_uuid(),$1,$2::bytea,1 FROM generate_series(1,$3::int)",
      [first, Buffer.alloc(1), count],
    );
  await seedPhotos(50);
  await upload().expect(429);
  await setPlan("pro").expect(204);
  await setPlan("pro").expect(204);
  for (let i = 3; i < 10; i++) await create().expect(201);
  await create().expect(429);
  await seedPhotos(949);
  const last = await upload().expect(201);
  assert.equal(last.body.imagesLimit, 1_000);
  assert.equal(last.body.limitReached, true);
  await upload().expect(429);
  assert.equal(
    (await owner.agent.get("/api/auth/session").expect(200)).body.user.plan,
    "pro",
  );
  await setPlan("free").expect(204);
  assert.deepEqual(
    (await owner.agent.get("/api/account/plan").expect(200)).body,
    {
      plan: "free",
      venuesUsed: 10,
      venuesLimit: 3,
      imagesUsed: 1_000,
      imagesLimit: 50,
    },
  );
  await create().expect(429);
  await upload().expect(429);
  const detail = (
    await admin.agent
      .get(`/api/vendor/customers/${owner.session.user.id}`)
      .expect(200)
  ).body;
  assert.equal(detail.customer.plan, "free");
  assert.equal(
    detail.activity.filter(
      (event: { action: string }) => event.action === "customer.plan.changed",
    ).length,
    2,
  );
});

test("menu item videos require Pro and follow publication, availability and plan changes", async () => {
  const owner = await login("owner-video");
  const { id } = (
    await owner.agent
      .post("/api/venues")
      .set("Origin", config.PUBLIC_URL)
      .set("X-CSRF-Token", owner.session.csrfToken)
      .send({ name: "Video venue" })
      .expect(201)
  ).body;
  const initial = await read(owner, id);
  const menu = draftFor(initial);
  const item = menu.items[0]!;
  const guests = async () =>
    (await supertest(app).get(`/api/public/${id}`).expect(200)).body.menu
      .items as Menu["items"];
  item.youtubeVideoId = "M7lc1UVf-VE";
  await put(owner, id, menu, initial.revision).expect(403);
  await db.vendorSetPlan(owner.session.user.id, "pro");
  const saved = await put(owner, id, menu, initial.revision).expect(200);
  await supertest(app).get(`/api/public/${id}`).expect(404);
  const published = await publish(owner, id, saved.body.revision).expect(200);
  assert.equal((await guests())[0]?.youtubeVideoId, item.youtubeVideoId);
  await db.vendorSetPlan(owner.session.user.id, "free");
  assert.equal((await guests())[0]?.youtubeVideoId, undefined);
  item.name = "Updated dish";
  const updated = await put(owner, id, menu, published.body.revision).expect(
    200,
  );
  item.youtubeVideoId = "aqz-KE-bpKQ";
  await put(owner, id, menu, updated.body.revision).expect(403);
  await db.vendorSetPlan(owner.session.user.id, "pro");
  assert.equal((await guests())[0]?.youtubeVideoId, "M7lc1UVf-VE");
  item.available = false;
  const hidden = await put(owner, id, menu, updated.body.revision).expect(200);
  await publish(owner, id, hidden.body.revision).expect(200);
  assert.equal(
    (await guests()).find((entry) => entry.id === item.id),
    undefined,
  );
});

test("one published Pro ad per venue, including its banner image, follows publication and plan changes", async () => {
  const owner = await login("owner-advertising");
  const headers = {
    Origin: config.PUBLIC_URL,
    "X-CSRF-Token": owner.session.csrfToken,
  };
  const { id } = (
    await owner.agent
      .post("/api/venues")
      .set(headers)
      .send({ name: "Ad Venue" })
      .expect(201)
  ).body;
  const state = await read(owner, id);
  const menu = draftFor(state);
  const initial = await put(owner, id, menu, state.revision).expect(200);
  const live = await publish(owner, id, initial.body.revision).expect(200);
  const ad = {
    enabled: true,
    headline: "Lunch Special",
    message: "Weekdays until 2 pm",
    link: "https://example.org/lunch",
    image: "",
  };
  menu.advertisement = ad;
  const publicAd = async () =>
    (await supertest(app).get(`/api/public/${id}`).expect(200)).body.menu
      .advertisement;
  await put(owner, id, menu, live.body.revision).expect(403);
  await db.vendorSetPlan(owner.session.user.id, "pro");
  await put(
    owner,
    id,
    { ...menu, advertisement: { ...ad, link: "http://example.org" } },
    live.body.revision,
  ).expect(400);
  await put(
    owner,
    id,
    { ...menu, advertisement: { ...ad, image: imageUrl } },
    live.body.revision,
  ).expect(400);
  const png = await sharp({
    create: { width: 3, height: 2, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  ad.image = (
    await owner.agent
      .post(`/api/venues/${id}/images`)
      .set(headers)
      .set("Content-Type", "image/png")
      .send(png)
      .expect(201)
  ).body.url;
  const saved = await put(owner, id, menu, live.body.revision).expect(200);
  assert.equal(await publicAd(), undefined);
  await supertest(app).get(ad.image).expect(404);
  const published = await publish(owner, id, saved.body.revision).expect(200);
  assert.deepEqual(await publicAd(), ad);
  await supertest(app).get(ad.image).expect(200);
  await db.vendorSetPlan(owner.session.user.id, "free");
  assert.equal(await publicAd(), undefined);
  await supertest(app).get(ad.image).expect(404);
  const { advertisement: _ad, ...legacyMenu } = menu;
  const legacy = await put(
    owner,
    id,
    legacyMenu,
    published.body.revision,
  ).expect(200);
  assert.deepEqual(legacy.body.draft.advertisement, ad);
  await db.vendorSetPlan(owner.session.user.id, "pro");
  ad.headline = "Weekend Special";
  const replaced = await put(owner, id, menu, legacy.body.revision).expect(200);
  assert.equal((await publicAd()).headline, "Lunch Special");
  const replacement = await publish(owner, id, replaced.body.revision).expect(
    200,
  );
  assert.deepEqual(await publicAd(), ad);
  ad.enabled = false;
  const hidden = await put(owner, id, menu, replacement.body.revision).expect(
    200,
  );
  await publish(owner, id, hidden.body.revision).expect(200);
  assert.equal(await publicAd(), undefined);
  await supertest(app).get(ad.image).expect(404);
});

test("table orders use published offer prices, enter one venue queue once, and remain resolvable when paused", async () => {
  const owner = await login("owner-ordering");
  const other = await login("owner-order-visibility");
  const headers = {
    Origin: config.PUBLIC_URL,
    "X-CSRF-Token": owner.session.csrfToken,
  };
  const otherHeaders = {
    Origin: config.PUBLIC_URL,
    "X-CSRF-Token": other.session.csrfToken,
  };
  const { id } = (
    await owner.agent
      .post("/api/venues")
      .set(headers)
      .send({ name: "Order Venue" })
      .expect(201)
  ).body;
  const state = await read(owner, id);
  const menu = draftFor(state);
  const item = {
    ...menu.items[0]!,
    price: 4.5,
    available: true,
    offer: true,
    offerPrice: 3.25,
  };
  menu.items = [item];
  const saved = await put(owner, id, menu, state.revision).expect(200);
  await publish(owner, id, saved.body.revision).expect(200);
  const staff = `/api/venues/${id}/orders`,
    guest = `/api/public/${id}/orders`;
  const input = {
    table: "8",
    currency: menu.restaurant.currency,
    requestId: randomUUID(),
    lines: [{ itemId: item.id, quantity: 3, unitMinor: 325 }],
  };
  const post = (body: unknown) =>
    supertest(app)
      .post(guest)
      .send(body as object);
  const toggle = (enabled: boolean) =>
    owner.agent
      .put(staff + "/enabled")
      .set(headers)
      .send({ enabled });
  await toggle(true).expect(403);
  await post(input).expect(409);
  await db.vendorSetPlan(owner.session.user.id, "pro");
  await toggle(true).expect(200);
  await post({ ...input, lines: [{ ...input.lines[0], quantity: 0 }] }).expect(
    400,
  );
  await post({ ...input, lines: [{ ...input.lines[0], unitMinor: 1 }] }).expect(
    409,
  );
  await post({
    ...input,
    lines: [{ ...input.lines[0], itemId: "unpublished" }],
  }).expect(409);
  const [one, two] = await Promise.all([
    post(input).expect(201),
    post(input).expect(201),
  ]);
  assert.deepEqual(one.body, two.body);
  assert.equal(one.body.totalMinor, 975);
  assert.equal(one.body.lines[0].name, item.name);
  await post({ ...input, table: "9" }).expect(409);
  await supertest(app).get(staff).expect(401);
  await other.agent.get(staff).expect(404);
  const inbox = await owner.agent.get(staff).expect(200);
  assert.equal(inbox.body.arrivals, "1");
  assert.equal(inbox.body.pendingCount, 1);
  assert.ok(Number.isFinite(Date.parse(inbox.body.serverTime)));
  assert.equal(inbox.body.orders.length, 1);
  assert.equal(inbox.body.orders[0].table, "8");
  assert.equal(inbox.body.orders[0].requestId, undefined);
  const statusPath = staff + "/" + one.body.id + "/status";
  await other.agent
    .put(statusPath)
    .set(otherHeaders)
    .send({ status: "accepted" })
    .expect(409);
  await owner.agent
    .put(statusPath)
    .set(headers)
    .send({ status: "completed" })
    .expect(409);
  const second = { ...input, requestId: randomUUID() };
  const extra = await post(second).expect(201);
  const cancel = (key: string) =>
    supertest(app)
      .post(guest + "/cancel")
      .send({ requestId: key });
  await cancel(extra.body.id).expect(404);
  await supertest(app)
    .post(`/api/public/${venueB}/orders/cancel`)
    .send({ requestId: second.requestId })
    .expect(404);
  await owner.agent
    .put(statusPath)
    .set(headers)
    .send({ status: "cancelled" })
    .expect(400);
  for (let attempt = 0; attempt < 2; attempt++)
    assert.equal(
      (await cancel(second.requestId).expect(200)).body.status,
      "cancelled",
    );
  await owner.agent
    .put(staff + "/" + extra.body.id + "/status")
    .set(headers)
    .send({ status: "accepted" })
    .expect(409);
  assert.equal(
    (await owner.agent.get(staff + "?view=history")).body.orders[0].status,
    "cancelled",
  );
  const historyCounts = (await owner.agent.get(staff + "?view=history")).body;
  assert.equal(historyCounts.arrivals, "2");
  assert.equal(historyCounts.pendingCount, 1);
  assert.equal((await owner.agent.get(staff)).body.orders[0].id, one.body.id);
  await toggle(false).expect(200);
  await db.vendorSetPlan(owner.session.user.id, "free");
  await post({ ...input, requestId: randomUUID() }).expect(409);
  await post(input).expect(201);
  const revenue = async () =>
    (
      await owner.agent
        .get(`/api/venues/${id}/analytics`)
        .query({ days: "7" })
        .expect(200)
    ).body;
  // Pending and cancelled orders are not revenue.
  assert.equal((await revenue()).totalRevenueMinor, 0);
  for (const status of ["accepted", "completed"]) {
    await owner.agent.put(statusPath).set(headers).send({ status }).expect(204);
    await cancel(input.requestId).expect(409);
    const receipt = await supertest(app)
      .post(guest + "/receipt")
      .send({ requestId: input.requestId })
      .expect(200);
    assert.equal(receipt.body.status, status);
    assert.equal(
      (await revenue()).totalRevenueMinor,
      status === "completed" ? 975 : 0,
    );
  }
  // Another currency, and orders outside the period, stay out of the total.
  await db.pool.query(
    `INSERT INTO venue_orders (id,venue_id,request_id,request_hash,table_label,currency,lines,total_minor,status,created_at)
     SELECT gen_random_uuid(),$1,gen_random_uuid(),'qa','8',c.currency,'[]'::jsonb,c.total,'completed',
       ((now() AT TIME ZONE 'UTC')::date - c.age)::timestamp AT TIME ZONE 'UTC'
     FROM (VALUES ($2,500,6),($2,9000,7),($3,7000,1)) AS c(currency,total,age)`,
    [id, input.currency, input.currency === "USD" ? "EUR" : "USD"],
  );
  const earned = await revenue();
  assert.equal(earned.currency, input.currency);
  assert.equal(earned.totalRevenueMinor, 1475);
  assert.equal(earned.todayRevenueMinor, 975);
  assert.equal(earned.dailyRevenue.length, 7);
  assert.equal(earned.dailyRevenue[0].revenueMinor, 500);
  assert.equal(earned.dailyRevenue.at(-1).revenueMinor, 975);
  await db.pool.query(
    "DELETE FROM venue_orders WHERE venue_id=$1 AND request_hash='qa'",
    [id],
  );
  await supertest(app)
    .post(guest + "/receipt")
    .send({ requestId: one.body.id })
    .expect(404);
  assert.equal((await owner.agent.get(staff)).body.orders.length, 0);
  assert.equal(
    (await owner.agent.get(staff + "?view=history")).body.orders.length,
    2,
  );
  await db.vendorSetPlan(owner.session.user.id, "pro");
  await toggle(true).expect(200);
  const competing = { ...input, requestId: randomUUID() };
  const ticket = (await post(competing).expect(201)).body;
  const [guestResult, staffResult] = await Promise.all([
    cancel(competing.requestId),
    owner.agent
      .put(staff + "/" + ticket.id + "/status")
      .set(headers)
      .send({ status: "accepted" }),
  ]);
  assert.deepEqual(
    [guestResult.status, staffResult.status],
    guestResult.status === 200 ? [200, 409] : [409, 204],
  );
  const winner = await supertest(app)
    .post(guest + "/receipt")
    .send({ requestId: competing.requestId })
    .expect(200);
  assert.equal(
    winner.body.status,
    guestResult.status === 200 ? "cancelled" : "accepted",
  );
});
test("staff place accepted orders for a table with the same checks as guests", async () => {
  const owner = await login("owner-staff-order");
  const other = await login("owner-staff-order-other");
  const headers = {
    Origin: config.PUBLIC_URL,
    "X-CSRF-Token": owner.session.csrfToken,
  };
  const { id } = (
    await owner.agent
      .post("/api/venues")
      .set(headers)
      .send({ name: "Staff Orders" })
      .expect(201)
  ).body;
  const path = `/api/venues/${id}/orders`;
  const state = await read(owner, id);
  const menu = draftFor(state);
  const item = { ...menu.items[0]!, price: 4.5, available: true, offer: false };
  menu.items = [item];
  const input = {
    table: "Table 4",
    currency: menu.restaurant.currency,
    requestId: randomUUID(),
    lines: [{ itemId: item.id, quantity: 2, unitMinor: 450 }],
  };
  const post = (body: object) => owner.agent.post(path).set(headers).send(body);

  await db.vendorSetPlan(owner.session.user.id, "pro");
  await post(input).expect(409); // Nothing is published yet.
  const saved = await put(owner, id, menu, state.revision).expect(200);
  await publish(owner, id, saved.body.revision).expect(200);
  await db.vendorSetPlan(owner.session.user.id, "free");
  await post(input).expect(409);
  await db.vendorSetPlan(owner.session.user.id, "pro");

  await supertest(app).post(path).send(input).expect(401);
  await owner.agent.post(path).send(input).expect(403);
  await other.agent
    .post(path)
    .set({ ...headers, "X-CSRF-Token": other.session.csrfToken })
    .send(input)
    .expect(404);
  const stale = await post({
    ...input,
    lines: [{ ...input.lines[0]!, unitMinor: 1 }],
  }).expect(409);
  assert.equal(stale.body.code, "MENU_CHANGED");
  await post({ ...input, locationId: randomUUID() }).expect(409);

  // Guest ordering is off for this venue: guests are refused, staff are not.
  await supertest(app)
    .post(`/api/public/${id}/orders`)
    .send({ ...input, requestId: randomUUID() })
    .expect(409);
  const [first, retry] = await Promise.all([
    post(input).expect(201),
    post(input).expect(201),
  ]);
  assert.deepEqual(first.body, retry.body);
  assert.equal(first.body.status, "accepted");
  assert.equal(first.body.totalMinor, 900);
  const inbox = (await owner.agent.get(path).expect(200)).body;
  assert.equal(inbox.activeCount, 1);
  assert.equal(inbox.pendingCount, 0);
  assert.equal(inbox.arrivals, "1");
  assert.equal(inbox.orders[0].table, "Table 4");
  await owner.agent
    .put(`${path}/${first.body.id}/status`)
    .set(headers)
    .send({ status: "completed" })
    .expect(204);
});
test("location cards are venue-scoped, keep their URL across renames and preserve receipts after retirement", async (t) => {
  const owner = await login("owner-locations");
  const other = await login("owner-other-locations");
  const headers = {
    Origin: config.PUBLIC_URL,
    "X-CSRF-Token": owner.session.csrfToken,
  };
  const { id } = (
    await owner.agent
      .post("/api/venues")
      .set(headers)
      .send({ name: "Location QA" })
      .expect(201)
  ).body;
  const path = "/api/venues/" + id + "/order-locations",
    guest = "/api/public/" + id;
  await owner.agent
    .post(path)
    .set(headers)
    .send({ name: "Cabin 2" })
    .expect(404);
  await db.vendorSetPlan(owner.session.user.id, "pro");
  await db.vendorSetPlan(other.session.user.id, "pro");
  await other.agent.get(path).expect(404);
  await supertest(app).get(path).expect(401);
  await owner.agent.post(path).send({ name: "Cabin 2" }).expect(403);
  const location = (
    await owner.agent
      .post(path)
      .set(headers)
      .send({ name: " Cabin 2 " })
      .expect(201)
  ).body;
  await owner.agent
    .post(path)
    .set(headers)
    .send({ name: "cabin 2" })
    .expect(409);
  assert.deepEqual((await owner.agent.get(path)).body, [location]);
  const state = await read(owner, id),
    menu = draftFor(state),
    item = menu.items[0]!;
  item.available = true;
  item.offer = false;
  const saved = await put(owner, id, menu, state.revision).expect(200);
  await publish(owner, id, saved.body.revision).expect(200);
  const link = guest + "?location=" + location.id;
  assert.deepEqual(
    (await supertest(app).get(link)).body.orderLocation,
    location,
  );
  assert.equal((await supertest(app).get(guest)).body.orderLocation, undefined);
  assert.equal(
    (await supertest(app).get(guest + "?location=invalid")).body.orderLocation,
    null,
  );
  assert.equal(
    (
      await supertest(app).get(
        "/api/public/" + venueA + "?location=" + location.id,
      )
    ).body.orderLocation,
    null,
  );
  await owner.agent
    .put("/api/venues/" + id + "/orders/enabled")
    .set(headers)
    .send({ enabled: true })
    .expect(200);
  const order = {
    table: location.name,
    locationId: location.id,
    requestId: randomUUID(),
    currency: menu.restaurant.currency,
    lines: [
      { itemId: item.id, quantity: 1, unitMinor: Math.round(item.price * 100) },
    ],
  };
  const send = (body: typeof order) =>
    supertest(app)
      .post(guest + "/orders")
      .send(body);
  await send({ ...order, locationId: randomUUID() }).expect(409);
  const first = (await send(order).expect(201)).body;
  const renamed = (
    await owner.agent
      .put(path + "/" + location.id)
      .set(headers)
      .send({ name: "Garden Cabin" })
      .expect(200)
  ).body;
  assert.equal(renamed.id, location.id);
  assert.deepEqual(
    (await supertest(app).get(link)).body.orderLocation,
    renamed,
  );
  assert.equal(
    (await send({ ...order, requestId: randomUUID() }).expect(409)).body.code,
    "LOCATION_CHANGED",
  );
  await owner.agent
    .delete(path + "/" + location.id)
    .set(headers)
    .expect(204);
  assert.deepEqual((await owner.agent.get(path)).body, []);
  assert.equal((await supertest(app).get(link)).body.orderLocation, null);
  assert.deepEqual((await send(order).expect(201)).body, first);
  assert.equal(
    (
      await send({
        ...order,
        requestId: randomUUID(),
        table: renamed.name,
      }).expect(409)
    ).body.code,
    "LOCATION_CHANGED",
  );
  await t.test(
    "location manager saves a whole list atomically and detects stale edits",
    async () => {
      const patio = { id: randomUUID(), name: "Patio" },
        cabin = { id: randomUUID(), name: "Cabin" };
      const write = (previous: (typeof patio)[], locations: (typeof patio)[]) =>
        owner.agent.put(path).set(headers).send({ previous, locations });
      await other.agent
        .put(path)
        .set({
          Origin: config.PUBLIC_URL,
          "X-CSRF-Token": other.session.csrfToken,
        })
        .send({ previous: [], locations: [patio] })
        .expect(404);
      const original = [cabin, patio];
      assert.deepEqual((await write([], original).expect(200)).body, original);
      await write([], original).expect(200);
      const swapped = [
        { ...patio, name: "Cabin" },
        { ...cabin, name: "Patio" },
      ];
      assert.deepEqual(
        (await write(original, swapped).expect(200)).body,
        swapped,
      );
      assert.equal(
        (await write(original, []).expect(409)).body.code,
        "LOCATIONS_CHANGED",
      );
      await write(swapped, [
        { ...cabin, name: "Cabin" },
        { id: randomUUID(), name: "CABIN" },
      ]).expect(409);
      assert.deepEqual((await owner.agent.get(path)).body, swapped);
      await write(swapped, [swapped[1]!]).expect(200);
      assert.equal(
        (await supertest(app).get(guest + "?location=" + patio.id)).body
          .orderLocation,
        null,
      );
      assert.deepEqual(
        (await supertest(app).get(guest + "?location=" + cabin.id)).body
          .orderLocation,
        swapped[1],
      );
      await db.vendorSetPlan(owner.session.user.id, "free");
      await write([swapped[1]!], []).expect(404);
    },
  );
});

test("OAuth requests are throttled across requests", async () => {
  let status = 0;
  for (let i = 0; i < 22; i++) {
    const result = await supertest(app).get("/api/auth/google");
    status = result.status;
    if (status === 429) {
      assert.ok(Number(result.headers["retry-after"]) > 0);
      break;
    }
  }
  assert.equal(status, 429);
});

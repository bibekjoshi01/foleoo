import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { OAuth2Client } from "google-auth-library";
import { googleProvider, verifyIdentity } from "./google.js";
import { loadConfig } from "./config.js";
const config = loadConfig({
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://local/test",
  GOOGLE_CLIENT_ID: "test-client",
  GOOGLE_CLIENT_SECRET: "test-secret",
  LOG_LEVEL: "silent",
});
const identity = {
  sub: "stable-google-id",
  email: "Owner@Example.com",
  email_verified: true,
  nonce: "expected-nonce",
  iss: "https://accounts.google.com",
  name: "Café Owner",
};

test("Google authorization requests use PKCE, nonce, fixed redirect, and minimal scopes", async () => {
  const result = await googleProvider(config).begin(
    "state-token",
    "login-nonce",
  );
  const url = new URL(result.url);
  assert.equal(url.origin, "https://accounts.google.com");
  assert.equal(url.searchParams.get("state"), "state-token");
  assert.equal(url.searchParams.get("nonce"), "login-nonce");
  assert.equal(
    url.searchParams.get("redirect_uri"),
    "http://localhost:3000/api/auth/google/callback",
  );
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(
    url.searchParams.get("code_challenge"),
    createHash("sha256").update(result.verifier).digest("base64url"),
  );
  assert.deepEqual(url.searchParams.get("scope")?.split(" ").sort(), [
    "email",
    "openid",
    "profile",
  ]);
  assert.equal(url.searchParams.get("access_type"), null);
});
test("identity checks require a verified email, expected issuer, stable subject, and matching nonce", () => {
  assert.deepEqual(verifyIdentity(identity, "expected-nonce"), {
    sub: "stable-google-id",
    email: "owner@example.com",
    name: "Café Owner",
  });
  for (const invalid of [
    { ...identity, nonce: "wrong" },
    { ...identity, email_verified: false },
    { ...identity, iss: "https://evil.example" },
    { ...identity, sub: "" },
    { ...identity, email: "invalid" },
  ])
    assert.throws(() => verifyIdentity(invalid, "expected-nonce"));
});
test("the Google SDK verifier rejects forged, expired, and wrong-audience tokens", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const certs = {
    test: publicKey.export({ type: "spki", format: "pem" }).toString(),
  };
  const client = new OAuth2Client();
  const now = Math.floor(Date.now() / 1000);
  const jwt = (claims: Record<string, unknown>) => {
    const body = `${Buffer.from(JSON.stringify({ alg: "RS256", kid: "test" })).toString("base64url")}.${Buffer.from(JSON.stringify(claims)).toString("base64url")}`;
    return `${body}.${sign("RSA-SHA256", Buffer.from(body), privateKey).toString("base64url")}`;
  };
  const claims = { ...identity, aud: "test-client", iat: now, exp: now + 3600 };
  const verified = await client.verifySignedJwtWithCertsAsync(
    jwt(claims),
    certs,
    "test-client",
    ["https://accounts.google.com"],
  );
  assert.equal(verified.getPayload()?.sub, identity.sub);
  await assert.rejects(
    client.verifySignedJwtWithCertsAsync(
      jwt({ ...claims, aud: "another-client" }),
      certs,
      "test-client",
      ["https://accounts.google.com"],
    ),
  );
  await assert.rejects(
    client.verifySignedJwtWithCertsAsync(
      jwt({ ...claims, iat: now - 7200, exp: now - 3600 }),
      certs,
      "test-client",
      ["https://accounts.google.com"],
    ),
  );
  const token = jwt(claims);
  const [header, body, signature] = token.split(".");
  const forgedBody = Buffer.from(
    JSON.stringify({ ...claims, sub: "attacker" }),
  ).toString("base64url");
  await assert.rejects(
    client.verifySignedJwtWithCertsAsync(
      `${header}.${forgedBody}.${signature}`,
      certs,
      "test-client",
      ["https://accounts.google.com"],
    ),
  );
  assert.ok(body);
});
test("production configuration requires HTTPS, a trusted reverse proxy, and explicit database TLS options", () => {
  const base = {
    DATABASE_URL: "postgresql://local/test",
    GOOGLE_CLIENT_ID: "client",
    GOOGLE_CLIENT_SECRET: "secret",
    NODE_ENV: "production",
  };
  assert.throws(() => loadConfig(base));
  assert.throws(() =>
    loadConfig({ ...base, PUBLIC_URL: "https://folio.example" }),
  );
  assert.throws(() =>
    loadConfig({
      ...base,
      PUBLIC_URL: "https://folio.example",
      TRUST_PROXY: "1",
      DATABASE_URL: "postgresql://local/test?sslmode=no-verify",
    }),
  );
  assert.equal(
    loadConfig({
      ...base,
      PUBLIC_URL: "https://folio.example",
      TRUST_PROXY: "1",
    }).production,
    true,
  );
});

import { loadConfig } from "./config.js";

export function loadVercelConfig(env: NodeJS.ProcessEnv = process.env) {
  const value = { ...env };
  // This adapter only runs inside Vercel Functions. Do not depend on NODE_ENV
  // being populated at function runtime for cookies, HTTPS checks, and HSTS.
  value.NODE_ENV = "production";
  // Keep owner login, OAuth callbacks, and new QR codes on the permanent domain
  // even if the Vercel dashboard still has an older PUBLIC_URL value.
  if (value.VERCEL_ENV === "production")
    value.PUBLIC_URL = "https://foleoo.cloud";
  if (value.DATABASE_SSL !== "verify-full")
    throw new Error("Vercel deployments require DATABASE_SSL=verify-full.");
  // Marketplace URLs include driver TLS options. Keep certificate verification
  // controlled by our explicit TLS configuration rather than pg URL overrides.
  if (value.DATABASE_URL) {
    const url = new URL(value.DATABASE_URL);
    for (const key of [...url.searchParams.keys()])
      if (key.startsWith("ssl")) url.searchParams.delete(key);
    value.DATABASE_URL = url.toString();
  }
  return loadConfig(value);
}

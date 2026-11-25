import path from "node:path";
import { z } from "zod";
const schema = z
  .object({
    NODE_ENV: z
      .enum(["development", "production", "test"])
      .default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    HOST: z.string().default("127.0.0.1"),
    PUBLIC_URL: z.url().default("http://localhost:3000"),
    DATABASE_URL: z.string().min(1),
    DATABASE_SSL: z.enum(["disable", "verify-full"]).default("disable"),
    DATABASE_CA: z.string().optional(),
    GOOGLE_CLIENT_ID: z.string().min(1),
    GOOGLE_CLIENT_SECRET: z.string().min(1),
    TRUST_PROXY: z.coerce.number().int().min(0).max(3).default(0),
    LOG_LEVEL: z
      .enum(["silent", "debug", "info", "warn", "error"])
      .default("info"),
    DB_POOL_SIZE: z.coerce.number().int().min(1).max(50).default(10),
    CRON_SECRET: z.string().min(32).optional(),
    VENDOR_USERNAME: z.string().min(1).max(128).optional(),
    VENDOR_PASSWORD: z.string().min(16).max(256).optional(),
  })
  .superRefine((value, context) => {
    if (Boolean(value.VENDOR_USERNAME) !== Boolean(value.VENDOR_PASSWORD))
      context.addIssue({
        code: "custom",
        path: [value.VENDOR_USERNAME ? "VENDOR_PASSWORD" : "VENDOR_USERNAME"],
        message: "Set both vendor login credentials or leave both unset.",
      });
  });
export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const parsed = schema.safeParse(env);
  if (!parsed.success)
    throw new Error(
      `Invalid configuration: ${parsed.error.issues.map((issue) => issue.path.join(".")).join(", ")}. See .env.example.`,
    );
  const value = parsed.data;
  const url = new URL(value.PUBLIC_URL);
  const db = new URL(value.DATABASE_URL);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    url.username ||
    url.password
  )
    throw new Error("PUBLIC_URL must be a base HTTP(S) origin.");
  if (!["postgres:", "postgresql:"].includes(db.protocol))
    throw new Error("DATABASE_URL must point to PostgreSQL.");
  if ([...db.searchParams.keys()].some((key) => key.startsWith("ssl")))
    throw new Error(
      "Set TLS through DATABASE_SSL and DATABASE_CA, not DATABASE_URL parameters.",
    );
  if (
    value.NODE_ENV === "production" &&
    (url.protocol !== "https:" || value.TRUST_PROXY < 1)
  )
    throw new Error(
      "Production requires an HTTPS PUBLIC_URL and a trusted TLS reverse proxy (TRUST_PROXY).",
    );
  return {
    ...value,
    PUBLIC_URL: url.origin,
    root: path.resolve(
      import.meta.dirname,
      "..",
      ...(import.meta.dirname.includes("dist-server") ? [".."] : []),
    ),
    production: value.NODE_ENV === "production",
  };
}
export type Config = ReturnType<typeof loadConfig>;

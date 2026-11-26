import {
  createHmac,
  hkdfSync,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import { parseCookie, stringifySetCookie } from "cookie";
import type { Request, Response, NextFunction } from "express";
import type { Config } from "./config.js";
import type { Database } from "./database.js";
import { AppError } from "./errors.js";

const TOKEN_LIFETIME_SECONDS = 60 * 60 * 2;
const TOKEN_ISSUER_PATH = "foleoo:vendor-session:v1";
const cookie = (
  name: string,
  value: string,
  options: Omit<Parameters<typeof stringifySetCookie>[0], "name" | "value">,
) => stringifySetCookie({ name, value, ...options });

interface VendorClaims {
  iss: string;
  aud: string;
  sub: "vendor-admin";
  iat: number;
  exp: number;
  jti: string;
  csrf: string;
  ver: string;
}

declare global {
  namespace Express {
    interface Locals {
      vendorSession?: VendorClaims;
    }
  }
}

const base64UrlJson = (value: object) =>
  Buffer.from(JSON.stringify(value), "utf8").toString("base64url");

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function equalSecret(expected: string, actual: unknown, key: Buffer) {
  if (typeof actual !== "string") return false;
  const expectedHash = createHmac("sha256", key)
    .update("credential-check\0")
    .update(expected)
    .digest();
  const actualHash = createHmac("sha256", key)
    .update("credential-check\0")
    .update(actual)
    .digest();
  return timingSafeEqual(expectedHash, actualHash);
}

export function vendorAuthService(config: Config, db: Database) {
  const key = Buffer.from(
    hkdfSync(
      "sha256",
      Buffer.from(config.DATABASE_URL, "utf8"),
      Buffer.from(config.PUBLIC_URL, "utf8"),
      Buffer.from(TOKEN_ISSUER_PATH, "utf8"),
      32,
    ),
  );
  const cookieName = config.production
    ? "__Secure-foleoo_vendor"
    : "foleoo_vendor";
  const cookieOptions = {
    httpOnly: true,
    secure: config.production,
    sameSite: "strict" as const,
    path: "/api/vendor",
  };
  function credentialVersion() {
    return createHmac("sha256", key)
      .update("credential-version\0")
      .update(config.VENDOR_USERNAME ?? "")
      .update("\0")
      .update(config.VENDOR_PASSWORD ?? "")
      .digest("base64url");
  }

  function configuredCredentials() {
    const username = config.VENDOR_USERNAME;
    const password = config.VENDOR_PASSWORD;
    if (
      !username ||
      username.trim().length === 0 ||
      username.length > 128 ||
      !password ||
      password.length < 16 ||
      password.length > 256
    )
      return;
    return { username, password };
  }

  function issue(csrf: string, now = Math.floor(Date.now() / 1000)) {
    const claims: VendorClaims = {
      iss: config.PUBLIC_URL,
      aud: "foleoo-vendor-admin",
      sub: "vendor-admin",
      iat: now,
      exp: now + TOKEN_LIFETIME_SECONDS,
      jti: randomUUID(),
      csrf,
      ver: credentialVersion(),
    };
    const input = `${base64UrlJson({ alg: "HS256", typ: "JWT", kid: "vendor-v1" })}.${base64UrlJson(claims)}`;
    const signature = createHmac("sha256", key)
      .update(input)
      .digest("base64url");
    return { token: `${input}.${signature}`, claims };
  }

  function verify(raw: string | undefined): VendorClaims | undefined {
    if (!raw || raw.length > 4096) return;
    const parts = raw.split(".");
    if (
      parts.length !== 3 ||
      parts.some((part) => !/^[A-Za-z0-9_-]+$/.test(part))
    )
      return;
    const input = `${parts[0]}.${parts[1]}`;
    const expectedSignature = createHmac("sha256", key).update(input).digest();
    let providedSignature: Buffer;
    let header: unknown;
    let payload: unknown;
    try {
      providedSignature = Buffer.from(parts[2]!, "base64url");
      header = JSON.parse(Buffer.from(parts[0]!, "base64url").toString("utf8"));
      payload = JSON.parse(
        Buffer.from(parts[1]!, "base64url").toString("utf8"),
      );
    } catch {
      return;
    }
    if (
      providedSignature.length !== expectedSignature.length ||
      !timingSafeEqual(expectedSignature, providedSignature) ||
      !isRecord(header) ||
      Object.keys(header).length !== 3 ||
      header.alg !== "HS256" ||
      header.typ !== "JWT" ||
      header.kid !== "vendor-v1" ||
      !isRecord(payload) ||
      Object.keys(payload).length !== 8
    )
      return;
    const now = Math.floor(Date.now() / 1000);
    if (
      payload.iss !== config.PUBLIC_URL ||
      payload.aud !== "foleoo-vendor-admin" ||
      payload.sub !== "vendor-admin" ||
      !Number.isSafeInteger(payload.iat) ||
      !Number.isSafeInteger(payload.exp) ||
      (payload.iat as number) > now + 30 ||
      (payload.exp as number) <= now ||
      (payload.exp as number) - (payload.iat as number) !==
        TOKEN_LIFETIME_SECONDS ||
      typeof payload.jti !== "string" ||
      !/^[0-9a-f-]{36}$/.test(payload.jti) ||
      typeof payload.csrf !== "string" ||
      !/^[A-Za-z0-9_-]{43}$/.test(payload.csrf) ||
      typeof payload.ver !== "string" ||
      !configuredCredentials() ||
      payload.ver !== credentialVersion()
    )
      return;
    return payload as unknown as VendorClaims;
  }

  function requireOrigin(req: Request, _res: Response, next: NextFunction) {
    if (req.get("origin") !== config.PUBLIC_URL)
      throw new AppError(403, "Request origin is not allowed.", "CSRF_FAILED");
    next();
  }

  async function requireSession(
    req: Request,
    res: Response,
    next: NextFunction,
  ) {
    const raw = parseCookie(req.headers.cookie || "")[cookieName];
    const claims = verify(raw);
    if (!claims || (await db.vendorSessionRevoked(claims.jti)))
      throw new AppError(
        401,
        "Please sign in to the admin panel.",
        "VENDOR_UNAUTHENTICATED",
      );
    res.locals.vendorSession = claims;
    next();
  }

  function csrf(req: Request, res: Response, next: NextFunction) {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    requireOrigin(req, res, () => {
      const expected = res.locals.vendorSession?.csrf;
      const provided = req.get("x-csrf-token");
      if (
        !expected ||
        !provided ||
        !/^[A-Za-z0-9_-]{43}$/.test(provided) ||
        !timingSafeEqual(Buffer.from(expected), Buffer.from(provided))
      )
        throw new AppError(
          403,
          "Please refresh the admin panel and try again.",
          "CSRF_FAILED",
        );
      next();
    });
  }

  async function login(req: Request, res: Response) {
    const credentials = configuredCredentials();
    if (!credentials)
      throw new AppError(
        503,
        "Admin access is not configured.",
        "VENDOR_NOT_CONFIGURED",
      );
    if (
      !equalSecret(credentials.username, req.body?.username, key) ||
      !equalSecret(credentials.password, req.body?.password, key)
    ) {
      req.log.warn(
        { requestId: res.locals.requestId },
        "Vendor sign-in rejected",
      );
      throw new AppError(
        401,
        "Invalid username or password.",
        "VENDOR_LOGIN_FAILED",
      );
    }
    const csrf = randomBytes(32).toString("base64url");
    const { token, claims } = issue(csrf);
    await db.recordVendorAudit("admin.login", null, null, {});
    res.append(
      "Set-Cookie",
      cookie(cookieName, token, {
        ...cookieOptions,
        maxAge: TOKEN_LIFETIME_SECONDS,
      }),
    );
    res.json({
      authenticated: true,
      expiresAt: new Date(claims.exp * 1000).toISOString(),
    });
  }

  function session(res: Response) {
    const claims = res.locals.vendorSession!;
    res.json({
      authenticated: true as const,
      csrfToken: claims.csrf,
      expiresAt: new Date(claims.exp * 1000).toISOString(),
    });
  }

  async function logout(_req: Request, res: Response) {
    const { jti, exp } = res.locals.vendorSession!;
    await db.revokeVendorSession(jti, exp);
    res.append(
      "Set-Cookie",
      cookie(cookieName, "", { ...cookieOptions, maxAge: 0 }),
    );
    res.sendStatus(204);
  }

  return {
    requireOrigin,
    requireSession,
    csrf,
    login,
    session,
    logout,
    cookieName,
  };
}

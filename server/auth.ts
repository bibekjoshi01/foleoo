import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { parseCookie as parse, stringifySetCookie } from "cookie";
const serialize = (
  name: string,
  value: string,
  options: Omit<Parameters<typeof stringifySetCookie>[0], "name" | "value">,
) => stringifySetCookie({ name, value, ...options });
import type { Request, Response, NextFunction } from "express";
import type { Database } from "./database.js";
import type { Config } from "./config.js";
import type { GoogleProvider } from "./google.js";
import { hashToken } from "./google.js";
import { AppError } from "./errors.js";
import type { User } from "../shared/menu.js";
export interface SessionRecord {
  user: User;
  csrfToken: string;
  hash: string;
}
declare global {
  namespace Express {
    interface Locals {
      session?: SessionRecord;
      requestId: string;
    }
  }
}
const token = () => randomBytes(32).toString("base64url");
export function authService(
  db: Database,
  config: Config,
  google: GoogleProvider,
) {
  const sessionName = config.production
    ? "__Host-folio_session"
    : "folio_session";
  const flowName = config.production ? "__Host-folio_oauth" : "folio_oauth";
  const options = {
    httpOnly: true,
    secure: config.production,
    sameSite: "lax" as const,
    path: "/",
  };
  const cookies = (req: Request) => parse(req.headers.cookie || "");
  async function session(req: Request): Promise<SessionRecord | undefined> {
    const raw = cookies(req)[sessionName];
    if (!raw || !/^[A-Za-z0-9_-]{43}$/.test(raw)) return;
    const result = await db.pool.query<{
      id: string;
      email: string;
      name: string;
      plan: User["plan"];
      csrf_token: string;
    }>(
      `UPDATE sessions SET last_seen=now() FROM users WHERE sessions.user_id=users.id AND users.banned_at IS NULL AND token_hash=$1 AND expires_at>now() AND last_seen>now()-interval '24 hours' RETURNING users.plan,users.id,users.email,COALESCE(users.display_name_override,users.name) AS name,csrf_token`,
      [hashToken(raw)],
    );
    const row = result.rows[0];
    if (!row) return;
    return {
      user: { id: row.id, name: row.name, email: row.email, plan: row.plan },
      csrfToken: row.csrf_token,
      hash: hashToken(raw),
    };
  }
  async function requireSession(
    req: Request,
    res: Response,
    next: NextFunction,
  ) {
    res.locals.session = await session(req);
    if (!res.locals.session)
      throw new AppError(401, "Please sign in with Google.", "UNAUTHENTICATED");
    next();
  }
  function csrf(req: Request, res: Response, next: NextFunction) {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    if (req.get("origin") !== config.PUBLIC_URL)
      throw new AppError(403, "Request origin is not allowed.", "CSRF_FAILED");
    const expected = res.locals.session?.csrfToken;
    const provided = req.get("x-csrf-token");
    if (
      !expected ||
      !provided ||
      !/^[A-Za-z0-9_-]{43}$/.test(provided) ||
      expected.length !== provided.length ||
      !timingSafeEqual(Buffer.from(expected), Buffer.from(provided))
    )
      throw new AppError(
        403,
        "Please refresh this page and try again.",
        "CSRF_FAILED",
      );
    next();
  }
  async function begin(req: Request, res: Response) {
    const state = token();
    const nonce = token();
    const flow = await google.begin(state, nonce);
    const old = cookies(req)[flowName];
    await db.transaction(async (client) => {
      if (old)
        await client.query("DELETE FROM auth_flows WHERE state_hash=$1", [
          hashToken(old),
        ]);
      await client.query(
        "INSERT INTO auth_flows(state_hash,code_verifier,nonce,expires_at) VALUES($1,$2,$3,now()+interval '10 minutes')",
        [hashToken(state), flow.verifier, nonce],
      );
    });
    res.append(
      "Set-Cookie",
      serialize(flowName, state, { ...options, maxAge: 600 }),
    );
    res.redirect(302, flow.url);
  }
  async function callback(req: Request, res: Response) {
    const state = typeof req.query.state === "string" ? req.query.state : "";
    const cookieState = cookies(req)[flowName];
    res.append(
      "Set-Cookie",
      serialize(flowName, "", { ...options, maxAge: 0 }),
    );
    if (
      !cookieState ||
      !/^[A-Za-z0-9_-]{43}$/.test(state) ||
      !/^[A-Za-z0-9_-]{43}$/.test(cookieState) ||
      state.length !== cookieState.length ||
      !timingSafeEqual(Buffer.from(state), Buffer.from(cookieState))
    )
      return res.redirect("/login?error=login_failed");
    const result = await db.pool.query<{
      code_verifier: string;
      nonce: string;
    }>(
      "DELETE FROM auth_flows WHERE state_hash=$1 AND expires_at>now() RETURNING code_verifier,nonce",
      [hashToken(state)],
    );
    const flow = result.rows[0];
    const code = typeof req.query.code === "string" ? req.query.code : "";
    if (!flow || !code || code.length > 4096 || req.query.error)
      return res.redirect("/login?error=login_failed");
    try {
      const identity = await google.complete(
        code,
        flow.code_verifier,
        flow.nonce,
      );
      const sessionToken = token();
      const csrfToken = token();
      const oldSession = cookies(req)[sessionName];
      await db.transaction(async (client) => {
        const owner = await client.query<{ id: string }>(
          "INSERT INTO users(id,google_sub,email,name) VALUES($1,$2,$3,$4) ON CONFLICT(google_sub) DO UPDATE SET email=EXCLUDED.email,name=EXCLUDED.name WHERE users.banned_at IS NULL RETURNING id",
          [randomUUID(), identity.sub, identity.email, identity.name],
        );
        if (!owner.rows[0])
          throw new AppError(
            403,
            "This account is suspended.",
            "ACCOUNT_SUSPENDED",
          );
        const userId = owner.rows[0]!.id;
        if (oldSession)
          await client.query("DELETE FROM sessions WHERE token_hash=$1", [
            hashToken(oldSession),
          ]);
        await client.query(
          "INSERT INTO sessions(token_hash,user_id,csrf_token,expires_at) VALUES($1,$2,$3,now()+interval '7 days')",
          [hashToken(sessionToken), userId, csrfToken],
        );
        await client.query(
          "INSERT INTO audit_events(user_id,action) VALUES($1,$2)",
          [userId, "auth.login"],
        );
        await client.query(
          "DELETE FROM sessions WHERE token_hash IN (SELECT token_hash FROM sessions WHERE user_id=$1 ORDER BY expires_at DESC OFFSET 10)",
          [userId],
        );
      });
      res.append(
        "Set-Cookie",
        serialize(sessionName, sessionToken, { ...options, maxAge: 604800 }),
      );
      return res.redirect("/");
    } catch {
      req.log.warn(
        { requestId: res.locals.requestId },
        "Google sign-in failed",
      );
      return res.redirect("/login?error=login_failed");
    }
  }
  async function logout(_req: Request, res: Response) {
    await db.pool.query("DELETE FROM sessions WHERE token_hash=$1", [
      res.locals.session!.hash,
    ]);
    res.append(
      "Set-Cookie",
      serialize(sessionName, "", { ...options, maxAge: 0 }),
    );
    res.sendStatus(204);
  }
  return { session, requireSession, csrf, begin, callback, logout };
}

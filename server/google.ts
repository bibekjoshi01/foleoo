import { OAuth2Client, CodeChallengeMethod } from "google-auth-library";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { Config } from "./config.js";
import { AppError } from "./errors.js";
export interface GoogleIdentity {
  sub: string;
  email: string;
  name: string;
}
export interface GoogleProvider {
  begin(
    state: string,
    nonce: string,
  ): Promise<{ url: string; verifier: string }>;
  complete(
    code: string,
    verifier: string,
    nonce: string,
  ): Promise<GoogleIdentity>;
}
export function googleProvider(config: Config): GoogleProvider {
  const client = new OAuth2Client(
    config.GOOGLE_CLIENT_ID,
    config.GOOGLE_CLIENT_SECRET,
    `${config.PUBLIC_URL}/api/auth/google/callback`,
  );
  return {
    async begin(state, nonce) {
      const { codeVerifier, codeChallenge } =
        await client.generateCodeVerifierAsync();
      return {
        verifier: codeVerifier,
        url: client.generateAuthUrl({
          scope: ["openid", "email", "profile"],
          state,
          nonce,
          code_challenge: codeChallenge,
          code_challenge_method: CodeChallengeMethod.S256,
          prompt: "select_account",
        }),
      };
    },
    async complete(code, verifier, nonce) {
      const { tokens } = await client.getToken({
        code,
        codeVerifier: verifier,
      });
      if (!tokens.id_token)
        throw new AppError(
          401,
          "Google did not provide an identity token.",
          "GOOGLE_LOGIN_FAILED",
        );
      const ticket = await client.verifyIdToken({
        idToken: tokens.id_token,
        audience: config.GOOGLE_CLIENT_ID,
      });
      const payload = ticket.getPayload();
      return verifyIdentity(payload, nonce);
    },
  };
}
// The SDK verifies signature, audience, issuer, and expiry first. These are the
// additional application claims that bind the result to this login attempt.
export function verifyIdentity(
  payload: unknown,
  nonce: string,
): GoogleIdentity {
  const claims = z
    .object({
      sub: z.string().min(1).max(255),
      email: z.email().max(320),
      name: z.string().max(200).optional(),
      email_verified: z.literal(true),
      nonce: z.string(),
      iss: z.enum(["https://accounts.google.com", "accounts.google.com"]),
    })
    .safeParse(payload);
  if (!claims.success || claims.data.nonce !== nonce)
    throw new AppError(
      401,
      "Google identity verification failed.",
      "GOOGLE_LOGIN_FAILED",
    );
  return {
    sub: claims.data.sub,
    email: claims.data.email.toLowerCase(),
    name: (claims.data.name || claims.data.email.split("@")[0]!).slice(0, 80),
  };
}
export const hashToken = (value: string) =>
  createHash("sha256").update(value).digest("hex");

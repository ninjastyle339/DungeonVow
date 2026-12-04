import { randomBytes, timingSafeEqual } from "node:crypto";
import { Router } from "express";
import type { Response } from "express";
import { OAuth2Client } from "google-auth-library";
import { env, googleConfigured } from "../env.js";
import { pool } from "../db/pool.js";
import { googleStartLimiter } from "./rate-limit.js";
import { startSession } from "./session.js";
import type { UserRow } from "./types.js";
import { USER_COLUMNS } from "./types.js";

export const googleRouter = Router();

const oauthClient = googleConfigured
  ? new OAuth2Client({
      clientId: env.google.clientId,
      clientSecret: env.google.clientSecret,
      redirectUri: env.google.redirectUri,
    })
  : null;

function redirectHome(res: Response): void {
  res.redirect(new URL("/", env.clientOrigin).toString());
}

function redirectWithError(res: Response, reason: string): void {
  const url = new URL("/", env.clientOrigin);
  url.searchParams.set("authError", reason);
  res.redirect(url.toString());
}

function statesMatch(received: string, expected: string): boolean {
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: string }).code === "23505"
  );
}

async function userByGoogleSub(sub: string): Promise<UserRow | null> {
  const { rows } = await pool.query<UserRow>(
    `SELECT ${USER_COLUMNS} FROM users WHERE google_sub = $1`,
    [sub],
  );
  return rows[0] ?? null;
}

async function userByEmail(email: string): Promise<UserRow | null> {
  const { rows } = await pool.query<UserRow>(
    `SELECT ${USER_COLUMNS} FROM users WHERE lower(email) = lower($1)`,
    [email],
  );
  return rows[0] ?? null;
}

googleRouter.get("/", googleStartLimiter, (req, res) => {
  if (!oauthClient) {
    redirectWithError(res, "google_unconfigured");
    return;
  }

  const state = randomBytes(32).toString("base64url");
  req.session.oauthState = state;

  // Persist the nonce before leaving the site, otherwise the callback cannot
  // verify that this redirect was started here.
  req.session.save((error) => {
    if (error) {
      console.error("Could not save OAuth state:", error);
      redirectWithError(res, "google_failed");
      return;
    }

    const authorizationUrl = oauthClient.generateAuthUrl({
      access_type: "online",
      scope: ["openid", "email", "profile"],
      state,
      prompt: "select_account",
    });
    res.redirect(authorizationUrl);
  });
});

googleRouter.get("/callback", async (req, res) => {
  if (!oauthClient) {
    redirectWithError(res, "google_unconfigured");
    return;
  }

  const code = typeof req.query.code === "string" ? req.query.code : "";
  const state = typeof req.query.state === "string" ? req.query.state : "";
  const expectedState = req.session.oauthState ?? "";
  delete req.session.oauthState;

  if (!code || !state || !expectedState || !statesMatch(state, expectedState)) {
    redirectWithError(res, "google_state");
    return;
  }

  try {
    const { tokens } = await oauthClient.getToken(code);
    if (!tokens.id_token) {
      redirectWithError(res, "google_failed");
      return;
    }

    const ticket = await oauthClient.verifyIdToken({
      idToken: tokens.id_token,
      audience: env.google.clientId,
    });
    const payload = ticket.getPayload();
    if (!payload?.sub || !payload.email) {
      redirectWithError(res, "google_failed");
      return;
    }
    if (payload.email_verified !== true) {
      redirectWithError(res, "google_unverified");
      return;
    }

    const googleSub = payload.sub;
    const email = payload.email.trim().toLowerCase();

    let user = await userByGoogleSub(googleSub);

    if (!user) {
      // No automatic linking: an existing password account with this email must
      // be signed into with its password before Google can be connected.
      if (await userByEmail(email)) {
        redirectWithError(res, "email_exists");
        return;
      }

      try {
        const { rows } = await pool.query<UserRow>(
          `INSERT INTO users (email, google_sub, email_verified)
           VALUES ($1, $2, true)
           RETURNING ${USER_COLUMNS}`,
          [email, googleSub],
        );
        user = rows[0];
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        // Lost a race with a concurrent callback for the same identity.
        user = await userByGoogleSub(googleSub);
        if (!user) {
          redirectWithError(res, "email_exists");
          return;
        }
      }
    }

    await startSession(req, user.id);
    redirectHome(res);
  } catch (error) {
    console.error("Google sign-in failed:", error);
    redirectWithError(res, "google_failed");
  }
});

import type { NextFunction, Request, RequestHandler, Response } from "express";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import { pool } from "../db/pool.js";
import { env } from "../env.js";
import type { AuthUser, UserRow } from "./types.js";
import { USER_COLUMNS, rowToAuthUser } from "./types.js";

declare module "express-session" {
  interface SessionData {
    userId?: string;
    /** CSRF nonce for an in-flight Google OAuth redirect. */
    oauthState?: string;
  }
}

const PgSession = connectPgSimple(session);

export const SESSION_COOKIE_NAME = "webtp.sid";
export const SESSION_COOKIE_MAX_AGE = 7 * 24 * 60 * 60 * 1000; // 7 days

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: env.isProduction,
  path: "/",
  maxAge: SESSION_COOKIE_MAX_AGE,
};

export const sessionMiddleware = session({
  store: new PgSession({
    pool,
    tableName: "session",
    createTableIfMissing: false,
  }),
  name: SESSION_COOKIE_NAME,
  secret: env.sessionSecret,
  resave: false,
  // Do not create a session row for anonymous visitors.
  saveUninitialized: false,
  // Refresh the cookie on activity, so active players stay signed in.
  rolling: true,
  cookie: sessionCookieOptions,
});

/**
 * Loads the signed-in user onto every /api request. A session that points at a
 * deleted user is cleared instead of being trusted.
 */
export async function attachUser(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const userId = req.session.userId;
  if (!userId) {
    next();
    return;
  }

  try {
    const { rows } = await pool.query<UserRow>(
      `SELECT ${USER_COLUMNS} FROM users WHERE id = $1`,
      [userId],
    );
    if (rows.length === 0) {
      delete req.session.userId;
      next();
      return;
    }
    req.user = rowToAuthUser(rows[0]);
    next();
  } catch (error) {
    next(error);
  }
}

export const requireAuth: RequestHandler = (req, res, next) => {
  if (!req.user) {
    res.status(401).json({ error: "Sign in to continue." });
    return;
  }
  next();
};

export function regenerateSession(req: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => (error ? reject(error) : resolve()));
  });
}

export function saveSession(req: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.save((error) => (error ? reject(error) : resolve()));
  });
}

export function destroySession(req: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.destroy((error) => (error ? reject(error) : resolve()));
  });
}

/**
 * Starts a fresh authenticated session. Regenerating the session id prevents
 * session fixation: any id issued before sign-in is thrown away.
 */
export async function startSession(
  req: Request,
  userId: string,
): Promise<void> {
  await regenerateSession(req);
  req.session.userId = userId;
  await saveSession(req);
}

export function clearSessionCookie(res: Response): void {
  const { maxAge: _maxAge, ...options } = sessionCookieOptions;
  res.clearCookie(SESSION_COOKIE_NAME, options);
}

export type { AuthUser };

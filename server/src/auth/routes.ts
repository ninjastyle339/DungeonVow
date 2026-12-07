import { Router } from "express";
import { pool } from "../db/pool.js";
import { googleRouter } from "./google.js";
import { hashPassword, verifyPassword } from "./password.js";
import {
  clearSessionCookie,
  destroySession,
  requireAuth,
  startSession,
} from "./session.js";
import { signInLimiter, signUpLimiter } from "./rate-limit.js";
import type { FieldErrors } from "./validation.js";
import {
  emailIssue,
  identifierIssue,
  normalizeEmail,
  normalizeIdentifier,
  normalizeUsername,
  passwordIssue,
  readString,
  usernameIssue,
} from "./validation.js";
import type { UserRow } from "./types.js";
import { USER_COLUMNS, rowToAuthUser, toPublicUser } from "./types.js";
import { publishFriendsChanged } from "../friends/events.js";
import { disconnectUser } from "../network/webtransport.js";

export const authRouter = Router();

const UNIQUE_USERNAME = "users_username_lower_key";
const UNIQUE_EMAIL = "users_email_lower_key";

function uniqueViolationFields(error: unknown): FieldErrors | null {
  if (typeof error !== "object" || error === null) return null;
  const { code, constraint } = error as { code?: string; constraint?: string };
  if (code !== "23505") return null;
  if (constraint === UNIQUE_USERNAME) {
    return { username: "That username is taken." };
  }
  if (constraint === UNIQUE_EMAIL) {
    return { email: "An account with that email already exists." };
  }
  return null;
}

function firstFieldError(fields: FieldErrors): boolean {
  return Object.keys(fields).length > 0;
}

authRouter.post("/signup", signUpLimiter, async (req, res) => {
  const username = normalizeUsername(readString(req.body?.username) ?? "");
  const email = normalizeEmail(readString(req.body?.email) ?? "");
  const password = readString(req.body?.password) ?? "";

  const fields: FieldErrors = {};
  const usernameProblem = usernameIssue(username);
  if (usernameProblem) fields.username = usernameProblem;
  const emailProblem = emailIssue(email);
  if (emailProblem) fields.email = emailProblem;
  const passwordProblem = passwordIssue(password);
  if (passwordProblem) fields.password = passwordProblem;

  if (firstFieldError(fields)) {
    res.status(400).json({ error: "Check the highlighted fields.", fields });
    return;
  }

  const passwordHash = await hashPassword(password);

  try {
    const { rows } = await pool.query<UserRow>(
      `INSERT INTO users (username, email, password_hash)
       VALUES ($1, $2, $3)
       RETURNING ${USER_COLUMNS}`,
      [username, email, passwordHash],
    );

    const user = rows[0];
    await startSession(req, user.id);
    res.status(201).json({ user: toPublicUser(rowToAuthUser(user)) });
  } catch (error) {
    const conflict = uniqueViolationFields(error);
    if (conflict) {
      res.status(409).json({
        error: "An account with those details already exists.",
        fields: conflict,
      });
      return;
    }
    throw error;
  }
});

authRouter.post("/signin", signInLimiter, async (req, res) => {
  const identifier = normalizeIdentifier(readString(req.body?.identifier) ?? "");
  const password = readString(req.body?.password) ?? "";

  const fields: FieldErrors = {};
  const identifierProblem = identifierIssue(identifier);
  if (identifierProblem) fields.identifier = identifierProblem;
  if (!password) fields.password = "Enter your password.";

  if (firstFieldError(fields)) {
    res.status(400).json({ error: "Check the highlighted fields.", fields });
    return;
  }

  const { rows } = await pool.query<UserRow>(
    `SELECT ${USER_COLUMNS}
       FROM users
      WHERE lower(email) = lower($1) OR lower(username) = lower($1)
      LIMIT 1`,
    [identifier],
  );

  const row = rows[0] ?? null;
  // Always run a comparison, even for unknown identifiers, so response timing
  // does not reveal whether an account exists.
  const matches = await verifyPassword(password, row?.password_hash ?? null);

  if (!row || !matches) {
    res.status(401).json({ error: "Invalid email, username or password." });
    return;
  }

  await startSession(req, row.id);
  res.json({ user: toPublicUser(rowToAuthUser(row)) });
});

authRouter.post("/signout", async (req, res) => {
  await destroySession(req);
  clearSessionCookie(res);
  res.status(204).end();
});

authRouter.delete("/account", requireAuth, async (req, res) => {
  if (!req.user) return;
  const userId = req.user.id;

  // Friendships are removed by the cascade, so find who to notify first.
  const { rows } = await pool.query<{ other_id: string }>(
    `SELECT CASE WHEN requester_id = $1 THEN addressee_id
                 ELSE requester_id END AS other_id
       FROM friendships
      WHERE requester_id = $1 OR addressee_id = $1`,
    [userId],
  );

  await pool.query("DELETE FROM users WHERE id = $1", [userId]);

  for (const row of rows) {
    publishFriendsChanged(row.other_id, "removed");
  }
  disconnectUser(userId);
  await destroySession(req);
  clearSessionCookie(res);
  res.status(204).end();
});

authRouter.get("/me", (req, res) => {
  if (!req.user) {
    res.status(401).json({ error: "Not signed in." });
    return;
  }
  res.json({ user: toPublicUser(req.user) });
});

/**
 * Completes a Google account by attaching a username. Only valid while the
 * account has no username yet.
 */
authRouter.post("/username", requireAuth, async (req, res) => {
  if (!req.user) return;
  if (req.user.username !== null) {
    res.status(409).json({ error: "Your account already has a username." });
    return;
  }

  const username = normalizeUsername(readString(req.body?.username) ?? "");
  const usernameProblem = usernameIssue(username);
  if (usernameProblem) {
    res
      .status(400)
      .json({ error: usernameProblem, fields: { username: usernameProblem } });
    return;
  }

  try {
    const { rows } = await pool.query<UserRow>(
      `UPDATE users
          SET username = $1, updated_at = now()
        WHERE id = $2 AND username IS NULL
        RETURNING ${USER_COLUMNS}`,
      [username, req.user.id],
    );

    const user = rows[0];
    if (!user) {
      res.status(409).json({ error: "Your account already has a username." });
      return;
    }

    res.json({ user: toPublicUser(rowToAuthUser(user)) });
  } catch (error) {
    const conflict = uniqueViolationFields(error);
    if (conflict) {
      res.status(409).json({
        error: "That username is taken.",
        fields: conflict,
      });
      return;
    }
    throw error;
  }
});

// GET /api/auth/google and GET /api/auth/google/callback
authRouter.use("/google", googleRouter);

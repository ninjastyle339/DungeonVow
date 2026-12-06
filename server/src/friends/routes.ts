import { Router } from "express";
import type { Response } from "express";
import { requireAuth } from "../auth/session.js";
import { friendRequestLimiter } from "../auth/rate-limit.js";
import {
  readString,
  normalizeUsername,
  USERNAME_MAX_LENGTH,
} from "../auth/validation.js";
import { pool } from "../db/pool.js";
import { getUserLobby } from "../network/webtransport.js";
import { LOBBIES } from "../play/lobbies.js";
import { friendsEventsHandler, publishFriendsChanged } from "./events.js";
import type { FriendsChangeReason } from "./events.js";

export const friendsRouter = Router();

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const UNIQUE_PAIR = "friendships_pair_key";

interface FriendRow {
  id: string;
  username: string;
}

interface RequestRow {
  id: string;
  user_id: string;
  username: string;
  created_at: Date;
}

interface PairRow {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: "pending" | "accepted";
}

function isUniquePairViolation(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const { code, constraint } = error as { code?: string; constraint?: string };
  return code === "23505" && constraint === UNIQUE_PAIR;
}

/** Route ids are opaque, but a malformed uuid must not reach Postgres. */
function parseId(value: unknown): string | null {
  return typeof value === "string" && UUID_PATTERN.test(value) ? value : null;
}

function notFound(res: Response): void {
  // Deliberately does not reveal whether the row exists or who owns it.
  res.status(404).json({ error: "Not found." });
}

function friend(row: FriendRow) {
  const lobbyId = getUserLobby(row.id);
  const lobby = LOBBIES.find((l) => l.id === lobbyId);
  return {
    id: row.id,
    username: row.username,
    // Online means in the game world, not just signed in.
    online: lobbyId !== null,
    // Only accepted friends reach here, so strangers never see a lobby.
    lobby: lobby ? { id: lobby.id, name: lobby.name } : null,
  };
}

/**
 * A mutation changes both participants' lists, so every open tab of each user
 * is told to refetch, including the caller's other tabs.
 */
function publishToPair(
  first: string,
  second: string,
  reason: FriendsChangeReason,
): void {
  publishFriendsChanged(first, reason);
  if (second !== first) publishFriendsChanged(second, reason);
}

/**
 * GET /api/friends
 *
 * Returns accepted friends plus both directions of pending requests. Only ids
 * and usernames leave the server; emails are never exposed here.
 */
friendsRouter.get("/", requireAuth, async (req, res) => {
  if (!req.user) return;
  const me = req.user.id;

  const [friends, incoming, outgoing] = await Promise.all([
    pool.query<FriendRow>(
      `SELECT u.id, u.username
         FROM friendships f
         JOIN users u
           ON u.id = CASE
                       WHEN f.requester_id = $1 THEN f.addressee_id
                       ELSE f.requester_id
                     END
        WHERE f.status = 'accepted'
          AND (f.requester_id = $1 OR f.addressee_id = $1)
          AND u.username IS NOT NULL
        ORDER BY lower(u.username)`,
      [me],
    ),
    pool.query<RequestRow>(
      `SELECT f.id, u.id AS user_id, u.username, f.created_at
         FROM friendships f
         JOIN users u ON u.id = f.requester_id
        WHERE f.addressee_id = $1
          AND f.status = 'pending'
          AND u.username IS NOT NULL
        ORDER BY f.created_at DESC`,
      [me],
    ),
    pool.query<RequestRow>(
      `SELECT f.id, u.id AS user_id, u.username, f.created_at
         FROM friendships f
         JOIN users u ON u.id = f.addressee_id
        WHERE f.requester_id = $1
          AND f.status = 'pending'
          AND u.username IS NOT NULL
        ORDER BY f.created_at DESC`,
      [me],
    ),
  ]);

  res.json({
    friends: friends.rows.map(friend),
    incoming: incoming.rows.map((row) => ({
      id: row.id,
      user: { id: row.user_id, username: row.username },
      createdAt: row.created_at.toISOString(),
    })),
    outgoing: outgoing.rows.map((row) => ({
      id: row.id,
      user: { id: row.user_id, username: row.username },
      createdAt: row.created_at.toISOString(),
    })),
  });
});

/**
 * POST /api/friends/requests  { username }
 *
 * 201 when a request is created, 200 when the other person had already sent
 * one (the two requests auto-accept into a friendship).
 */
friendsRouter.post(
  "/requests",
  friendRequestLimiter,
  requireAuth,
  async (req, res) => {
    if (!req.user) return;
    const me = req.user.id;

    const username = normalizeUsername(readString(req.body?.username) ?? "");
    if (!username) {
      res.status(400).json({ error: "Enter a username." });
      return;
    }
    if (username.length > USERNAME_MAX_LENGTH) {
      res.status(404).json({ error: "No player with that username." });
      return;
    }

    const { rows: targetRows } = await pool.query<{ id: string }>(
      `SELECT id
         FROM users
        WHERE lower(username) = lower($1)
          AND username IS NOT NULL
        LIMIT 1`,
      [username],
    );

    const target = targetRows[0];
    if (!target) {
      res.status(404).json({ error: "No player with that username." });
      return;
    }
    if (target.id === me) {
      res.status(400).json({ error: "You cannot add yourself." });
      return;
    }

    try {
      const { rows } = await pool.query<{ id: string }>(
        `INSERT INTO friendships (requester_id, addressee_id)
         VALUES ($1, $2)
         RETURNING id`,
        [me, target.id],
      );

      publishToPair(me, target.id, "request");
      res.status(201).json({
        request: { id: rows[0].id },
        autoAccepted: false,
      });
    } catch (error) {
      if (!isUniquePairViolation(error)) throw error;

      // The pair already exists in one of three shapes.
      const { rows } = await pool.query<PairRow>(
        `SELECT id, requester_id, addressee_id, status
           FROM friendships
          WHERE least(requester_id, addressee_id) = least($1::uuid, $2::uuid)
            AND greatest(requester_id, addressee_id) = greatest($1::uuid, $2::uuid)`,
        [me, target.id],
      );

      const existing = rows[0];
      if (!existing) {
        // Deleted between the insert and this read; ask the client to retry.
        res
          .status(409)
          .json({ error: "Could not send that request. Try again." });
        return;
      }
      if (existing.status === "accepted") {
        res.status(409).json({ error: "You are already friends." });
        return;
      }
      if (existing.requester_id === me) {
        res.status(409).json({ error: "You already sent that request." });
        return;
      }

      // They requested us first, so the pair is mutual: accept it.
      const accepted = await pool.query(
        `UPDATE friendships
            SET status = 'accepted', responded_at = now()
          WHERE id = $1 AND status = 'pending'
          RETURNING id`,
        [existing.id],
      );

      if (accepted.rowCount === 0) {
        res.status(409).json({ error: "You are already friends." });
        return;
      }

      publishToPair(me, target.id, "accepted");
      res.json({ autoAccepted: true });
    }
  },
);

/** POST /api/friends/requests/:id/accept — addressee only. */
friendsRouter.post(
  "/requests/:id/accept",
  requireAuth,
  async (req, res) => {
    if (!req.user) return;

    const id = parseId(req.params.id);
    if (!id) {
      notFound(res);
      return;
    }

    const { rows } = await pool.query<{ requester_id: string }>(
      `UPDATE friendships
          SET status = 'accepted', responded_at = now()
        WHERE id = $1
          AND addressee_id = $2
          AND status = 'pending'
        RETURNING requester_id`,
      [id, req.user.id],
    );

    const row = rows[0];
    if (!row) {
      notFound(res);
      return;
    }

    publishToPair(req.user.id, row.requester_id, "accepted");
    res.json({ ok: true });
  },
);

/**
 * DELETE /api/friends/requests/:id
 *
 * Declines a request sent to you, or cancels one you sent. Either way the row
 * is removed.
 */
friendsRouter.delete("/requests/:id", requireAuth, async (req, res) => {
  if (!req.user) return;

  const id = parseId(req.params.id);
  if (!id) {
    notFound(res);
    return;
  }

  const { rows } = await pool.query<{
    requester_id: string;
    addressee_id: string;
  }>(
    `DELETE FROM friendships
      WHERE id = $1
        AND status = 'pending'
        AND (requester_id = $2 OR addressee_id = $2)
      RETURNING requester_id, addressee_id`,
    [id, req.user.id],
  );

  const row = rows[0];
  if (!row) {
    notFound(res);
    return;
  }

  const other =
    row.requester_id === req.user.id ? row.addressee_id : row.requester_id;
  publishToPair(req.user.id, other, "removed");
  res.status(204).end();
});

/**
 * DELETE /api/friends/:id — removes an accepted friendship.
 *
 * `:id` is the other player's user id, which is what GET /api/friends
 * returns for each friend; the friendship row id is never exposed.
 */
friendsRouter.delete("/:id", requireAuth, async (req, res) => {
  if (!req.user) return;

  const friendId = parseId(req.params.id);
  if (!friendId) {
    notFound(res);
    return;
  }
  if (friendId === req.user.id) {
    res.status(400).json({ error: "You cannot remove yourself." });
    return;
  }

  const { rows } = await pool.query<{
    requester_id: string;
    addressee_id: string;
  }>(
    `DELETE FROM friendships
      WHERE status = 'accepted'
        AND (
          (requester_id = $1 AND addressee_id = $2)
          OR (requester_id = $2 AND addressee_id = $1)
        )
      RETURNING requester_id, addressee_id`,
    [req.user.id, friendId],
  );

  const row = rows[0];
  if (!row) {
    notFound(res);
    return;
  }

  publishToPair(req.user.id, friendId, "removed");
  res.status(204).end();
});

/** GET /api/friends/events — Server-Sent Events. */
friendsRouter.get("/events", friendsEventsHandler);

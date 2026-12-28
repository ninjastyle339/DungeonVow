import type { RequestHandler, Response } from "express";
import { pool } from "../db/pool.js";

export type FriendsChangeReason =
  | "request"
  | "accepted"
  | "removed"
  | "presence";

const MAX_STREAMS_PER_USER = 5;
const HEARTBEAT_INTERVAL_MS = 20_000;
const MAX_STREAM_LIFETIME_MS = 5 * 60_000;

/**
 * Open SSE responses keyed by user id. This is in-process state: it is correct
 * for a single server, and a multi-instance deployment would need Postgres
 * LISTEN/NOTIFY or a broker instead.
 */
const streamsByUser = new Map<string, Set<Response>>();

function write(res: Response, chunk: string): void {
  try {
    res.write(chunk);
  } catch {
    // The socket is already gone; its close handler removes it.
  }
}

/** Tells every open stream for this user to refetch GET /api/friends. */
export function publishFriendsChanged(
  userId: string,
  reason: FriendsChangeReason,
): void {
  const streams = streamsByUser.get(userId);
  if (!streams || streams.size === 0) return;

  const chunk = `event: friends-changed\ndata: ${JSON.stringify({ reason })}\n\n`;
  for (const stream of streams) {
    write(stream, chunk);
  }
}

/**
 * Tells this user's friends that they entered or left the game, so their
 * friends lists refetch the online status.
 */
export async function publishPresenceChanged(userId: string): Promise<void> {
  try {
    const { rows } = await pool.query<{ friend_id: string }>(
      `SELECT CASE WHEN requester_id = $1 THEN addressee_id
                   ELSE requester_id END AS friend_id
         FROM friendships
        WHERE status = 'accepted'
          AND (requester_id = $1 OR addressee_id = $1)`,
      [userId],
    );
    for (const row of rows) {
      publishFriendsChanged(row.friend_id, "presence");
    }
  } catch (error) {
    console.error("Could not publish presence change:", error);
  }
}

/**
 * GET /api/friends/events
 *
 * Events are hints, not payloads: the client refetches the canonical friends
 * list. That keeps one response shape and lets a missed event self-heal.
 */
export const friendsEventsHandler: RequestHandler = (req, res) => {
  const user = req.user;
  if (!user) {
    // 204 makes EventSource fail permanently. A 401 would make it retry
    // forever with the same missing session.
    res.status(204).end();
    return;
  }

  const existing = streamsByUser.get(user.id);
  if (existing && existing.size >= MAX_STREAMS_PER_USER) {
    res.status(429).json({ error: "Too many open friends connections." });
    return;
  }

  res.status(200);
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  // Ask reverse proxies not to buffer the stream.
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();

  const streams = existing ?? new Set<Response>();
  streams.add(res);
  streamsByUser.set(user.id, streams);

  write(res, ": connected\n\n");

  let closed = false;
  const cleanup = () => {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    clearTimeout(lifetime);
    streams.delete(res);
    if (streams.size === 0 && streamsByUser.get(user.id) === streams) {
      streamsByUser.delete(user.id);
    }
  };

  const heartbeat = setInterval(() => {
    write(res, ": ping\n\n");
  }, HEARTBEAT_INTERVAL_MS);

  // Ending the stream forces EventSource to reconnect and re-run the session
  // check, so a sign-out elsewhere takes effect within this window.
  const lifetime = setTimeout(() => {
    cleanup();
    res.end();
  }, MAX_STREAM_LIFETIME_MS);

  req.on("close", cleanup);
  res.on("close", cleanup);
  res.on("error", cleanup);
};

/** Ends every stream so shutdown is not held open by long-lived responses. */
export function closeFriendStreams(): void {
  const allStreams = [...streamsByUser.values()];
  streamsByUser.clear();
  for (const streams of allStreams) {
    for (const stream of streams) {
      try {
        stream.end();
      } catch {
        // Already closed.
      }
    }
  }
}
/** Tells these users to refetch GET /api/party. */
export function publishPartyChanged(userIds: Iterable<string>): void {
  for (const userId of userIds) {
    for (const stream of streamsByUser.get(userId) ?? []) {
      write(stream, `event: party-changed\ndata: {}\n\n`);
    }
  }
}
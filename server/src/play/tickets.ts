import { createHash, randomBytes } from "node:crypto";
import { pool } from "../db/pool.js";

export const PLAY_TICKET_TTL_SECONDS = 60;
const MAX_TOKEN_LENGTH = 128;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Mints a single-use ticket for the WebTransport handshake. Only the hash is
 * stored, so a database leak does not expose usable tickets.
 */
export async function issuePlayTicket(userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");

  // Cheap housekeeping: index-backed and only runs when a ticket is requested.
  await pool.query("DELETE FROM play_tickets WHERE expires_at < now()");

  await pool.query(
    `INSERT INTO play_tickets (token_hash, user_id, expires_at)
     VALUES ($1, $2, now() + make_interval(secs => $3))`,
    [hashToken(token), userId, PLAY_TICKET_TTL_SECONDS],
  );

  return token;
}

/**
 * Atomically marks a ticket as used and returns its owner. A ticket that is
 * expired, unknown or already used returns null.
 */
export async function consumePlayTicket(
  token: string,
): Promise<string | null> {
  if (!token || token.length > MAX_TOKEN_LENGTH) return null;

  const { rows } = await pool.query<{ user_id: string }>(
    `UPDATE play_tickets
        SET used_at = now()
      WHERE token_hash = $1
        AND used_at IS NULL
        AND expires_at > now()
      RETURNING user_id`,
    [hashToken(token)],
  );

  return rows[0]?.user_id ?? null;
}

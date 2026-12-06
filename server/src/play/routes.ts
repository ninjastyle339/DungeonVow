import { Router } from "express";
import { requireAuth } from "../auth/session.js";
import { ticketLimiter } from "../auth/rate-limit.js";
import { getLobbyPlayerCounts } from "../network/webtransport.js";
import { LOBBIES, isLobbyId } from "./lobbies.js";
import { PLAY_TICKET_TTL_SECONDS, issuePlayTicket } from "./tickets.js";

export const playRouter = Router();

/** The fixed lobbies with how many players are in each right now. */
playRouter.get("/lobbies", requireAuth, (_req, res) => {
  const counts = getLobbyPlayerCounts();
  res.json(
    LOBBIES.map((lobby) => ({ ...lobby, players: counts.get(lobby.id) ?? 0 })),
  );
});

/**
 * Issues the short-lived credential the client presents on the WebTransport
 * handshake. The game port itself has no Express middleware, so this is how an
 * authenticated session reaches it.
 */
playRouter.post("/ticket", ticketLimiter, requireAuth, async (req, res) => {
  if (!req.user) return;

  // The ticket decides the lobby, so the game server never trusts the browser.
  const lobbyId: unknown = req.body?.lobbyId;
  if (!isLobbyId(lobbyId)) {
    res.status(400).json({ error: "Unknown lobby." });
    return;
  }

  const ticket = await issuePlayTicket(req.user.id, lobbyId);
  res.json({ ticket, expiresIn: PLAY_TICKET_TTL_SECONDS });
});

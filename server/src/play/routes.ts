import { Router } from "express";
import { requireAuth } from "../auth/session.js";
import { ticketLimiter } from "../auth/rate-limit.js";
import { PLAY_TICKET_TTL_SECONDS, issuePlayTicket } from "./tickets.js";

export const playRouter = Router();

/**
 * Issues the short-lived credential the client presents on the WebTransport
 * handshake. The game port itself has no Express middleware, so this is how an
 * authenticated session reaches it.
 */
playRouter.post("/ticket", ticketLimiter, requireAuth, async (req, res) => {
  if (!req.user) return;

  const ticket = await issuePlayTicket(req.user.id);
  res.json({ ticket, expiresIn: PLAY_TICKET_TTL_SECONDS });
});

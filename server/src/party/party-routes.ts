import { Router } from "express";
import { requireAuth } from "../auth/session.js";
import { friendRequestLimiter } from "../auth/rate-limit.js";
import { readString, normalizeUsername } from "../auth/validation.js";
import { pool } from "../db/pool.js";
import { parseId } from "../utils/ids.js";
import { publishPartyChanged } from "../friends/events.js";
import {
    getParty,
    getInvites,
    invite,
    accept,
    decline,
    leave,
    kick,
    type Party,
} from "./parties.js";

export const partyRouter = Router();

async function toView(party: Party) {
    const { rows } = await pool.query<{ id: string; username: string }>(
        `SELECT id, username FROM users WHERE id = ANY($1::uuid[])`,
        [[...party.memberIds]],
    );
    return { id: party.id, leaderId: party.leaderId, members: rows };
}

/** GET /api/party: your party and your pending invites. */
partyRouter.get("/", requireAuth, async (req, res) => {
    if (!req.user) return;
    const me = req.user.id;

    const party = getParty(me);
    res.json({
        party: party ? await toView(party) : null,
        invites: await Promise.all(getInvites(me).map(toView)),
    });
});

partyRouter.post("/invite", friendRequestLimiter, requireAuth, async (req, res) => {
    if (!req.user) return;
    const me = req.user.id;

    const username = normalizeUsername(readString(req.body?.username) ?? "");
    const { rows } = await pool.query<{ id: string }>(
        `SELECT id FROM users WHERE lower(username) = lower($1) LIMIT 1`,
        [username],
    );
    const toId = rows[0]?.id;
    if (!toId) {
        res.status(404).json({ error: "No player with that username." });
        return;
    }

    const result = invite(me, toId);
    if (!result.ok) {
        res.status(409).json({ error: result.error });
        return;
    }
    publishPartyChanged([...result.party.memberIds, toId]);
    res.json({ party: await toView(result.party) });
});

partyRouter.post("/accept", requireAuth, async (req, res) => {
    if (!req.user) return;

    const partyId = parseId(req.body?.partyId);
    if (!partyId) {
        res.status(400).json({ error: "Invalid party." });
        return;
    }

    const result = accept(req.user.id, partyId);
    if (!result.ok) {
        res.status(409).json({ error: result.error });
        return;
    }
    publishPartyChanged(result.party.memberIds);
    res.json({ party: await toView(result.party) });
});

partyRouter.post("/decline", requireAuth, (req, res) => {
    if (!req.user) return;

    const partyId = parseId(req.body?.partyId);
    if (!partyId) {
        res.status(400).json({ error: "Invalid party." });
        return;
    }

    decline(req.user.id, partyId);
    publishPartyChanged([req.user.id]);
    res.status(204).end();
});

partyRouter.post("/leave", requireAuth, (req, res) => {
    if (!req.user) return;

    const affected = [...(getParty(req.user.id)?.memberIds ?? [])];
    leave(req.user.id);
    publishPartyChanged(affected);
    res.status(204).end();
});

partyRouter.post("/kick", requireAuth, async (req, res) => {
    if (!req.user) return;

    const targetId = parseId(req.body?.userId);
    if (!targetId) {
        res.status(400).json({ error: "Invalid user." });
        return;
    }

    const result = kick(req.user.id, targetId);
    if (!result.ok) {
        res.status(409).json({ error: result.error });
        return;
    }
    publishPartyChanged([...result.party.memberIds, targetId]);
    res.json({ party: await toView(result.party) });
});
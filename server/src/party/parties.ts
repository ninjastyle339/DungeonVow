import { randomUUID } from "node:crypto";

export interface Party {
    id: string;
    leaderId: string;
    memberIds: Set<string>;
}
interface Invite {
    partyId: string;
    expiresAt: number;
}
type Result = { ok: true; party: Party } | { ok: false; error: string };
const parties = new Map<string, Party>();
const partyByUser = new Map<string, string>();
const invites = new Map<string, Map<string, Invite>>();
const MAX_PARTY_SIZE = 5;
const INVITE_TTL_MS = 60_000;
export function getParty(userId: string): Party | null {
    const partyId = partyByUser.get(userId);
    return partyId ? parties.get(partyId) ?? null : null;
}

export function invite(fromId: string, toId: string): Result {
    if (fromId === toId) return { ok: false, error: "Can't invite yourself" };
    let party = getParty(fromId);
    if (party) {
        if (fromId !== party.leaderId) return { ok: false, error: "Only party leader can invite" };
        if (party.memberIds.has(toId)) return { ok: false, error: "Already a member" };
        if (party.memberIds.size >= MAX_PARTY_SIZE) return { ok: false, error: "Party is full" };

    }
    else { // no party
        party = { id: randomUUID(), leaderId: fromId, memberIds: new Set([fromId]) };
        parties.set(party.id, party);
        partyByUser.set(fromId, party.id);
    }
    const mine = invites.get(toId) ?? new Map<string, Invite>();
    mine.set(party.id, { partyId: party.id, expiresAt: Date.now() + INVITE_TTL_MS });
    invites.set(toId, mine);
    return { ok: true, party };
}
export function accept(userId: string, partyId: string): Result {
    const pending = invites.get(userId)?.get(partyId);
    if (!pending || pending.expiresAt < Date.now()) {
        invites.get(userId)?.delete(partyId);
        return { ok: false, error: "Invite expired" };
    }
    const party = parties.get(partyId);
    if (!party) return { ok: false, error: "Party no longer exists" };
    if (party.memberIds.size >= MAX_PARTY_SIZE) return { ok: false, error: "Party is full" };
    const current = getParty(userId);
    if (current) {
        if (current.memberIds.size >= 1) return { ok: false, error: "Leave your party first" };
    }
    party.memberIds.add(userId);
    partyByUser.set(userId, partyId);
    invites.get(userId)?.delete(partyId);
    return { ok: true, party };
}
export function decline(userId: string, partyId: string): void {
    invites.get(userId)?.delete(partyId);
}
function removeMember(party: Party, userId: string): void {
    party.memberIds.delete(userId);
    partyByUser.delete(userId);
    if (party.memberIds.size === 0) {
        parties.delete(party.id);
    } else if (party.leaderId === userId) {
        party.leaderId = [...party.memberIds][0];
    }
}
export function leave(userId: string): void {
    const party = getParty(userId);
    if (party) removeMember(party, userId);
}
export function kick(leaderId: string, targetId: string): Result {
    const party = getParty(leaderId);
    if (!party || party.leaderId !== leaderId) return { ok: false, error: "Only party leader can kick" };
    if (targetId === leaderId) return { ok: false, error: "Use leave instead" };
    if (!party.memberIds.has(targetId)) return { ok: false, error: "Not in your party" };
    removeMember(party, targetId);
    return { ok: true, party };
}
export function getInvites(userId: string): Party[] {
    return [...(invites.get(userId)?.values() ?? [])]
        .filter((i) => i.expiresAt > Date.now())
        .map((i) => parties.get(i.partyId))
        .filter((p): p is Party => p !== undefined);
}
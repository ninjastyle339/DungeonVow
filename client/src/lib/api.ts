export interface SessionUser {
  id: string;
  username: string | null;
  email: string;
  needsUsername: boolean;
}

export class ApiError extends Error {
  readonly status: number;
  readonly fields: Record<string, string> | undefined;

  constructor(
    message: string,
    status: number,
    fields?: Record<string, string>,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.fields = fields;
  }
}

interface RequestOptions {
  method?: "GET" | "POST" | "DELETE";
  body?: unknown;
}

async function request<T>(
  path: string,
  { method = "GET", body }: RequestOptions = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      credentials: "same-origin",
      headers:
        body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Unable to reach the server. Check your connection.", 0);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    // A non-JSON error body is handled below.
  }

  if (!response.ok) {
    const record =
      typeof data === "object" && data !== null
        ? (data as Record<string, unknown>)
        : {};
    const message =
      typeof record.error === "string" ? record.error : "Request failed.";
    const fields =
      typeof record.fields === "object" && record.fields !== null
        ? (record.fields as Record<string, string>)
        : undefined;
    throw new ApiError(message, response.status, fields);
  }

  return data as T;
}

export async function getMe(): Promise<SessionUser | null> {
  try {
    const data = await request<{ user: SessionUser }>("/api/auth/me");
    return data.user;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export async function signIn(values: {
  identifier: string;
  password: string;
}): Promise<SessionUser> {
  const data = await request<{ user: SessionUser }>("/api/auth/signin", {
    method: "POST",
    body: values,
  });
  return data.user;
}

export async function signUp(values: {
  username: string;
  email: string;
  password: string;
}): Promise<SessionUser> {
  const data = await request<{ user: SessionUser }>("/api/auth/signup", {
    method: "POST",
    body: values,
  });
  return data.user;
}

export async function claimUsername(username: string): Promise<SessionUser> {
  const data = await request<{ user: SessionUser }>("/api/auth/username", {
    method: "POST",
    body: { username },
  });
  return data.user;
}

export async function signOut(): Promise<void> {
  await request<void>("/api/auth/signout", { method: "POST" });
}

export async function deleteAccount(): Promise<void> {
  await request<void>("/api/auth/account", { method: "DELETE" });
}

/** Short-lived, single-use credential for the WebTransport handshake. */
export async function getPlayTicket(lobbyId: string): Promise<string> {
  const data = await request<{ ticket: string }>("/api/play/ticket", {
    method: "POST",
    body: { lobbyId },
  });
  return data.ticket;
}

export interface LobbyInfo {
  id: string;
  name: string;
  players: number;
}

export async function getLobbies(): Promise<LobbyInfo[]> {
  return request<LobbyInfo[]>("/api/play/lobbies");
}

export interface FriendUser {
  id: string;
  username: string;
}

export interface Friend extends FriendUser {
  /** In the game world right now. */
  online: boolean;
  /** The lobby they are playing in, or null when offline. */
  lobby: { id: string; name: string } | null;
}

export interface FriendRequest {
  id: string;
  user: FriendUser;
  createdAt: string;
}

export interface FriendsPayload {
  friends: Friend[];
  incoming: FriendRequest[];
  outgoing: FriendRequest[];
}

export async function getFriends(): Promise<FriendsPayload> {
  return request<FriendsPayload>("/api/friends");
}

/** Resolves an exact username. Returns whether it auto-accepted a mutual request. */
export async function sendFriendRequest(
  username: string,
): Promise<{ autoAccepted: boolean }> {
  return request<{ autoAccepted: boolean }>("/api/friends/requests", {
    method: "POST",
    body: { username },
  });
}

export async function acceptFriendRequest(id: string): Promise<void> {
  await request<{ ok: boolean }>(
    `/api/friends/requests/${encodeURIComponent(id)}/accept`,
    { method: "POST" },
  );
}

/** Declines a request sent to you, or cancels one you sent. */
export async function deleteFriendRequest(id: string): Promise<void> {
  await request<void>(`/api/friends/requests/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function removeFriend(id: string): Promise<void> {
  await request<void>(`/api/friends/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export interface PartyInfo {
  id: string;
  leaderId: string;
  members: FriendUser[];
}
export interface PartyPayload {
  party: PartyInfo | null;
  invites: PartyInfo[];
}
export async function getParty(): Promise<PartyPayload> {
  return request<PartyPayload>("/api/party");
}

export async function invitePlayer(username: string): Promise<void> {
  await request("/api/party/invite", { method: "POST", body: { username } });
}

export async function acceptInvite(partyId: string): Promise<void> {
  await request("/api/party/accept", { method: "POST", body: { partyId } });
}

export async function declineInvite(partyId: string): Promise<void> {
  await request("/api/party/decline", { method: "POST", body: { partyId } });
}

export async function leaveParty(): Promise<void> {
  await request("/api/party/leave", { method: "POST" });
}

export async function kickMember(userId: string): Promise<void> {
  await request("/api/party/kick", { method: "POST", body: { userId } });
}
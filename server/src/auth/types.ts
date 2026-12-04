export interface UserRow {
  id: string;
  username: string | null;
  email: string;
  password_hash: string | null;
  google_sub: string | null;
  email_verified: boolean;
}

export interface AuthUser {
  id: string;
  username: string | null;
  email: string;
  passwordHash: string | null;
  googleSub: string | null;
  emailVerified: boolean;
}

/** The only user shape that ever leaves the server. */
export interface PublicUser {
  id: string;
  username: string | null;
  email: string;
  needsUsername: boolean;
}

export const USER_COLUMNS =
  "id, username, email, password_hash, google_sub, email_verified";

export function rowToAuthUser(row: UserRow): AuthUser {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    passwordHash: row.password_hash,
    googleSub: row.google_sub,
    emailVerified: row.email_verified,
  };
}

export function toPublicUser(user: AuthUser): PublicUser {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    needsUsername: user.username === null,
  };
}

-- Users.
--
-- Password accounts: username + password_hash.
-- Google accounts: google_sub + email, created with username NULL until the
-- user completes the in-app "choose a username" step.
CREATE TABLE users (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username       text,
  email          text NOT NULL,
  password_hash  text,
  google_sub     text UNIQUE,
  email_verified boolean NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),

  -- Every account must have at least one way to sign in.
  CONSTRAINT users_credential_present
    CHECK (password_hash IS NOT NULL OR google_sub IS NOT NULL),

  -- A row without a username is only valid while a Google user is choosing one.
  CONSTRAINT users_username_present
    CHECK (username IS NOT NULL OR google_sub IS NOT NULL),

  CONSTRAINT users_username_shape
    CHECK (
      username IS NULL
      OR (
        char_length(username) BETWEEN 3 AND 16
        AND username ~ '^[A-Za-z0-9_]+$'
      )
    ),

  -- Emails are normalised before insert.
  CONSTRAINT users_email_lowercase CHECK (email = lower(email))
);

-- Case-insensitive uniqueness without the citext extension.
CREATE UNIQUE INDEX users_username_lower_key ON users (lower(username));
CREATE UNIQUE INDEX users_email_lower_key ON users (lower(email));

-- Session store managed by connect-pg-simple.
CREATE TABLE "session" (
  sid    text PRIMARY KEY,
  sess   jsonb NOT NULL,
  expire timestamptz NOT NULL
);

CREATE INDEX session_expire_idx ON "session" (expire);

-- Short-lived, single-use credentials that authorise a WebTransport connection.
-- Only the SHA-256 of the raw token is stored.
CREATE TABLE play_tickets (
  token_hash text PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at    timestamptz
);

CREATE INDEX play_tickets_expires_idx ON play_tickets (expires_at);

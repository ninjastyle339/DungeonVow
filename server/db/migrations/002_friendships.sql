-- Friendships.
--
-- One row per pair, in either direction. A row is a request while it is
-- 'pending' and a friendship once it is 'accepted'. Declining, cancelling and
-- unfriending all remove the row, so there is no state to leak.
CREATE TABLE friendships (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  addressee_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status       text NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'accepted')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,

  CONSTRAINT friendships_not_self CHECK (requester_id <> addressee_id)
);

-- One row per unordered pair, so neither side can request the other twice and
-- a mutual request collides with the existing row instead of creating a second.
CREATE UNIQUE INDEX friendships_pair_key
  ON friendships (least(requester_id, addressee_id),
                  greatest(requester_id, addressee_id));

-- The pair key cannot serve single-column lookups; these can.
CREATE INDEX friendships_requester_idx ON friendships (requester_id);
CREATE INDEX friendships_addressee_idx ON friendships (addressee_id);

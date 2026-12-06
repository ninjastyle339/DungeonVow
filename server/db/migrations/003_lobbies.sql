-- Lobbies.
--
-- A play ticket now also names the lobby it admits the player to, so the game
-- server never trusts a lobby id sent by the browser. Tickets live for 60
-- seconds, so outstanding ones are dropped to let the column be NOT NULL.
DELETE FROM play_tickets;
ALTER TABLE play_tickets ADD COLUMN lobby_id text NOT NULL;

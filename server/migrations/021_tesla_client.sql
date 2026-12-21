-- Zmiana aplikacji w Tesla Developer (np. z prywatnej na firmową): tokeny należą do aplikacji, która je wydała,
-- więc zapamiętujemy jej Client ID i odświeżamy nim tokeny także po zmianie TESLA_CLIENT_ID.
ALTER TABLE tesla_accounts ADD COLUMN IF NOT EXISTS client_id text;

-- Tokeny poprzedniej aplikacji: potrzebne tylko do wyłączenia jej telemetrii w autach po ponownym połączeniu konta.
CREATE TABLE IF NOT EXISTS tesla_accounts_previous (
  user_id       int PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  client_id     text,
  access_token  text NOT NULL,
  refresh_token text NOT NULL,
  expires_at    timestamptz NOT NULL,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  vins_done     text[] NOT NULL DEFAULT '{}'   -- auta, w których stara telemetria jest już wyłączona
);

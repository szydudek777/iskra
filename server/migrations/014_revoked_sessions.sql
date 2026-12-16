-- Sesje zakończone przyciskiem „Wyloguj”: skopiowane wcześniej ciasteczko przestaje działać.
-- Wpis jest potrzebny tylko do daty wygaśnięcia ciasteczka; starsze są usuwane.
CREATE TABLE IF NOT EXISTS revoked_sessions (
  nonce text PRIMARY KEY,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS revoked_sessions_expires ON revoked_sessions (expires_at);

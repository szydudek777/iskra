-- 0.9.0: wielu użytkowników. Każdy ma własne konto Tesli, auta, miejsca, ustawienia i powiadomienia.
-- Pierwsze konto (administrator) zakłada serwer przy starcie i przypisuje mu wszystkie dotychczasowe dane.
CREATE TABLE IF NOT EXISTS users (
  id                   serial PRIMARY KEY,
  email                text NOT NULL,
  name                 text,
  password_hash        text NOT NULL,
  is_admin             boolean NOT NULL DEFAULT false,
  disabled             boolean NOT NULL DEFAULT false,
  must_change_password boolean NOT NULL DEFAULT false,
  session_epoch        int NOT NULL DEFAULT 0,      -- zwiększenie wylogowuje wszystkie sesje użytkownika
  created_at           timestamptz NOT NULL DEFAULT now(),
  last_login_at        timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email ON users (lower(email));

-- Tokeny OAuth Tesli: jeden zestaw na użytkownika (stara tabela tesla_tokens zostaje tylko do przeniesienia danych)
CREATE TABLE IF NOT EXISTS tesla_accounts (
  user_id       int PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  access_token  text NOT NULL,
  refresh_token text NOT NULL,
  expires_at    timestamptz NOT NULL,
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- Właściciel auta. Auto bez właściciela (np. telemetria przed połączeniem konta) nie jest nikomu pokazywane.
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS user_id int REFERENCES users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS vehicles_user ON vehicles (user_id);

ALTER TABLE places ADD COLUMN IF NOT EXISTS user_id int REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS user_id int REFERENCES users(id) ON DELETE CASCADE;

-- Ustawienia użytkownika (paliwo, powiadomienia); tabela settings zostaje na ustawienia całej aplikacji (np. klucze VAPID)
CREATE TABLE IF NOT EXISTS user_settings (
  user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key     text NOT NULL,
  value   jsonb NOT NULL,
  PRIMARY KEY (user_id, key)
);

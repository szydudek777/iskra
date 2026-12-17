-- Klucze publicznego API (/api/v1) dla integracji użytkowników.
-- Przechowujemy wyłącznie skrót SHA-256 klucza; pełny klucz użytkownik widzi tylko raz, przy tworzeniu.
CREATE TABLE IF NOT EXISTS api_keys (
  id           serial PRIMARY KEY,
  user_id      integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name         text NOT NULL,
  prefix       text NOT NULL,           -- początek klucza do rozpoznania na liście (np. evk_AbCd1234)
  key_hash     text NOT NULL UNIQUE,    -- SHA-256 (hex) pełnego klucza
  scopes       text[] NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz,             -- NULL = bez daty ważności
  last_used_at timestamptz,
  revoked_at   timestamptz
);
CREATE INDEX IF NOT EXISTS api_keys_user ON api_keys (user_id);

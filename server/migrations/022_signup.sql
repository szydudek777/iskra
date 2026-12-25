-- 0.42.0: samodzielna rejestracja i „Nie pamiętam hasła”: jednorazowe linki wysyłane mailem.
-- W bazie jest tylko skrót SHA-256 tokenu, więc z kopii bazy nie da się odtworzyć działającego linku.
CREATE TABLE IF NOT EXISTS account_links (
  token_hash        text PRIMARY KEY,
  kind              text NOT NULL CHECK (kind IN ('signup', 'reset')),
  email             text NOT NULL,                                   -- adres, na który poszedł link
  user_id           int REFERENCES users(id) ON DELETE CASCADE,      -- tylko reset; konto z rejestracji powstaje po kliknięciu
  terms_accepted_at timestamptz,                                     -- tylko rejestracja: kiedy zaakceptowano regulamin
  created_at        timestamptz NOT NULL DEFAULT now(),
  expires_at        timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS account_links_email ON account_links (email);
CREATE INDEX IF NOT EXISTS account_links_expires ON account_links (expires_at);

-- Konta założone samodzielnie: kiedy zaakceptowano regulamin i potwierdzono e-mail (konta od administratora: null)
ALTER TABLE users ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS self_signup boolean NOT NULL DEFAULT false;

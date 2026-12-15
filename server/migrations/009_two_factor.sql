-- 0.12.0: weryfikacja dwuetapowa (kody z aplikacji uwierzytelniającej + kody zapasowe)
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_secret text;            -- aktywny sekret (base32)
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_pending_secret text;    -- sekret w trakcie włączania, przed potwierdzeniem kodem
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_last_step bigint;       -- ostatni użyty krok czasu: ten sam kod nie zadziała drugi raz
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_backup_codes text[] NOT NULL DEFAULT '{}'; -- skróty SHA-256 niewykorzystanych kodów zapasowych

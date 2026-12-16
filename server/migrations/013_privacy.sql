-- 0.15.0: zgoda na zapis lokalizacji auta (RODO, umowa Tesla Fleet API §9.3.5).
-- NULL = jeszcze nie zapytano (Iskra pyta przy następnym logowaniu); do tego czasu lokalizacja nie jest zapisywana.
ALTER TABLE users ADD COLUMN IF NOT EXISTS location_consent boolean;
ALTER TABLE users ADD COLUMN IF NOT EXISTS location_consent_at timestamptz;

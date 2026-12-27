-- 0.60.0: konto firmy z rolami. Osoba z firmy ma własne logowanie i ogląda auta konta firmy (fleet_owner_id), sama aut nie ma.
ALTER TABLE users ADD COLUMN IF NOT EXISTS fleet_owner_id int REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS fleet_role text CHECK (fleet_role IN ('manager', 'viewer'));
ALTER TABLE users ADD CONSTRAINT users_fleet_member CHECK ((fleet_owner_id IS NULL) = (fleet_role IS NULL) AND fleet_owner_id <> id);
CREATE INDEX IF NOT EXISTS users_fleet_owner ON users (fleet_owner_id) WHERE fleet_owner_id IS NOT NULL;

-- Zaproszenie do firmy: jednorazowy link jak przy rejestracji. Konto powstaje dopiero po ustawieniu hasła.
ALTER TABLE account_links DROP CONSTRAINT IF EXISTS account_links_kind_check;
ALTER TABLE account_links ADD CONSTRAINT account_links_kind_check CHECK (kind IN ('signup', 'reset', 'invite'));
ALTER TABLE account_links ADD COLUMN IF NOT EXISTS fleet_owner_id int REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE account_links ADD COLUMN IF NOT EXISTS fleet_role text CHECK (fleet_role IN ('manager', 'viewer'));
ALTER TABLE account_links ADD CONSTRAINT account_links_invite CHECK ((kind = 'invite') = (fleet_owner_id IS NOT NULL AND fleet_role IS NOT NULL));

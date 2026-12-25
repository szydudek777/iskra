-- 0.46.0: import historii z innych aplikacji (Tessie). Każdy wczytany plik to jeden wpis;
-- cofnięcie importu usuwa wpis, a jego jazdy i ładowania znikają kaskadowo.
CREATE TABLE IF NOT EXISTS imports (
  id         bigserial PRIMARY KEY,
  user_id    int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vin        text NOT NULL REFERENCES vehicles(vin) ON DELETE CASCADE,
  source     text NOT NULL,            -- tessie
  kind       text NOT NULL,            -- drives | charges
  file_name  text,
  rows       int NOT NULL,             -- ile pozycji zapisano
  first_at   timestamptz,              -- początek najstarszej pozycji
  last_at    timestamptz,              -- początek najnowszej pozycji
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS imports_user ON imports (user_id, created_at DESC);

-- Skąd pochodzi rekord (NULL = zapisany przez Milevę) oraz adresy i etykieta z pliku
ALTER TABLE drives ADD COLUMN IF NOT EXISTS import_id bigint REFERENCES imports(id) ON DELETE CASCADE;
ALTER TABLE drives ADD COLUMN IF NOT EXISTS start_address text;
ALTER TABLE drives ADD COLUMN IF NOT EXISTS end_address text;
ALTER TABLE drives ADD COLUMN IF NOT EXISTS tag text;
ALTER TABLE charges ADD COLUMN IF NOT EXISTS import_id bigint REFERENCES imports(id) ON DELETE CASCADE;
ALTER TABLE charges ADD COLUMN IF NOT EXISTS address text;
CREATE INDEX IF NOT EXISTS drives_import ON drives (import_id) WHERE import_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS charges_import ON charges (import_id) WHERE import_id IS NOT NULL;

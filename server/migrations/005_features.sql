-- 0.8.0: sprawność ładowania, ręczny koszt, historia oprogramowania, powiadomienia push
ALTER TABLE charges ADD COLUMN IF NOT EXISTS start_energy_kwh real;   -- energia w baterii na starcie (EnergyRemaining)
ALTER TABLE charges ADD COLUMN IF NOT EXISTS end_energy_kwh real;     -- i na końcu: różnica = energia dodana do baterii
ALTER TABLE charges ADD COLUMN IF NOT EXISTS start_range_km real;
ALTER TABLE charges ADD COLUMN IF NOT EXISTS end_range_km real;
ALTER TABLE charges ADD COLUMN IF NOT EXISTS cost_manual boolean NOT NULL DEFAULT false;  -- koszt wpisany ręcznie, nie nadpisujemy

-- Wersje oprogramowania widziane w aucie (pierwsze pojawienie się = data aktualizacji)
CREATE TABLE IF NOT EXISTS software_versions (
  vin        text NOT NULL,
  version    text NOT NULL,
  first_seen timestamptz NOT NULL,
  PRIMARY KEY (vin, version)
);

-- Subskrypcje Web Push (przeglądarki/telefony, na które wysyłamy powiadomienia)
CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint   text PRIMARY KEY,
  keys       jsonb NOT NULL,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Wysłane powiadomienia (żeby nie powtarzać tego samego)
CREATE TABLE IF NOT EXISTS notifications_log (
  id      bigserial PRIMARY KEY,
  vin     text,
  kind    text NOT NULL,
  ref     text,
  title   text NOT NULL,
  body    text NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notifications_log_kind ON notifications_log (vin, kind, sent_at DESC);

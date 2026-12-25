-- Historia Superchargerów z konta Tesli (kwoty, energia, faktury). Pobierana tylko, gdy użytkownik dał osobną zgodę.
CREATE TABLE IF NOT EXISTS supercharger_sessions (
  id            bigserial PRIMARY KEY,
  vin           text NOT NULL REFERENCES vehicles(vin) ON DELETE CASCADE,
  session_id    text NOT NULL,               -- numer sesji w Tesli
  started_at    timestamptz NOT NULL,
  ended_at      timestamptz,
  site          text,                        -- nazwa miejsca (tylko przy zgodzie na lokalizację)
  country       text,
  currency      text,
  energy_kwh    double precision,
  charging_cost double precision,            -- za energię, w walucie sesji
  other_cost    double precision,            -- postój po ładowaniu, zatłoczenie, parking
  total_cost    double precision,            -- razem, w walucie sesji (null = Tesla nie podała opłat)
  pln_rate      double precision,            -- kurs NBP z dnia ładowania (1 dla PLN)
  cost_pln      double precision,
  fees          jsonb NOT NULL DEFAULT '[]',
  invoices      jsonb NOT NULL DEFAULT '[]', -- [{id, file_name}]
  charge_id     bigint REFERENCES charges(id) ON DELETE SET NULL,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (vin, session_id)
);
CREATE INDEX IF NOT EXISTS supercharger_sessions_vin_started ON supercharger_sessions (vin, started_at DESC);
CREATE INDEX IF NOT EXISTS supercharger_sessions_charge ON supercharger_sessions (charge_id);

ALTER TABLE tesla_accounts ADD COLUMN IF NOT EXISTS charging_checked_at timestamptz;  -- ostatnia próba pobrania historii
ALTER TABLE tesla_accounts ADD COLUMN IF NOT EXISTS charging_synced_at timestamptz;   -- ostatnie udane pobranie
ALTER TABLE tesla_accounts ADD COLUMN IF NOT EXISTS charging_error text;              -- 'scope' (brak zgody) albo 'tesla' (inny błąd)

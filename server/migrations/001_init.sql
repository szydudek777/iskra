-- Iskra: schemat początkowy
-- TimescaleDB jest opcjonalny (w Dockerze jest dostępny); bez niego działa zwykły Postgres
DO $$ BEGIN
  CREATE EXTENSION IF NOT EXISTS timescaledb;
EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'TimescaleDB niedostępny, używam zwykłej tabeli';
END $$;

CREATE TABLE IF NOT EXISTS settings (
  key   text PRIMARY KEY,
  value jsonb NOT NULL
);

-- Tokeny OAuth Tesli (jeden właściciel aplikacji)
CREATE TABLE IF NOT EXISTS tesla_tokens (
  id            int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  access_token  text NOT NULL,
  refresh_token text NOT NULL,
  expires_at    timestamptz NOT NULL,
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS vehicles (
  vin          text PRIMARY KEY,
  name         text,
  model        text,
  battery_kwh  real,           -- pojemność użytkowa, do szacowania zużycia
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- Ostatni znany stan auta (wszystkie pola telemetrii jako JSON)
CREATE TABLE IF NOT EXISTS vehicle_state (
  vin        text PRIMARY KEY REFERENCES vehicles(vin) ON DELETE CASCADE,
  state      jsonb NOT NULL DEFAULT '{}'::jsonb,
  online     boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Punkty GPS z danymi chwilowymi (hypertable TimescaleDB)
CREATE TABLE IF NOT EXISTS positions (
  vin          text NOT NULL,
  ts           timestamptz NOT NULL,
  lat          double precision NOT NULL,
  lon          double precision NOT NULL,
  speed_kmh    real,
  heading      real,
  odometer_km  double precision,
  soc          real,
  energy_kwh   real,           -- EnergyRemaining
  outside_temp real
);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'timescaledb') THEN
    PERFORM create_hypertable('positions', 'ts', if_not_exists => TRUE);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS positions_vin_ts ON positions (vin, ts DESC);

CREATE TABLE IF NOT EXISTS drives (
  id             bigserial PRIMARY KEY,
  vin            text NOT NULL REFERENCES vehicles(vin) ON DELETE CASCADE,
  started_at     timestamptz NOT NULL,
  ended_at       timestamptz,
  start_lat      double precision, start_lon double precision,
  end_lat        double precision, end_lon   double precision,
  start_odometer double precision, end_odometer double precision,
  start_soc      real, end_soc real,
  start_energy_kwh real, end_energy_kwh real,
  distance_km    real,
  energy_kwh     real,
  wh_per_km      real,
  avg_speed_kmh  real,
  max_speed_kmh  real,
  avg_outside_temp real,
  route_key      text           -- klucz trasy (start→cel) do grupowania powtarzalnych przejazdów
);
CREATE INDEX IF NOT EXISTS drives_vin_started ON drives (vin, started_at DESC);
CREATE INDEX IF NOT EXISTS drives_route_key ON drives (route_key);

CREATE TABLE IF NOT EXISTS charges (
  id             bigserial PRIMARY KEY,
  vin            text NOT NULL REFERENCES vehicles(vin) ON DELETE CASCADE,
  started_at     timestamptz NOT NULL,
  ended_at       timestamptz,
  lat            double precision, lon double precision,
  start_soc      real, end_soc real,
  energy_added_kwh real,
  max_power_kw   real,
  fast_charger   boolean,
  cost_pln       real
);
CREATE INDEX IF NOT EXISTS charges_vin_started ON charges (vin, started_at DESC);

-- Nazwane miejsca (dom, praca) z ceną prądu
CREATE TABLE IF NOT EXISTS places (
  id            serial PRIMARY KEY,
  name          text NOT NULL,
  lat           double precision NOT NULL,
  lon           double precision NOT NULL,
  radius_m      real NOT NULL DEFAULT 150,
  price_per_kwh real              -- zł/kWh przy ładowaniu w tym miejscu
);

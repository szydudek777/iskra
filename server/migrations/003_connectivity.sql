-- Zmiany połączenia auta z serwerem telemetrii (rozłączone ≈ auto śpi)
CREATE TABLE IF NOT EXISTS connectivity_events (
  vin    text NOT NULL,
  ts     timestamptz NOT NULL,
  online boolean NOT NULL
);
CREATE INDEX IF NOT EXISTS connectivity_events_vin_ts ON connectivity_events (vin, ts DESC);

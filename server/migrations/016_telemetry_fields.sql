-- Sygnały telemetrii na dzień, auto i pole (np. Location, Soc): do kosztu według rodzaju danych w panelu administratora.
CREATE TABLE IF NOT EXISTS telemetry_fields_daily (
  day     date NOT NULL,
  vin     text NOT NULL,
  field   text NOT NULL,
  user_id integer REFERENCES users(id) ON DELETE SET NULL,
  signals bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (day, vin, field)
);
CREATE INDEX IF NOT EXISTS telemetry_fields_daily_day ON telemetry_fields_daily (day);

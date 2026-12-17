-- Statystyki zapytań do Tesli (panel administratora).
-- Każde wywołanie Fleet API i odświeżenie tokenu: kto, kiedy, jaki adres i z jakim wynikiem.
-- Po usunięciu konta wpisy zostają (user_id = NULL), żeby sumy za okres się nie zmieniały.
CREATE TABLE IF NOT EXISTS api_calls (
  id          bigserial PRIMARY KEY,
  ts          timestamptz NOT NULL DEFAULT now(),
  user_id     integer REFERENCES users(id) ON DELETE SET NULL,
  kind        text NOT NULL,          -- data | command | wake | auth | partner
  method      text NOT NULL,
  endpoint    text NOT NULL,          -- adres bez parametrów, VIN zastąpiony przez {vin}
  status      integer,                -- kod HTTP; NULL = brak odpowiedzi (błąd sieci)
  duration_ms integer
);
CREATE INDEX IF NOT EXISTS api_calls_ts ON api_calls (ts);
CREATE INDEX IF NOT EXISTS api_calls_user_ts ON api_calls (user_id, ts);

-- Sygnały telemetrii (komunikaty z aut) zliczane dziennie dla każdego auta.
CREATE TABLE IF NOT EXISTS telemetry_daily (
  day     date NOT NULL,
  vin     text NOT NULL,
  user_id integer REFERENCES users(id) ON DELETE SET NULL,
  signals bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (day, vin)
);
CREATE INDEX IF NOT EXISTS telemetry_daily_user ON telemetry_daily (user_id, day);

-- 0.14.0: krzywa ładowania – gęste próbki w trakcie każdej sesji ładowania (co ok. 20 s)
CREATE TABLE IF NOT EXISTS charge_samples (
  charge_id       bigint NOT NULL REFERENCES charges(id) ON DELETE CASCADE,
  vin             text NOT NULL,
  ts              timestamptz NOT NULL,
  soc             real,
  power_kw        real,      -- moc ładowania wg auta (AC lub DC)
  charger_voltage real,      -- napięcie na wejściu ładowarki (AC)
  charger_amps    real,      -- prąd ładowania
  pack_voltage    real,
  pack_current    real,
  energy_kwh      real,      -- energia w baterii (EnergyRemaining)
  module_temp_min real,
  module_temp_max real,
  outside_temp    real
);
CREATE INDEX IF NOT EXISTS charge_samples_charge_ts ON charge_samples (charge_id, ts);

-- Historia stanu baterii (próbka co ~10 min, gdy auto wysyła dane)
CREATE TABLE IF NOT EXISTS battery_samples (
  vin                  text NOT NULL,
  ts                   timestamptz NOT NULL,
  soc                  real,
  energy_kwh           real,      -- EnergyRemaining
  nominal_full_kwh     real,      -- NominalFullPackEnergyKwh: pojemność przy 100% wg BMS
  ideal_range_km       real,
  module_temp_min      real,
  module_temp_max      real,
  brick_v_min          real,
  brick_v_max          real,
  brick_soc_min        real,
  pack_voltage         real,
  pack_current         real,
  heater_on            boolean,
  bms_state            text,
  lifetime_charged_kwh double precision,
  lifetime_dc_kwh      double precision,
  lifetime_regen_kwh   double precision,
  lifetime_used_kwh    double precision,
  odometer_km          double precision,
  outside_temp         real
);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'timescaledb') THEN
    PERFORM create_hypertable('battery_samples', 'ts', if_not_exists => TRUE);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS battery_samples_vin_ts ON battery_samples (vin, ts DESC);

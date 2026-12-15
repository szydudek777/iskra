-- 0.13.0: wygląd auta z konfiguratora Tesli (kolor, felgi, wersja)
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS option_codes jsonb;          -- [{code, name}] z Fleet API /dx/vehicles/options
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS vehicle_config jsonb;        -- zapas: vehicle_data?endpoints=vehicle_config
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS look_checked_at timestamptz; -- kiedy ostatnio pytaliśmy Teslę o wygląd

-- 0.11.1: licznik energii z ładowarki na starcie sesji (do wykrycia nieaktualnego licznika z poprzedniego ładowania)
ALTER TABLE charges ADD COLUMN IF NOT EXISTS start_counter_kwh real;

-- Naprawa starych ładowań, w których zapisał się licznik z poprzedniej sesji:
-- krótkie wpięcie, bateria praktycznie bez zmian, a "z sieci" kilka kWh.
UPDATE charges SET
  cost_pln = CASE WHEN cost_manual THEN cost_pln
                  WHEN energy_added_kwh > 0 THEN cost_pln * greatest(0, end_energy_kwh - start_energy_kwh) / energy_added_kwh
                  ELSE cost_pln END,
  energy_added_kwh = greatest(0, end_energy_kwh - start_energy_kwh)
WHERE ended_at IS NOT NULL AND start_energy_kwh IS NOT NULL AND end_energy_kwh IS NOT NULL
  AND energy_added_kwh > 1
  AND energy_added_kwh > 2 * greatest(0, end_energy_kwh - start_energy_kwh) + 1;

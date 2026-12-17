-- Szczegóły auta z Fleet API (gwarancja, serwis, specyfikacja, notatki z wydania, zapisany stan auta).
-- Jedna odpowiedź Tesli na auto i źródło; pobierana ponownie dopiero, gdy się zestarzeje (koszt zapytań).
CREATE TABLE IF NOT EXISTS vehicle_details_cache (
  vin        text NOT NULL REFERENCES vehicles(vin) ON DELETE CASCADE,
  source     text NOT NULL,            -- np. warranty, specs, service_history, visit:123
  data       jsonb,                    -- odpowiedź Tesli (null przy błędzie)
  ok         boolean NOT NULL DEFAULT false,
  error      text,
  key        text,                     -- np. wersja oprogramowania, dla której pobrano notatki
  fetched_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (vin, source)
);

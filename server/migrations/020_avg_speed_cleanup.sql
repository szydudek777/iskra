-- Średnia prędkość bez sensu (jazda zapisana z czasem poniżej minuty albo wynik powyżej 250 km/h) zostaje ukryta.
-- Przykład: jazda 7,7 km z czasem 0 min dawała 31 602 km/h.
UPDATE drives SET avg_speed_kmh = NULL
WHERE avg_speed_kmh IS NOT NULL
  AND (avg_speed_kmh > 250 OR (ended_at IS NOT NULL AND ended_at - started_at < interval '1 minute'));

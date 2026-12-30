-- 0.66.0: osoba z firmy może widzieć całą flotę (NULL, także auta dodane później) albo tylko wskazane auta.
-- Lista jest ograniczeniem, a nie nadaniem: auto spoza floty firmy pozostaje niewidoczne, choćby na niej było.
ALTER TABLE users ADD COLUMN IF NOT EXISTS fleet_vins text[];
ALTER TABLE account_links ADD COLUMN IF NOT EXISTS fleet_vins text[];

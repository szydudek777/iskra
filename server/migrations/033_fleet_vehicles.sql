-- 0.62.0: które auta konta należą do floty. Pozostałe widzi tylko właściciel konta, a panel i raporty ich nie liczą.
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS in_fleet boolean NOT NULL DEFAULT true;

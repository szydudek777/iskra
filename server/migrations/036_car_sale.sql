-- 0.65.0: sprzedaż auta. Historia sprzedanego auta zostaje u sprzedającego pod identyfikatorem „VIN~xxxxxx”, a sam VIN jest wolny dla nowego właściciela.
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS sold_at timestamptz;           -- kiedy oznaczono auto jako sprzedane; null = auto nadal na koncie
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS sold_auto boolean NOT NULL DEFAULT false;  -- true = oznaczone automatycznie, gdy auto dodał nowy właściciel
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS missing_seen_at timestamptz;   -- pierwszy raz zabrakło auta na liście Tesli (czeka na potwierdzenie)
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS missing_since timestamptz;     -- potwierdzone: Tesla nie pokazuje auta na koncie, nie zapisujemy jego danych
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS sale_mail_at timestamptz;      -- kiedy napisaliśmy o tym do właściciela
ALTER TABLE tesla_accounts ADD COLUMN IF NOT EXISTS cars_checked_at timestamptz;  -- ostatnie porównanie aut z listą Tesli

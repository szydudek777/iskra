-- 0.53.0: okres próbny. Startuje przy pierwszym połączeniu konta Tesli i trwa jeszcze 14 dni.
ALTER TABLE users ADD COLUMN IF NOT EXISTS trial_last_day date;                              -- ostatni dzień okresu próbnego (czas polski); null = jeszcze nie ruszył
ALTER TABLE users ADD COLUMN IF NOT EXISTS trial_exempt boolean NOT NULL DEFAULT false;      -- konto bez limitu czasu
ALTER TABLE users ADD COLUMN IF NOT EXISTS trial_mail3_for date;                             -- dla jakiego końca poszło przypomnienie „3 dni” (po przedłużeniu pójdzie nowe)
ALTER TABLE users ADD COLUMN IF NOT EXISTS trial_mail1_for date;
ALTER TABLE users ADD COLUMN IF NOT EXISTS lang text;                                        -- język interfejsu, do maili

-- Wstrzymanie zbierania danych po okresie próbnym: historia zostaje, a auta przestają wysyłać telemetrię
ALTER TABLE users ADD COLUMN IF NOT EXISTS paused boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS pause_changed_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS pause_pending boolean NOT NULL DEFAULT false;     -- telemetrię w autach trzeba jeszcze wyłączyć albo włączyć
ALTER TABLE users ADD COLUMN IF NOT EXISTS paused_vins text[] NOT NULL DEFAULT '{}';         -- auta, w których po wznowieniu włączamy ją ponownie

-- Konta sprzed tej wersji zostają bez limitu
UPDATE users SET trial_exempt = true;

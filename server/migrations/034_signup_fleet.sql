-- 0.63.0: wybór „Dla firmy” przy rejestracji. Konto z tego linku ma od razu wersję dla firm.
ALTER TABLE account_links ADD COLUMN IF NOT EXISTS fleet boolean NOT NULL DEFAULT false;

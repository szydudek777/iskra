-- Wybrane zdjęcie auta na Panelu (NULL = automatycznie po modelu i roczniku z VIN)
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS look text;

-- 0.13.1: czy pokazywać wizualizację z Tesli. Wybrane wcześniej zdjęcie (look) zostaje jako zapas.
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS tesla_image boolean NOT NULL DEFAULT true;

-- 0.9.2: pusta nazwa auta (np. z Tesli bez nadanej nazwy) = brak nazwy, żeby aplikacja pokazała model
UPDATE vehicles SET name = NULL WHERE name IS NOT NULL AND trim(name) = '';

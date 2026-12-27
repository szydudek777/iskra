-- 0.59.0: wersja dla firm. Panel floty widzą tylko konta, którym włączy go administrator.
ALTER TABLE users ADD COLUMN IF NOT EXISTS fleet boolean NOT NULL DEFAULT false;

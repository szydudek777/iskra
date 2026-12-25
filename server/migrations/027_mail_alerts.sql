-- 0.52.0: powiadomienia mailowe o aucie. Dziennik powiadomień jest też kolejką wysyłki,
-- więc chwilowa awaria poczty niczego nie gubi, a to samo zdarzenie nie idzie dwa razy.
ALTER TABLE notifications_log ADD COLUMN IF NOT EXISTS channel text NOT NULL DEFAULT 'push';   -- push | mail
ALTER TABLE notifications_log ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'sent';     -- pending | sent | failed
ALTER TABLE notifications_log ADD COLUMN IF NOT EXISTS attempts int NOT NULL DEFAULT 0;
ALTER TABLE notifications_log ADD COLUMN IF NOT EXISTS user_id int REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE notifications_log ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
CREATE UNIQUE INDEX IF NOT EXISTS notifications_log_mail ON notifications_log (user_id, vin, kind, ref) WHERE channel = 'mail';
CREATE INDEX IF NOT EXISTS notifications_log_pending ON notifications_log (created_at) WHERE status = 'pending';

-- 0.64.0: mail do nowego użytkownika z linkiem do ustawienia pierwszego hasła (konto zakłada administrator)
ALTER TABLE account_links DROP CONSTRAINT IF EXISTS account_links_kind_check;
ALTER TABLE account_links ADD CONSTRAINT account_links_kind_check CHECK (kind IN ('signup', 'reset', 'invite', 'welcome'));

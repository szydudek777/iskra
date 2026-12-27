-- 0.61.0: połączenie z firmowym kontem Tesli (Third-Party Business Token). Kod zgody zastępuje refresh token, którego Tesla tu nie daje.
ALTER TABLE tesla_accounts ADD COLUMN IF NOT EXISTS business_code text;              -- zaszyfrowany kod zgody; null = zwykłe logowanie do Tesli
ALTER TABLE tesla_accounts ADD COLUMN IF NOT EXISTS business_failed_at timestamptz;  -- Tesla odrzuciła kod przy odnawianiu dostępu

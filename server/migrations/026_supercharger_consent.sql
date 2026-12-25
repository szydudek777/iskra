-- 0.51.1: historię Superchargerów pobieramy tylko po kliknięciu „Połącz historię Superchargerów”.
-- Sam zakres w tokenie nie wystarcza: starsze połączenia mogły go dostać bez tej prośby.
ALTER TABLE tesla_accounts ADD COLUMN IF NOT EXISTS charging_consent_at timestamptz;

-- Kto zalogował się do Tesli już po wprowadzeniu tej funkcji i ma pobraną historię, ten ją włączył
UPDATE tesla_accounts a SET charging_consent_at = a.charging_synced_at
WHERE a.charging_synced_at IS NOT NULL AND EXISTS (
  SELECT 1 FROM api_calls c WHERE c.user_id = a.user_id AND c.endpoint = 'token:authorization_code' AND c.status = 200
    AND c.ts >= (SELECT applied_at FROM schema_migrations WHERE name = '025_superchargers.sql'));

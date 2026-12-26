-- 0.54.0: abonament. Dostęp opłacamy za miesiąc z góry (Przelewy24 albo przelew na konto firmy); płatność nie odnawia się sama.
ALTER TABLE users ADD COLUMN IF NOT EXISTS paid_until date;          -- ostatni dzień opłaconego (lub darmowego z kuponu) dostępu, czas polski; null = nic nie opłacono
ALTER TABLE users ADD COLUMN IF NOT EXISTS paid_mail3_for date;      -- dla jakiego końca poszło przypomnienie „3 dni”
ALTER TABLE users ADD COLUMN IF NOT EXISTS paid_mail1_for date;

ALTER TABLE users ADD COLUMN IF NOT EXISTS grace_until date;         -- po zamówieniu z przelewem: do kiedy zbieramy dane bez wpłaty; null = zapas niewykorzystany (wpłata go odnawia)

CREATE TABLE IF NOT EXISTS coupons (
  id          bigserial PRIMARY KEY,
  code        text NOT NULL UNIQUE,                                  -- wielkimi literami
  kind        text NOT NULL CHECK (kind IN ('percent', 'free')),     -- percent = taniej przez N opłaconych miesięcy, free = N miesięcy bez płatności
  percent     int CHECK (percent BETWEEN 1 AND 90),
  months      int NOT NULL CHECK (months BETWEEN 1 AND 12),
  valid_to    date NOT NULL,                                         -- ostatni dzień, w którym można wpisać kod
  max_uses    int NOT NULL CHECK (max_uses > 0),
  uses        int NOT NULL DEFAULT 0,                                -- licznik zostaje także po usunięciu konta
  active      boolean NOT NULL DEFAULT true,
  note        text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'percent') = (percent IS NOT NULL))
);

-- Jeden kupon na konto
CREATE TABLE IF NOT EXISTS coupon_uses (
  user_id     int PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  coupon_id   bigint NOT NULL REFERENCES coupons(id),
  months_left int NOT NULL,                                          -- ile płatności z rabatem jeszcze zostało (0 dla darmowych miesięcy)
  used_at     timestamptz NOT NULL DEFAULT now()
);

-- Darmowe miesiące: raz na auto, także po przeniesieniu auta na inne konto
CREATE TABLE IF NOT EXISTS coupon_free_cars (
  vin         text PRIMARY KEY,
  user_id     int NOT NULL REFERENCES users(id) ON DELETE CASCADE
);

-- Zamówienia. Opłacone zostają po usunięciu konta (dokumenty sprzedaży), nieopłacone kasujemy razem z nim.
CREATE TABLE IF NOT EXISTS orders (
  id            bigserial PRIMARY KEY,
  user_id       int REFERENCES users(id) ON DELETE SET NULL,
  session_id    text NOT NULL UNIQUE,                                -- nasz numer transakcji (dla Przelewy24)
  status        text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'failed', 'cancelled', 'paid', 'refunded')),
  method        text NOT NULL DEFAULT 'p24' CHECK (method IN ('p24', 'transfer')),
  transfer_account text,                                             -- numer konta pokazany klientowi przy tym zamówieniu
  test          boolean NOT NULL,                                    -- płatność w trybie testowym (sandbox)
  email         text NOT NULL,
  cars          int NOT NULL,
  list_grosz    int NOT NULL,                                        -- cena brutto przed rabatem
  amount_grosz  int NOT NULL,                                        -- kwota brutto do zapłaty
  coupon_id     bigint REFERENCES coupons(id),
  period_from   date,                                                -- ustalane w chwili zapłaty
  period_to     date,
  p24_order_id  bigint,
  invoice_nip   text,
  invoice_name  text,
  invoice_address text,
  consent_at    timestamptz NOT NULL DEFAULT now(),                  -- akceptacja regulaminu i żądanie rozpoczęcia usługi przed upływem 14 dni
  created_at    timestamptz NOT NULL DEFAULT now(),
  paid_at       timestamptz,
  refunded_at   timestamptz
);
CREATE INDEX IF NOT EXISTS orders_user ON orders (user_id, created_at DESC);

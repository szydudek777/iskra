-- Średnie miesięczne ceny paliw w krajach UE (Biuletyn Naftowy Komisji Europejskiej, ceny z podatkami).
-- Zapisujemy tylko zakończone miesiące i nigdy ich nie nadpisujemy: historia liczy się po cenach z danego miesiąca.
CREATE TABLE IF NOT EXISTS fuel_prices (
  country          text NOT NULL,          -- kod kraju z biuletynu (PL, DE, ...; EU = średnia UE)
  month            text NOT NULL,          -- YYYY-MM
  fuel             text NOT NULL,          -- petrol (benzyna 95) albo diesel
  price_eur_per_l  double precision NOT NULL,
  price_pln_per_l  double precision NOT NULL,
  eur_pln          double precision NOT NULL, -- średni kurs EUR/PLN z biuletynu w tym miesiącu
  weeks            integer NOT NULL,       -- z ilu notowań tygodniowych policzono średnią
  fetched_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (country, fuel, month)
);

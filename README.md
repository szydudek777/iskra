# Iskra ⚡

Własna aplikacja webowa do danych z Tesli: stan auta na żywo, historia jazd i ładowań, zużycie energii, koszty i analiza tras.
Dane pochodzą z oficjalnego **Tesla Fleet API** i **Fleet Telemetry**. Auto samo wysyła dane na Twój serwer, nie odpytujemy go co chwilę, więc nie budzimy go i koszty są minimalne.

## Co potrafi (v1)

- **Panel auta**: bateria, zasięg, prędkość, bieg, ładowanie, temperatura, zamki i lokalizacja na mapie, odświeżane na żywo.
- **Jazdy**: wykrywane automatycznie (bieg D/R/N → P). Dla każdej pokazuje dystans, czas, zużycie Wh/km, prędkość średnią i maksymalną, zużycie baterii oraz trasę na mapie.
- **Analiza tras**:
  - trasa pokolorowana zużyciem na kolejnych kilometrach i wykres Wh/km po kilometrach,
  - najczęstsze trasy (np. Dom → Praca) z porównaniem przejazdów: średni i najlepszy czas, najlepsze i najgorsze zużycie,
  - porównanie bieżącego przejazdu ze średnią dla tej trasy,
  - wpływ prędkości i temperatury zewnętrznej na zużycie.
- **Bateria**: pojemność przy 100% i degradacja, zasięg przy 100%, temperatura modułów, balans ogniw (rozrzut napięć), stan BMS, napięcie, prąd i moc pakietu, grzałka, udział ładowania DC, pełne cykle i odzysk z rekuperacji (tylko gdy auto go wysyła). Do tego wykresy historii.
- **Wiele aut**: auto wybierasz w menu, a wszystkie zakładki pokazują dane wybranego auta.
- **Interfejs** dopasowany do komputera, tabletu i telefonu. Możesz go dodać do ekranu głównego jak aplikację.
- **Ładowania**: energia, moc maksymalna, czas i koszt w zł (cena zależy od miejsca: dom, praca albo domyślna AC/DC).
- **Podsumowanie 30 dni**: km, Wh/km, kWh, zł i zł/100 km.
- **Porównanie z paliwem**: ile kosztowałby ten sam dystans autem spalinowym (cena paliwa i spalanie w Ustawieniach).
- **Jazdy**: filtry, sortowanie i rekordy (m.in. najdłuższy odcinek bez ładowania).
- **Ładowania**: sprawność (energia z sieci a w baterii), dodany zasięg i ręczna zmiana kosztu sesji.
- **Panel**: mapa zasięgu, ciśnienie w oponach i wersja oprogramowania z oczekującą aktualizacją.
- **Prognoza baterii**: ile lat i kilometrów zostało do 1500 cykli.
- **Aktywność**: oś czasu i wykresy baterii dla dowolnego okresu; **Oprogramowanie**: historia aktualizacji.
- **Powiadomienia mailowe**: auto stoi otwarte, niska bateria, koniec ładowania, nowa aktualizacja. Każdy włącza je w Ustawieniach; wymagają podłączonej poczty (`SMTP_*`).
- **Powiadomienia push** (Web Push): wyłączone i ukryte od 0.41.0 (`NOTIFICATIONS_ENABLED`).
- **Publiczne API (v1)** dla integracji: klucze API w Ustawieniach, dokumentacja pod `/api/docs` (po zalogowaniu), OpenAPI pod `/api/v1/openapi.json` (po zalogowaniu albo z kluczem API) (więcej w [docs/api.md](docs/api.md)).

Komendy (zamek, klimatyzacja, ładowanie) są planowane na v2. Proxy do ich podpisywania jest już w zestawie.

## Architektura

```
Auto ──mTLS:4443──▶ fleet-telemetry ──MQTT──▶ app (Node/Fastify) ──▶ PostgreSQL + TimescaleDB
                                                 ▲
Przeglądarka ──HTTPS:443──▶ Caddy ───────────────┘   (Caddy: certyfikat Let's Encrypt, klucz publiczny Tesli)
app ──▶ tesla-proxy (vehicle-command) ──▶ Fleet API   (podpisana konfiguracja telemetrii, komendy w v2)
```

| Katalog | Zawartość |
|---|---|
| `server/` | backend TypeScript: OAuth Tesli, odbiór telemetrii, wykrywanie jazd i ładowań, API |
| `web/` | frontend React (PWA, działa też na telefonie) |
| `deploy/` | konfiguracja Caddy, Mosquitto i fleet-telemetry |
| `scripts/setup.sh` | generuje klucze i konfigurację |

## Wdrożenie na VPS krok po kroku

Szczegółowa instrukcja przygotowania serwera (SSH, firewall, Docker, domena, kopie zapasowe): [docs/serwer.md](docs/serwer.md).

Potrzebujesz VPS z Linuksem, Dockerem (z `docker compose`) i domeny (subdomeny), np. `tesla.twojadomena.pl`.

1. **DNS**: ustaw rekord A domeny na IP VPS-a. Na firewallu otwórz porty **80, 443 i 4443**.
2. **Kod i konfiguracja**:
   ```bash
   git clone git@github.com:szydudek777/iskra.git && cd iskra
   cp .env.example .env && nano .env      # DOMAIN, ACME_EMAIL, hasła (TESLA_* uzupełnisz w kroku 4)
   ./scripts/setup.sh
   ```
3. **Start**: `docker compose up -d --build`. Sprawdź, czy działa:
   `https://TWOJA_DOMENA/.well-known/appspecific/com.tesla.3p.public-key.pem` powinien zwracać klucz publiczny, a `https://TWOJA_DOMENA` ekran logowania.
4. **Aplikacja w Tesla Developer** ([developer.tesla.com](https://developer.tesla.com)): utwórz aplikację.
   - *Allowed Origin*: `https://TWOJA_DOMENA`
   - *Redirect URI*: `https://TWOJA_DOMENA/auth/tesla/callback`
   - *Scopes*: Vehicle Information, Vehicle Location, Vehicle Commands, Vehicle Charging Management
   - Client ID i Client Secret wpisz do `.env` (`TESLA_CLIENT_ID`, `TESLA_CLIENT_SECRET`), potem `docker compose up -d`.
5. **Rejestracja w regionie EU** (jednorazowo):
   ```bash
   docker compose exec app node dist/tools/registerPartner.js
   ```
6. **Połączenie konta**: zaloguj się w aplikacji → *Ustawienia* → *Połącz z Teslą*. Hasło do konta Tesli wpisujesz wyłącznie na stronie Tesli.
7. **Wirtualny klucz**: na telefonie z aplikacją Tesla otwórz `https://tesla.com/_ak/TWOJA_DOMENA` i zatwierdź dodanie klucza w aucie.
8. **Włączenie telemetrii**:
   ```bash
   docker compose exec app node dist/tools/configureTelemetry.js
   ```
   Po kilku minutach od obudzenia auta dane zaczną spływać. Podgląd: `docker compose logs -f telemetry app`.
9. W *Ustawieniach* dodaj miejsca (Dom, Praca) z ceną prądu i wpisz pojemność baterii.

**Odnawianie certyfikatu**: Caddy odnawia certyfikat sam, ale fleet-telemetry wczytuje go przy starcie. Dodaj do crona:
`0 4 * * 1 cd /ścieżka/iskra && docker compose restart telemetry`.

## Wersje i historia zmian

Każda zmiana trafia do [CHANGELOG.md](CHANGELOG.md) (pełna historia, w aplikacji widzi ją administrator), a zmiany widoczne dla użytkowników także do [CHANGELOG.users.md](CHANGELOG.users.md), jako nowa wersja (np. 0.5.0 dla nowej funkcji, 0.5.1 dla poprawki). Numer wersji jest w `web/package.json` i `server/package.json`, a w aplikacji widać go w menu i w zakładce „Co nowego” (Ustawienia → Wersja aplikacji). Wydania są oznaczane tagami Git `vX.Y.Z`.

## Koszty Fleet API

Od 2025 roku Tesla nalicza opłaty za użycie API, ale daje 10 USD miesięcznie zniżki dla indywidualnych twórców. Telemetria kosztuje ok. 0,0067 USD za godzinę na auto ([cennik](https://developer.tesla.com/docs/fleet-api/billing-and-limits)), więc jedno auto powinno się zmieścić w tej zniżce. Interwały pól ustawisz w `server/src/tools/configureTelemetry.ts`: rzadsze odczyty oznaczają niższy koszt.

## Rozwój lokalnie (bez auta)

Potrzebny jest PostgreSQL (TimescaleDB opcjonalnie) i broker MQTT (np. `mosquitto`).

```bash
cd server && npm i
export DATABASE_URL=postgres://iskra:iskra@localhost:5432/iskra APP_PASSWORD=test SESSION_SECRET=dev MQTT_URL=mqtt://localhost:1883
npm run dev                         # API na :3000
npm run simulate -- TESTVIN 20      # symulowany przejazd po Warszawie i ładowanie (20× szybciej)
npm test                            # testy izolacji kont: TEST_DATABASE_URL=postgres://…/iskra_test npm test (czyści tę bazę)

cd ../web && npm i && npm run dev   # frontend na :5173 (proxy do API)
```

Logujesz się loginem `admin` i hasłem z `APP_PASSWORD` (konto administratora powstaje przy pierwszym starcie). Dane zapisują się tylko dla aut na koncie połączonym z Teslą, więc przed symulacją dodaj auto i puste połączenie: `INSERT INTO vehicles (vin, user_id) VALUES ('TESTVIN', 1); INSERT INTO tesla_accounts (user_id, access_token, refresh_token, expires_at) VALUES (1, '', '', now());`.

Przy przyspieszonej symulacji czas jazdy jest skrócony, więc średnia prędkość wychodzi nierealnie wysoka. To oczekiwane.

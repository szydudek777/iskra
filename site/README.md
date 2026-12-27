# Strona produktu Mileva (mileva-app.com)

Statyczna strona w [Astro](https://astro.build), osobna od aplikacji. Projekt: wariant „Zorza”, teksty według dokumentu „Mileva – Lean Canvas i plan przekazu”.

- `/` po polsku, `/en/` po angielsku (przełącznik PL/EN w nagłówku).
- `/regulamin/`, `/polityka-prywatnosci/`, `/en/terms/`, `/en/privacy/`: regulamin i polityka prywatności. Treść jest w `src/legal/`, osobno po polsku i po angielsku. Każdą zmianę wprowadź w obu językach i popraw datę obowiązywania (na końcu dokumentu i `legalDate` w `src/i18n/`).
- `/dane-spolki/`, `/en/company-details/`: pełne dane spółki, do których prowadzi link w stopce. Dane są w `COMPANY` w `src/lib/config.ts` oraz w `court` i `capital` w `src/i18n/`; te same dane są w tekstach w `src/legal/`.
- Fonty są w paczce strony (Fontsource), bez Google Fonts. Google Analytics (`GA_ID` w `src/lib/config.ts`) ładuje się dopiero po zgodzie: `src/components/Consent.astro` i `public/zgoda.js`. Domeny Google w CSP są w `deploy/caddy/Caddyfile` i `public/_headers`.

## Praca lokalnie

```bash
cd site
npm install
npm run dev      # http://localhost:4321
npm run build    # gotowa strona w site/dist/
```

Wymaga Node 22.23 lub nowszego.

## Gdzie co jest

| Plik | Co zawiera |
|---|---|
| `src/i18n/pl.ts`, `src/i18n/en.ts` | Wszystkie teksty strony. |
| `src/lib/pricing.ts` | **Kwoty cennika** dla kalkulatora, FAQ, llms.txt i danych strukturalnych. Te same kwoty są w §5 regulaminu (PL i EN): zmieniaj je razem. |
| `src/lib/config.ts` | Adres aplikacji (`app.mileva-app.com`), dokumentacji API i e-mail kontaktowy. |
| `src/lib/brand.ts` | Kształty logo, kopia `web/src/components/brand.ts`. |
| `src/pages/poradnik/`, `src/lib/guides.ts` | Poradnik (tylko po polsku): artykuły i ich lista (menu, mapa witryny, llms.txt). |
| `src/lib/charging.ts` | Ceny prądu i paliwa z datami i źródłami do poradnika o kosztach. **Odśwież raz w miesiącu.** |
| `public/koszt.js` | Kalkulator kosztu ładowania w poradniku. |
| `src/components/Home.astro` | Strona główna (wspólna dla PL i EN). |
| `src/styles/global.css` | Wygląd. |
| `public/img/` | Zrzuty ekranu. Do podmiany na zrzuty z danych demo przed startem. |
| `public/calc.js` | Kalkulator ceny za liczbę aut według progów z `src/lib/pricing.ts`. |
| `public/_headers` | Nagłówki bezpieczeństwa (CSP, HSTS) dla Cloudflare Pages. Na VPS te same nagłówki ustawia Caddy (`deploy/caddy/Caddyfile`). |

## Wdrożenie na VPS (obecny sposób)

Stronę serwuje ten sam Caddy co aplikację, z osobnej domeny. Aplikacja i telemetria działają bez zmian.

1. DNS u rejestratora: rekordy A dla `mileva-app.com` i `www.mileva-app.com` na IP serwera.
2. Na serwerze w `.env`: `SITE_DOMAINS=mileva-app.com, www.mileva-app.com`.
3. Zbudowanie strony do `data/site` (Node w kontenerze, na serwerze nic nie trzeba instalować):
   `docker compose --profile site run --rm site`
4. Przeładowanie Caddy z nową konfiguracją: `docker compose up -d caddy`. Certyfikaty Let's Encrypt dla obu domen pobierają się same.

Każda zmiana strony po `git pull`: tylko krok 3 (Caddy serwuje nowe pliki od razu).

## Wdrożenie (Cloudflare Pages, alternatywa)

1. Cloudflare → Workers & Pages → Create → Pages → połącz repozytorium `szydudek777/iskra`.
2. Ustawienia buildu: katalog główny `site`, polecenie `npm run build`, katalog wyjściowy `dist`, zmienna `NODE_VERSION=22.23`.
3. Custom domain: `mileva-app.com` (i `www.mileva-app.com` z przekierowaniem).
4. Aplikacja zostaje na serwerze VPS pod `app.mileva-app.com`: rekord A w DNS na IP serwera i nowa domena w Caddy.

Uwaga: domena aplikacji (`app.mileva-app.com`) jest zarejestrowana w Tesli (klucz publiczny, klucz wirtualny w autach). Jej zmiana wymaga nowej rejestracji i ponownego dodania klucza w każdym aucie (zob. `docs/serwer.md`). Telemetria aut nadal idzie przez `tesla.ddk-software.com`, więc ta domena też musi działać.

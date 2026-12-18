# Strona produktu Mileva (mileva-app.com)

Statyczna strona w [Astro](https://astro.build), osobna od aplikacji. Projekt: wariant „Zorza”, teksty według dokumentu „Mileva – Lean Canvas i plan przekazu”.

- `/` po polsku, `/en/` po angielsku (przełącznik PL/EN w nagłówku).
- `/regulamin/`, `/polityka-prywatnosci/`, `/en/terms/`, `/en/privacy/`: na razie zapowiedzi, pełne teksty dojdą przed startem sprzedaży.
- Fonty są w paczce strony (Fontsource), bez Google Fonts. Strona nie ma analityki ani ciasteczek.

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
| `src/i18n/pl.ts`, `src/i18n/en.ts` | Wszystkie teksty strony. Kwoty w cenniku to placeholdery `[XX,XX]` i `[YY,YY]`. |
| `src/lib/config.ts` | Adres aplikacji (`app.mileva-app.com`), dokumentacji API i e-mail kontaktowy. |
| `src/lib/brand.ts` | Kształty logo, kopia `web/src/components/brand.ts`. |
| `src/components/Home.astro` | Strona główna (wspólna dla PL i EN). |
| `src/styles/global.css` | Wygląd. |
| `public/img/` | Zrzuty ekranu. Do podmiany na zrzuty z danych demo przed startem. |
| `public/calc.js` | Kalkulator ceny za liczbę aut. Gdy kwoty będą liczbami (np. `19,90`), sam policzy sumę. |
| `public/_headers` | Nagłówki bezpieczeństwa (CSP, HSTS) dla Cloudflare Pages. |

## Wdrożenie (Cloudflare Pages)

1. Cloudflare → Workers & Pages → Create → Pages → połącz repozytorium `szydudek777/iskra`.
2. Ustawienia buildu: katalog główny `site`, polecenie `npm run build`, katalog wyjściowy `dist`, zmienna `NODE_VERSION=22.23`.
3. Custom domain: `mileva-app.com` (i `www.mileva-app.com` z przekierowaniem).
4. Aplikacja zostaje na serwerze VPS pod `app.mileva-app.com`: rekord A w DNS na IP serwera i nowa domena w Caddy.

Uwaga: domena aplikacji jest zarejestrowana w Tesli (klucz publiczny, klucz wirtualny w autach, telemetria). Przeniesienie aplikacji z `tesla.ddk-software.com` na `app.mileva-app.com` wymaga ponownej rejestracji domeny w Tesli i ponownego dodania klucza w każdym aucie, więc najlepiej zrobić to przed pierwszymi klientami.

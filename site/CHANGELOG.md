# Historia zmian strony produktu

Strona ma własną numerację wersji, niezależną od aplikacji.

## 0.3.1 (19 grudnia 2026)

### Poprawki
- Makieta Panelu: w kafelku „Ostatnia jazda” jest szkic trasy zamiast pustego pola.
- Telefon obok makiety nie jest ucinany przy węższych oknach (ok. 1024 px).

## 0.3.0 (19 grudnia 2026)

### Nowe
- W nagłówku strony zamiast starych zrzutów ekranu jest makieta Panelu aplikacji z autem takim, jakie aplikacja pokazuje z konfiguratora Tesli: na komputerze Model Y Performance (Quicksilver), na telefonie Model 3 Performance (Ultra Red). Makieta jest po polsku i angielsku i ostra na każdym ekranie; na telefonie widać wersję telefoniczną aplikacji.

### Poprawki
- Obrazek do udostępniania linku (og:image) z nowej makiety, bez zdjęcia auta z Wikimedia Commons.
- Przyciski „Zaloguj się”, „Wypróbuj” i link do dokumentacji API prowadzą tymczasowo do aplikacji pod tesla.ddk-software.com (adres app.mileva-app.com jeszcze nie działa).
- Fonty nie są już wklejane do CSS jako data: URL, więc zabezpieczenia strony (CSP) ich nie blokują.

## 0.2.0 (19 grudnia 2026)

### Nowe
- Sekcja „Bezpieczeństwo”: wyróżniony kafel „Tylko odczyt. Żadnych komend do auta.” Mileva nie prosi o uprawnienia do sterowania Teslą, więc nie otworzy drzwi, nie uruchomi ładowania ani klimatyzacji i nie wybudzi auta. Wersja angielska też.

### Uwagi
- Wdrażać razem z aplikacją 0.34.2, od której logowanie do Tesli nie prosi o uprawnienia do komend.

## 0.1.1 (18 grudnia 2026)

### Poprawki
- FAQ „Gdzie są moje dane?”: dopisane, że dane kasujemy od razu po usunięciu konta, a z kopii zapasowych znikają najpóźniej po 14 dniach.

## 0.1.0 (18 grudnia 2026)

### Nowe
- Pierwsza wersja strony mileva-app.com w Astro: wariant „Zorza”, teksty według Lean Canvas.
- Strona główna po polsku i angielsku: hasło, problemy, trzy filary (historia, koszty, bateria), bezpieczeństwo danych w UE, trzy kroki na start, API, cennik z kalkulatorem liczby aut, FAQ.
- Zapowiedzi regulaminu i polityki prywatności, strona 404.
- Fonty w paczce strony, bez Google Fonts, bez analityki i ciasteczek. Nagłówki bezpieczeństwa dla Cloudflare Pages.
- Wdrożenie na VPS: blok strony w Caddy (domeny z `SITE_DOMAINS`, przekierowanie z www, te same nagłówki bezpieczeństwa) i budowanie w kontenerze `docker compose --profile site run --rm site`.

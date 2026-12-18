# Historia zmian strony produktu

Strona ma własną numerację wersji, niezależną od aplikacji.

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

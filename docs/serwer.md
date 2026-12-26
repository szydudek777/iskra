# Przygotowanie VPS pod Iskrę (Ubuntu 24.04 LTS)

Instrukcja krok po kroku, od pierwszego logowania do działającej aplikacji. Zajmie ok. 30–45 minut.
Polecenia oznaczone **[komputer]** wpisujesz na swoim komputerze, a **[VPS]** na serwerze.

> Hasła, klucze i sekrety wpisujesz tylko na serwerze lub u dostawcy. Nigdzie ich nie wklejaj, także na czacie z Claude.
> Gdy coś nie zadziała, wklej na czacie samą treść błędu (bez haseł).

## 0. Co przygotować

- IP serwera i dane pierwszego logowania od dostawcy VPS (root + hasło albo klucz SSH),
- domenę lub subdomenę, np. `tesla.twojadomena.pl`,
- konto GitHub z dostępem do repo `szydudek777/iskra`.

## 1. Klucz SSH na Twoim komputerze

Jeśli nie masz jeszcze klucza **[komputer]** (Windows: PowerShell, macOS/Linux: Terminal):

```bash
ssh-keygen -t ed25519 -C "iskra-vps"
```

Wciśnij Enter przy pytaniu o ścieżkę. Hasło do klucza jest zalecane. Klucz publiczny znajdziesz w `~/.ssh/id_ed25519.pub`.

Wgraj go na serwer jako root **[komputer]**:

```bash
ssh-copy-id root@IP_SERWERA
```

Na Windowsie, gdzie nie ma `ssh-copy-id`:

```powershell
type $env:USERPROFILE\.ssh\id_ed25519.pub | ssh root@IP_SERWERA "mkdir -p ~/.ssh && cat >> ~/.ssh/authorized_keys"
```

Sprawdź, czy `ssh root@IP_SERWERA` loguje bez hasła do serwera. Jeśli dostawca pozwala dodać klucz w panelu przy tworzeniu VPS, ten krok możesz pominąć.

## 2. Skrypt startowy serwera

Repo jest prywatne, więc skrypt najprościej przenieść metodą kopiuj-wklej:
1. Otwórz na GitHubie plik [scripts/vps-bootstrap.sh](https://github.com/szydudek777/iskra/blob/main/scripts/vps-bootstrap.sh) i kliknij *Copy raw file*.
2. **[VPS]** jako root: `nano /root/vps-bootstrap.sh`, wklej treść, zapisz (Ctrl+O, Enter) i wyjdź (Ctrl+X).

Uruchom **[VPS]** (`szymon` to przykładowa nazwa użytkownika):

```bash
bash /root/vps-bootstrap.sh szymon
```

Skrypt:
- aktualizuje system i włącza automatyczne poprawki bezpieczeństwa,
- ustawia strefę czasową i dodaje swap, gdy RAM < 4 GB,
- tworzy użytkownika z `sudo` (poprosi o hasło do sudo) i kopiuje mu Twój klucz SSH,
- instaluje Docker i Docker Compose z oficjalnego repozytorium,
- włącza firewall (otwarte tylko 22, 80, 443 i 4443) oraz fail2ban,
- wyłącza logowanie roota i logowanie hasłem przez SSH, ale tylko wtedy, gdy klucz działa.

**Nie zamykaj okna z rootem.** W nowym oknie **[komputer]** sprawdź:

```bash
ssh szymon@IP_SERWERA
docker run --rm hello-world
```

Jeśli oba polecenia działają, możesz zamknąć sesję roota. Od teraz loguj się jako `szymon`.

> Docker sam otwiera porty kontenerów, z pominięciem ufw. W `docker-compose.yml` wystawione są tylko 80, 443 i 4443 (oraz 8443, gdy działa `telemetry-app`), a baza i MQTT nie są dostępne z zewnątrz. Nie dodawaj innych `ports:` bez potrzeby.

## 3. Domena

U operatora domeny dodaj rekord **A**: `tesla` (lub inna subdomena) → IP serwera. Po kilku minutach sprawdź **[VPS]**:

```bash
getent hosts tesla.twojadomena.pl     # powinno pokazać IP serwera
```

Certyfikat HTTPS (Let's Encrypt) Caddy pobierze sam przy pierwszym starcie, ale tylko gdy domena już wskazuje na serwer.

## 4. Dostęp serwera do repo (deploy key)

**[VPS]** jako `szymon`:

```bash
ssh-keygen -t ed25519 -C "iskra-deploy" -f ~/.ssh/iskra_deploy -N ""
cat ~/.ssh/iskra_deploy.pub
```

Skopiuj wypisaną linię (to klucz **publiczny**, można go pokazać) i dodaj na GitHubie: repo `iskra` → *Settings* → *Deploy keys* → *Add deploy key*. Zostaw „Allow write access” odznaczone.

```bash
cat >> ~/.ssh/config <<'CFG'
Host github-iskra
  HostName github.com
  User git
  IdentityFile ~/.ssh/iskra_deploy
CFG
git clone github-iskra:szydudek777/iskra.git ~/iskra
cd ~/iskra
```

## 5. Konfiguracja i pierwsze uruchomienie

```bash
cp .env.example .env
openssl rand -hex 32        # uruchom 2×: jeden wynik do SESSION_SECRET, drugi do POSTGRES_PASSWORD
nano .env
```

W `.env` ustaw `DOMAIN`, `ACME_EMAIL`, `ADMIN_EMAIL` i `APP_PASSWORD` (login i hasło pierwszego konta administratora), `SESSION_SECRET` i `POSTGRES_PASSWORD`.
Pola `TESLA_CLIENT_ID` i `TESLA_CLIENT_SECRET` zostaw na razie puste. Potem:

```bash
chmod 600 .env
./scripts/setup.sh
docker compose up -d --build
docker compose ps            # wszystkie usługi powinny mieć status "running"
```

Sprawdź w przeglądarce:
- `https://TWOJA_DOMENA`: powinien pokazać się ekran logowania Iskry,
- `https://TWOJA_DOMENA/.well-known/appspecific/com.tesla.3p.public-key.pem`: powinien pokazać się klucz publiczny.

Kontener `telemetry` może się restartować, dopóki Caddy nie pobierze certyfikatu (ok. minuty). Podgląd: `docker compose logs -f caddy telemetry`.

## 6. Zadania okresowe (cron)

```bash
crontab -e
```

Dopisz (zmień `szymon`, jeśli masz inną nazwę użytkownika):

```
# kopia bazy codziennie 3:30
30 3 * * * /home/szymon/iskra/scripts/backup.sh >> /home/szymon/iskra/backups/backup.log 2>&1
# fleet-telemetry wczytuje odnowiony certyfikat po restarcie
0 4 * * 1 cd /home/szymon/iskra && docker compose restart telemetry
```

Kopie trafiają do `~/iskra/backups` (14 ostatnich). Raz na jakiś czas warto je skopiować poza serwer, np. **[komputer]** `scp szymon@IP:iskra/backups/*.gz .`.

## 6a. Mapa (Protomaps)

Podkład mapy to dwa pliki w `data/maps/` na serwerze (dane OpenStreetMap w stylu Protomaps):

- `mileva-swiat.pmtiles`: przegląd całego świata, tylko małe zbliżenia. Dzięki niemu oddalona mapa jest pełna także na szerokim ekranie. Gdy go nie ma, mapa działa, ale poza wybranym obszarem jest pusta.
- `mileva.pmtiles`: wszystkie szczegóły wybranego obszaru (domyślnie Polska).

Caddy serwuje je pod `/maps/`, więc przeglądarka nie łączy się z żadnym zewnętrznym serwerem map. Bez tych plików trasy i pozycja auta nadal się rysują, ale na pustym tle.

```bash
./scripts/maps.sh --dry-run    # pokaże rozmiar plików i wolne miejsce, niczego nie pobiera
./scripts/maps.sh              # pobiera mapę (przegląd świata i Polska z marginesem, ok. kilka GB)
MAP_ONLY=swiat ./scripts/maps.sh   # tylko przegląd świata, bez pobierania szczegółów od nowa
```

Inny obszar: `MAP_BBOX=sasiedzi ./scripts/maps.sh` (Polska i kraje sąsiednie) albo `MAP_BBOX=europa`, lub własny prostokąt `MAP_BBOX="lon1,lat1,lon2,lat2"`. `MAP_MAXZOOM=14` zmniejsza plik mniej więcej o połowę kosztem szczegółów ulic. Nowy plik zastępuje stary dopiero po pełnym pobraniu, więc nie trzeba restartować kontenerów.

Odświeżanie danych raz w miesiącu (crontab):

```
0 4 1 * * /home/szymon/iskra/scripts/maps.sh >> /home/szymon/iskra/data/maps/maps.log 2>&1
```

## 7. Tesla

Dalej przejdź do README, od kroku 4: konto i aplikacja na developer.tesla.com, rejestracja w regionie EU, połączenie konta, wirtualny klucz i włączenie telemetrii.

## Poczta (rejestracja i „Nie pamiętam hasła”)

Bez poczty obie funkcje są ukryte, a konta zakłada się jak dotąd w panelu administratora.

Wysyłamy przez ZeptoMail (Zoho). Skrzynka contact@mileva-app.com działa niezależnie od niego.

Tą samą pocztą idą zgłoszenia z formularza „Poproś o dostęp” na stronie produktu (`/dostep/`, `/en/access/`), na contact@mileva-app.com. Strona jest statyczna, więc Caddy przekazuje do aplikacji jedną trasę: `POST /api/access-request` (blok `SITE_DOMAINS` w `deploy/caddy/Caddyfile`).

1. W ZeptoMail dodaj domenę i w DNS wpisz podane rekordy: DKIM (TXT) i CNAME dla zwrotów. SPF nie zmieniaj, ZeptoMail go nie wymaga. Śledzenie kliknięć zostaw wyłączone, bo podmienia linki w mailach.
2. **[VPS]** Uruchom `./scripts/poczta.sh`. Skrypt pyta o serwer, login i hasło SMTP (hasła nie widać na ekranie), wysyła próbny mail i dopiero po potwierdzeniu, że dotarł, zapisuje `SMTP_*` w `.env` i uruchamia aplikację ponownie. Przy błędzie `.env` zostaje bez zmian.
3. Kolejny próbny mail (nie zakłada konta, link w nim nie działa):
   `docker compose exec app node dist/tools/testMail.js twoj@adres.pl`

Przy innej usłudze sprawdź, czy wymaga wpisu w SPF. Dopisz go do istniejącego rekordu, nie twórz drugiego.

„Nie pamiętam hasła” działa od razu po ustawieniu poczty. Rejestrację włącza administrator: *Użytkownicy → Konta → Rejestracja*. Zanim ją otworzysz:

- firmowe konto Tesli i docelowy adres aplikacji (inaczej klienci będą musieli łączyć Teslę ponownie),
- limit opłat w Tesla Developer z zapasem: po jego przekroczeniu Tesla usuwa konfigurację telemetrii z aut i sama jej nie przywraca,
- §3 regulaminu i polityka prywatności (`site/src/legal/`): samodzielne zakładanie konta i dostawca poczty,
- strona produktu: `accessUrl` w `site/src/lib/config.ts` na `${APP_URL}/signup` i teksty przycisków,
- film „Pierwsze kroki”: bez fragmentów o haśle startowym.

## Płatności

Klienci widzą abonament dopiero po włączeniu go w *Użytkownicy → Abonament*. Mogą płacić zwykłym przelewem, przez Przelewy24 albo na oba sposoby.

### Przelew na konto firmy

Wpisz numer konta w *Użytkownicy → Abonament → Konto firmy do przelewów*. Zamówienie klienta pojawi się niżej z napisem „czeka na przelew”. Gdy wpłata dotrze (tytuł „Mileva zamówienie” i numer), sprawdź kwotę i kliknij „Oznacz jako opłacone”.

### Przelewy24

1. Test: załóż konto na https://sandbox.przelewy24.pl/panel/rejestracja.php (osobne od prawdziwego). **[VPS]** Wpisz do `.env` `P24_MERCHANT_ID`, `P24_CRC`, `P24_API_KEY` (klucz do raportów) i `P24_MODE=test`, potem uruchom aplikację ponownie (zob. „Aktualizacja aplikacji”).
2. Na koncie administratora otwórz *menu konta → Abonament* i zapłać na niby. Po powrocie ekran ma pokazać „płatność dotarła”. Potem w *Użytkownicy → Abonament* pojawi się zamówienie z napisem „testowe”. Zobaczysz je tylko Ty: w trybie testowym klienci nie mogą płacić.
3. Zanim włączysz prawdziwe płatności: umowa z Przelewy24 i zweryfikowana strona, nowy regulamin i cennik na stronie produktu, ustalone faktury i kasa fiskalna.
4. Wpisz dane prawdziwego konta i `P24_MODE=live`, uruchom aplikację ponownie, włącz *Użytkownicy → Abonament → Klienci widzą abonament i kupony*. Zrób jedną prawdziwą płatność na zwykłym koncie i zwróć ją w panelu Przelewy24.

Przelewy24 wysyła potwierdzenia na `https://<adres aplikacji>/api/p24/status`, więc ten adres musi być dostępny z internetu. Zwrot robi się w panelu Przelewy24, a w Milevie oznacza się go przy zamówieniu, żeby skrócić dostęp.

## Nowy adres aplikacji i nowa aplikacja w Tesla Developer

Tesla wymaga, żeby auta wysyłały dane na domenę zarejestrowaną dla aplikacji („hostname domain does not match with partner account”). Dlatego nowa domena dostaje drugi odbiornik telemetrii (`telemetry-app`, port 8443), a stary pod `DOMAIN` działa dla aut, które nie są jeszcze przełączone. Stara domena musi do tego czasu wskazywać na serwer.

1. Rekord A nowej domeny → IP serwera.
2. Wdróż wersję 0.36.0 lub nowszą **ze starym** `TESLA_CLIENT_ID` (zapisuje, która aplikacja wydała obecne tokeny).
3. Nowa aplikacja potrzebuje własnej pary kluczy (z kluczem poprzedniej Tesla odmawia: „Public key hash has already been taken”). Starej pary w `keys/` nie ruszaj:

   ```bash
   mkdir -p keys/app
   openssl ecparam -name prime256v1 -genkey -noout -out keys/app/private-key.pem
   openssl ec -in keys/app/private-key.pem -pubout -out keys/app/public-key.pem
   chmod 755 keys/app && chmod 644 keys/app/*.pem
   ```
4. W `.env` ustaw `APP_DOMAIN` na nową domenę oraz `TESLA_KEY_DIR=./keys/app` i uruchom samo Caddy: `docker compose up -d --no-deps caddy`. Sprawdź `https://NOWA_DOMENA/.well-known/appspecific/com.tesla.3p.public-key.pem`: ma być nowy klucz, a pod starą domeną nadal stary.
5. W `.env` ustaw `TESLA_KEY_DOMAIN` na nową domenę oraz `TESLA_CLIENT_ID` i `TESLA_CLIENT_SECRET` nowej aplikacji. Zarejestruj ją, zanim przełączysz działającą aplikację:
   `docker compose run --rm --no-deps app node dist/tools/registerPartner.js`
6. Włącz drugi odbiornik telemetrii (certyfikat ma już Caddy z kroku 4). W `.env` ustaw `TELEMETRY_HOSTNAME` na nową domenę, `TELEMETRY_PORT=8443` i `COMPOSE_PROFILES=telemetry-app`, potem:

   ```bash
   ./scripts/setup.sh                          # tworzy data/telemetry/config-app.json, kluczy nie zmienia
   docker compose up -d --no-deps telemetry-app
   ```
   Dopisz `telemetry-app` do cotygodniowego restartu w cronie: `docker compose restart telemetry telemetry-app`.
7. Dopiero gdy rejestracja się uda: `docker compose up -d` (odtwarza aplikację i `tesla-proxy`, które od tej chwili podpisuje nowym kluczem).
8. Każdy użytkownik: *Ustawienia* → *Połącz ponownie*, potem przy każdym aucie *Dodaj klucz* i *Włącz telemetrię*. Stara telemetria wyłącza się wtedy sama.

Starej aplikacji w Tesla Developer nie usuwaj, dopóki wszyscy nie połączą się ponownie.

## Aktualizacja aplikacji

```bash
cd ~/iskra && git pull && docker compose up -d --build
```

## Gdy coś nie działa

| Objaw | Sprawdź |
|---|---|
| Brak HTTPS / błąd certyfikatu | czy domena wskazuje na IP (`getent hosts`), czy porty 80/443 są otwarte, `docker compose logs caddy` |
| Telemetria się restartuje | `docker compose logs telemetry`: zwykle brak certyfikatu w `data/caddy/...` (poczekaj na Caddy) |
| Brak danych z auta | `docker compose logs app telemetry`, czy wirtualny klucz jest dodany, czy auto ma internet |
| Nie mogę się zalogować przez SSH | zaloguj się przez konsolę w panelu dostawcy VPS i sprawdź `/etc/ssh/sshd_config.d/01-iskra.conf` |

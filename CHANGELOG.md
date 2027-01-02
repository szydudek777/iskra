# Historia zmian

Wszystkie istotne zmiany w aplikacji Mileva (wcześniej EVoke i Iskra). Wersje według zasady: większa zmiana funkcji podnosi drugą cyfrę (0.5.0), drobna poprawka trzecią (0.5.1).

## [0.66.1] - 2027-01-02

### Poprawki
- Wszystkie kwoty w aplikacji mają grosze: Panel, listy i podsumowania jazd i ładowań, tabele i karty w Analizie, szczegóły auta oraz dymki na wykresach.
- Oszczędność to dokładnie różnica kwot widocznych na ekranie (paliwo minus prąd). Wcześniej każda kwota była osobno zaokrąglana do złotych, więc 20 zł minus 5 zł dawało na ekranie 16 zł.
- Wykresy jazd i ładowań: na wąskich słupkach wartości stoją jedna pod drugą nad całą parą, zamiast nachodzić na siebie. Wartość, która zaszłaby na sąsiedni dzień, jest tylko w dymku. Kwoty nad słupkami mają grosze, jeśli się mieszczą; na ciasnym wykresie cały pokazuje pełne złote.
- „zł” nie przenosi się już samo do następnej linii.

### Uwagi
- Tylko frontend (`web/src/components/BarLabels.tsx`). Bez migracji, nowych zmiennych i zmian w publicznym API.

## [0.66.0] - 2026-12-30

### Nowe
- Flota: każdej osobie z dostępem (Podgląd i Manager) możesz pokazać całą flotę albo tylko wybrane auta. Wybór jest przy zaproszeniu, a później pod „Zmień” przy osobie i działa od razu.
- Osoba z wybranymi autami widzi tylko je na wszystkich ekranach. Sumy, porównania i raporty PDF i CSV liczą się dla niej tylko z tych aut.

### Uwagi
- Osoby, które już mają dostęp, dalej widzą całą flotę. Auto dodane później widzi tylko ta osoba, która ma całą flotę.
- Migracja 037 (`fleet_vins` w `users` i `account_links`). Bez nowych zmiennych i zmian w publicznym API: klucz API ma tylko konto firmy.

## [0.65.2] - 2026-12-29

### Poprawki
- Start na iPhonie: poświata w tle, blask na ekranie logowania i cień auta nie używają już filtrów rozmycia. W logach telefon pobierał kod w ułamku sekundy, a potem stał 7-14 s. Pasuje to do znanego błędu iOS 26.2 i nowszych, w którym duże rozmycie wstrzymuje całą stronę (bugs.webkit.org 228312). Tło „Zorza” wygląda tak samo, bo te same plamy rysują teraz gradienty.

### Uwagi
- Tylko wygląd (`web/src/styles.css`). Bez migracji, nowych zmiennych i zmian w publicznym API. Caddy nie wymaga restartu.

## [0.65.1] - 2026-12-29

### Poprawki
- Start aplikacji: zamiast pustego granatowego ekranu od razu widać logo i tło. Są w samej stronie, więc nie czekają na pobranie kodu aplikacji.
- Kod Panelu pobiera się równolegle ze sprawdzeniem logowania, a nie dopiero po nim.

### Administrator
- Caddy nie ogłasza już HTTP/3. Port 443/udp nie był wystawiony, więc przeglądarka mogła próbować połączenia, które nie miało prawa się udać, i czekać, zanim wróci do zwykłego. Nagłówek `Alt-Svc: clear` każe przeglądarkom zapomnieć wcześniejsze ogłoszenie. Dotyczy aplikacji i strony produktu.

### Uwagi
- Po wdrożeniu trzeba zrestartować Caddy (`docker compose restart caddy`), bo zmienił się `deploy/caddy/Caddyfile`. Bez migracji, nowych zmiennych i zmian w publicznym API.

## [0.65.0] - 2026-12-28

### Nowe
- „Sprzedałem auto” przy aucie w Ustawieniach: auto przestaje wysyłać dane, znika z ceny abonamentu i zwalnia się dla nowego właściciela. Historia zostaje u sprzedającego (albo znika, jeśli tak wybierze), a pomyłkę można cofnąć, dopóki Tesla pokazuje auto na koncie.
- Raz na dobę Mileva sprawdza, czy auto jest jeszcze na koncie Tesli. Gdy zabraknie go w dwóch kolejnych sprawdzeniach (drugie po ok. godzinie), przestaje zapisywać jego dane, pokazuje to na Panelu i w Ustawieniach i pisze maila do właściciela. Gdy auto wróci, włącza dane ponownie.
- Nowy właściciel dodaje auto w Milevie z pustą historią. Auto przechodzi do niego tylko wtedy, gdy Tesla nie pokazuje go już u poprzedniego użytkownika; gdy nie da się tego sprawdzić (konto odłączone albo cofnięty dostęp), musi być właścicielem auta w Tesli, a nie osobą z udostępnionym dostępem.
- Pojedyncze auto można usunąć z historią bez ruszania pozostałych.

### Poprawki
- Po „Odłącz” Mileva nie zapisuje już żadnych danych aut, także wtedy, gdy Tesla nie wyłączyła ich wysyłania. Wcześniej mogły dalej spływać do historii.
- Okres próbny rusza dopiero, gdy na koncie jest choć jedno auto. Wcześniej ruszał też wtedy, gdy auto było zajęte przez inne konto.
- Lista aut z Tesli obejmuje więcej niż 100 aut.

### Administrator
- Wyłączanie telemetrii: gdy token użytkownika już nie wystarcza (np. po sprzedaży auta), Mileva robi to tokenem partnera.
- Lista użytkowników pokazuje przy autach „sprzedane” i „nie ma na koncie Tesli”.
- Sprawdzanie aut to jedno płatne zapytanie do Tesli na konto dziennie (ok. 0,002 USD).

### Uwagi
- Publiczne API: nowe pola `sold_at` i `missing_since` w `/api/v1/vehicles` i `/api/v1/vehicles/{vin}`. Sprzedane auto ma `vin` w postaci `VIN~xxxxxx`. Nowych tras nie ma.
- Migracja 036 (kolumny w `vehicles` i `tesla_accounts`). Bez nowych zmiennych.
- Pierwsze sprawdzenie aut rusza ok. minuty po starcie. Konto połączone z innym kontem Tesli niż to, na którym są auta, po ok. godzinie przestanie zapisywać ich dane, a właściciel dostanie maila.

## [0.64.0] - 2026-12-28

### Administrator
- Po założeniu konta przycisk „Wyślij mail do użytkownika” wysyła nowej osobie login i link, którym sama ustawi hasło. Link działa raz, przez 7 dni. Hasła startowego w mailu nie ma, a po ustawieniu własnego przestaje działać.
- Mail jest w języku, w którym administrator ma włączony panel. „Kopiuj wiadomość dla użytkownika” działa jak dotąd.
- Ten sam przycisk jest po „Nowe hasło”, dopóki użytkownik ani razu się nie zalogował. Tak wyślesz mail jeszcze raz.

### Uwagi
- Przycisk widać tylko, gdy na serwerze jest ustawiona poczta. Migracja 035 (nowy rodzaj linku `welcome` w `account_links`). Bez nowych zmiennych i zmian w publicznym API.

## [0.63.1] - 2026-12-27

Cotygodniowy audyt bezpieczeństwa (zmiany od 0.53.1 oraz logowanie i sesje).

### Poprawki
- Logowanie: wejście na własne konto nie zeruje już licznika pomyłek przy innych kontach. Wcześniej ktoś z kontem w Milevie mógł z jednego adresu zgadywać cudze hasła bez blokady po 5 próbach; działał tylko limit 30 prób na konto.
- Włączanie weryfikacji dwuetapowej: najwyżej 10 prób kodu w 15 minut.
- Zaproszenia do firmy: jeden adres dostanie najwyżej 3 na godzinę, licząc wszystkie firmy razem.
- Abonament: kilka zamówień z przelewem wysłanych w tej samej chwili zakłada jedno zamówienie, a nie kilka.
- „Nie pamiętam hasła”: ustawienie nowego hasła linkiem z maila unieważnia też wszystkie klucze API konta. Mówi o tym ekran nowego hasła, mail i dokumentacja API. Zmiana hasła w Ustawieniach kluczy nie rusza.
- Zniekształcone ciasteczko sesji oznacza brak logowania, a nie błąd serwera 500.

### Administrator
- Kopie zapasowe: `scripts/backup.sh` trzyma wszystkie kopie z ostatnich 13 dni zamiast 14 ostatnich plików. Kopie robione przy wdrożeniach wypychały codzienne, więc historia sięgała ok. 2 dni. Żadna kopia nadal nie leży dłużej niż 14 dni.
- Przerwana kopia nie zostawia już pliku, który wygląda na poprawny.

### Uwagi
- Fastify 5.12.10 (poprawka bezpieczeństwa HTTP/2, którego aplikacja nie używa). Bez migracji, nowych zmiennych i nowych tras czy pól publicznego API.

## [0.63.0] - 2026-12-27

### Nowe
- Wersja dla firm: w tabeli „Auta” na ekranie „Flota” każde auto ma miniaturkę po lewej stronie, taką jak na Panelu, z kolorem i felgami z Tesli. Zdjęć tu nie pokazujemy: gdy Tesla nie podała jeszcze wyglądu auta, jest ikona.
- Wersja dla firm: kolumny „Koniec gwarancji” (podstawowa, na całe auto) i „Gwarancja baterii i napędu” z datą i limitem przebiegu. Wygasłą wyróżniamy kolorem, także gdy skończyła się przez przebieg. Po obu kolumnach można sortować.

### Administrator
- Przy zakładaniu konta wybiera się „Dla siebie lub małej firmy” albo „Dla firmy (flota aut)”. Konto dla firmy ma od razu zakładkę „Flota”, o ile włączony jest przełącznik „Flota (wersja dla firm)”.
- Mail z prośbą o dostęp ze strony podaje, dla kogo ma być konto, a przy firmie ma dopisek „(firma)” w temacie.
- Rejestracja zadaje to samo pytanie, gdy włączone są „Flota (wersja dla firm)” i „Użytkownicy sami włączają flotę”. Bez nich każde nowe konto jest zwykłe.

### Uwagi
- Gwarancję pobieramy z Tesli najwyżej raz na 7 dni dla auta (0,002 USD), wspólnie ze „Szczegółami auta”. Przy pierwszym otwarciu dużej floty część dat może się pojawić dopiero po odświeżeniu.
- Raporty PDF i CSV bez zmian. Migracja 034 (`account_links.fleet`). Bez nowych zmiennych.
- Publiczne API: `GET /api/v1/fleet` ma nowe pola aut `warranty_expires_on`, `warranty_expires_km` i `warranty_expired` oraz te same z przedrostkiem `battery_` dla baterii i napędu (zakres `vehicles:read`). Miniaturek API nie podaje.

## [0.62.0] - 2026-12-27

### Nowe
- Wersja dla firm: użytkownik sam włącza flotę w Ustawieniach („Zarządzam flotą”), jeśli administrator na to pozwoli. Auta, które ma już na koncie, są w niej od razu.
- Wersja dla firm: na ekranie „Flota” wybiera się auta należące do floty. Odznaczone znikają z panelu, raportów i widoku osób z firmy, ale zostają na koncie.
- Wersja dla firm: mapa „Gdzie stoją auta” na ekranie „Flota” i kolumna „Pozycja” z nazwą miejsca. Auto w trasie pokazujemy bez położenia. Rola „Podgląd” pozycji nie widzi, a raporty PDF i CSV nadal jej nie zawierają.
- Wersja dla firm: osobny cennik w „Abonamencie”. 1–3 auta: 29,90 zł netto za auto miesięcznie, 4–10 aut: 26,90 zł, od 11 aut: 24,90 zł. Stawka dotyczy wszystkich aut na koncie. Ekran pokazuje kwotę netto i brutto, a zamówienie wymaga danych do faktury.

### Administrator
- Nowy przełącznik „Użytkownicy sami włączają flotę” (Ustawienia → Administracja), domyślnie wyłączony.
- Cennik dla firm obowiązuje konta z flotą, gdy włączony jest przełącznik „Flota (wersja dla firm)”. Bez niego te konta mają zwykły cennik.

### Uwagi
- Rabat z kuponu liczymy od kwoty netto, a VAT od kwoty po rabacie. Kwoty w zamówieniach pozostają brutto.
- Regulamin opisuje na razie tylko ceny dla osób prywatnych. Warunki dla firm trzeba dopisać przed sprzedażą firmom.
- Osoby z firmy nie mają już dostępu do listy miejsc konta (`/api/places`): żaden ich ekran jej nie używa.
- Migracja 033 (`vehicles.in_fleet`). Bez nowych zmiennych. Publiczne API: `GET /api/v1/fleet` obejmuje tylko auta wybrane do floty i ma nowe pola aut: `moving` (zakres `vehicles:read`) oraz `parked_location` (zakresy `vehicles:read` i `location:read`).

## [0.61.0] - 2026-12-27

### Administrator
- Połączenie z firmowym kontem Tesli: przy koncie z flotą przycisk „Tesla firmowa” przyjmuje kod zgody z Tesla for Business (Account → Consent Management). Auta firmy pojawiają się na koncie bez logowania klienta do Tesli.
- Gdy Tesla przestanie przyjmować kod, lista kont pokaże „potrzebny nowy kod zgody”.

### Uwagi
- Napisane według dokumentacji Tesli i sprawdzone na podstawionych odpowiedziach, **nie na prawdziwym koncie firmowym**. Dokumentacja nie mówi, jak długo działa kod zgody i czy można go użyć ponownie do odnowienia dostępu. Pierwszą firmę trzeba obserwować co najmniej dobę.
- Kod zgody jest w bazie zaszyfrowany, tak jak tokeny.
- Migracja 032 (`tesla_accounts.business_code`, `business_failed_at`). Bez nowych zmiennych. Publiczne API bez zmian.

## [0.60.0] - 2026-12-27

### Nowe
- Wersja dla firm: osoby z firmy mają własne logowanie. Konto firmy zaprasza je mailem na ekranie „Flota” (link na 7 dni, do 20 osób), zmienia im rolę i odbiera dostęp.
- Rola „Podgląd”: tylko panel floty i raporty, bez tras, lokalizacji i pojedynczych aut. Rola „Manager”: dodatkowo jazdy, trasy, ładowania i bateria każdego auta. Obie role tylko do odczytu, a uprawnienia sprawdza serwer.

### Administrator
- Osoby z firm są na liście kont z nazwą firmy i rolą. Nie mają okresu próbnego i nie mogą dostać własnej floty ani uprawnień administratora.
- Całość działa tylko przy włączonym suwaku „Flota (wersja dla firm)” i przy ustawionej poczcie.

### Uwagi
- Migracja 031 (`users.fleet_owner_id`, `users.fleet_role`, zaproszenia w `account_links`). Bez nowych zmiennych.
- Usunięcie konta firmy usuwa też konta jej osób. Usunięcie osoby kasuje jej konto.
- Publiczne API bez zmian: zarządzanie dostępem, tak jak klucze i hasła, jest tylko w aplikacji. Osoby z firmy nie tworzą kluczy API.
- Osoby z firmy nie mają podglądu na żywo; stan aut odświeża się po wczytaniu ekranu.

## [0.59.0] - 2026-12-27

### Nowe
- Wersja dla firm, pierwszy etap: ekran „Flota” pokazuje wszystkie auta konta w jednym widoku. Są tam dystans, naładowana energia, koszt ładowań i koszt 100 km z porównaniem do poprzedniego okresu oraz tabela aut z sortowaniem. Trwający okres porównujemy z taką samą częścią poprzedniego.
- Lista „Do sprawdzenia”: brak danych od co najmniej 7 dni, ostrzeżenie o ciśnieniu w oponach, zużycie wyższe o co najmniej 20% od pozostałych aut i ubytek baterii na postoju od 3% na dobę.
- Raport floty za wybrany okres jako PDF i CSV, po polsku i angielsku. Bez tras i lokalizacji.
- Publiczne API: nowa trasa `GET /api/v1/fleet` (zakres `history:read`) z polami `totals`, `previous`, `vehicles` i `attention`. Bieżący stan aut tylko z zakresem `vehicles:read`.

### Poprawki
- Analiza postojów liczy się wielokrotnie szybciej (format daty tworzymy raz, a nie dla każdego odcinka czasu).

### Administrator
- Suwak „Flota (wersja dla firm)” w Ustawienia → Administracja. Domyślnie wyłączony, wtedy zakładki, raportów i trasy API nie widzi nikt. Po włączeniu widzi je administrator.
- Wybranemu kontu flotę włącza się dodatkowo w Użytkownicy → Konta → „Włącz flotę”; działa to tylko przy włączonym suwaku. Zwykłe konta nie widzą floty także w dokumentacji API.

### Uwagi
- Migracja 030 (kolumna `users.fleet`). Bez nowych zmiennych.
- Raport baterii PDF ma ten sam wygląd, ale jego nagłówek i kroje pisma są teraz we wspólnym pliku `pdfBrand.ts`.

## [0.58.1] - 2026-12-27

### Poprawki
- Na iPhonie pola dat nie nakładają się na siebie i nie wychodzą poza kartę. Dotyczy filtrów jazd, wyboru okresu, Aktywności oraz zapytań do Tesli i kuponów u administratora. Safari na iPhonie rysowało te pola po swojemu i doliczało odstępy do szerokości.

### Uwagi
- Bez migracji i nowych zmiennych. Publiczne API bez zmian.

## [0.58.0] - 2026-12-27

### Nowe
- Jazdy i ładowania na listach są teraz linkami: otworzysz je z klawiatury (Tab, Enter), w nowej karcie (Ctrl lub ⌘ i kliknięcie, środkowy przycisk) i z menu pod prawym przyciskiem myszy. Kliknięcie w dowolne miejsce wiersza działa jak dotąd.
- Wybór auta działa z klawiatury: Enter otwiera listę, strzałki wybierają, Esc zamyka. Przy jednym aucie to już nie jest przycisk.
- Każdy ekran ma swój tytuł na karcie przeglądarki, w historii i zakładkach. Szczegóły jazdy i ładowania mają w nim datę, bez miejsc i trasy.
- Klawisz Tab na początku strony pokazuje „Przejdź do treści”, czyli skrót z pominięciem menu.
- Okno potwierdzenia pojawia się łagodnie (0,2 s), menu okresu, konta i auta rozwijają się od swojego przycisku, a filtry jazd na telefonie rozjaśniają się (0,15 s). Przy włączonym w systemie ograniczeniu ruchu pojawiają się od razu.

### Poprawki
- Napisy na kolorowych przyciskach są czytelniejsze: kontrast wzrósł z ok. 3,2:1 do co najmniej 4,6:1, także po najechaniu (nowe zmienne `--btn1` i `--btn2`).
- Po przejściu do szczegółów i po „Wstecz” klawiatura i czytnik ekranu są w treści albo na otwartym wierszu, a nie na początku strony.
- Miesiące i dni w tabeli ładowań w Analizie można wybrać z klawiatury. Esc w wyborze okresu wraca do przycisku.
- Przyciski, które są linkami (np. „Połącz z Teslą”), nie zatrzymują już klawisza Tab dwa razy.

### Uwagi
- Bez migracji i nowych zmiennych. Publiczne API bez zmian: zmienia się tylko interfejs.

## [0.57.1] - 2026-12-27

### Uwagi
- Repozytorium: dwa skille dla Claude Code (`.claude/skills/`) obok `ui-ux-pro-max`: `apple-design`, czyli ocena ekranów według wytycznych Apple, i `improve-animations`, czyli ocena animacji (zawiera dawny `find-animation-opportunities`). Motyw „Zorza” ma pierwszeństwo przed wszystkimi (zasady w `CLAUDE.md`). Aplikacja i publiczne API działają bez zmian, wdrożenie nie jest potrzebne.

## [0.57.0] - 2026-12-27

### Nowe
- Zanim przyjdą dane, ekrany pokazują szare zarysy kart zamiast pustego miejsca. Panel nie pokazuje już w tym czasie zer ani tekstów „Pierwsza jazda pojawi się tu automatycznie”.
- Gdy danych nie uda się pobrać, na górze ekranu jest jeden komunikat z przyciskiem „Spróbuj ponownie”, który powtarza wszystkie nieudane pobrania. Brak internetu, chwilowa awaria serwera i wygasła sesja mają osobne teksty.
- Szybszy start: każdy ekran jest w osobnym pliku, mapy i wykresy też. Ekran logowania pobiera ok. 105 KB kodu zamiast ok. 420 KB (po kompresji), Panel ok. 200 KB. Pozostałe ekrany pobierają się w tle po 3 sekundach. Słownik angielski pobiera tylko ten, kto używa angielskiego.

### Poprawki
- Awaria serwera przy starcie nie pokazuje już ekranu logowania ani zachęty do połączenia Tesli osobom, które są zalogowane i mają auto.
- Gdy ekranu nie da się otworzyć, zamiast pustej strony jest komunikat z przyciskiem.

### Administrator
- Karta otwarta przed wdrożeniem nowej wersji sama się odświeży, jeśli potrzebuje pliku, którego już nie ma. Serwer odpowiada na brakujące pliki z `/assets/` błędem 404 zamiast strony głównej, a istniejące każe przeglądarce trzymać przez rok (nazwa pliku zmienia się razem z zawartością).

### Uwagi
- Bez migracji i nowych zmiennych. Publiczne API bez zmian: zmienia się tylko interfejs.

## [0.56.0] - 2026-12-27

### Nowe
- Jazdy: lista pokazuje po 50 jazd, a kolejne dokłada przycisk „Pokaż więcej”. Podsumowanie nad listą liczy wszystkie pobrane jazdy (do 500), jak dotąd.
- Jazdy na telefonie: filtry są zwinięte pod przyciskiem „Filtry” z liczbą działających filtrów, sortowanie jest zawsze widoczne.
- Ustawienia: usunięcie miejsca wymaga potwierdzenia. Odłączenie konta Tesli ma jedno okno z wyborem, czy zostawić, czy usunąć historię (domyślnie zostaje). Wcześniej „OK” usuwało historię, a „Anuluj” ją zostawiało.

### Poprawki
- Powrót ze szczegółów jazdy lub ładowania wraca do tego samego miejsca na liście, z filtrami. Dotyczy przycisku „Wstecz” i linku nad tytułem.

### Uwagi
- Bez migracji i nowych zmiennych. Publiczne API bez zmian: zmienia się tylko interfejs.

## [0.55.1] - 2026-12-27

### Uwagi
- Repozytorium: skill `ui-ux-pro-max` (`.claude/skills/`) ze wskazówkami do projektowania interfejsu dla Claude Code oraz zasada w `CLAUDE.md`, że motyw „Zorza” ma przed nim pierwszeństwo. Aplikacja i publiczne API działają bez zmian, wdrożenie nie jest potrzebne.

## [0.55.0] - 2026-12-26

### Nowe
- Analiza → Zużycie: wykres zużycia pokazuje też przejechane kilometry. To druga linia (fioletowa) z własną osią po prawej, dzień po dniu albo miesiąc po miesiącu. Dzień bez jazdy między jazdami ma 0 km, a dni przed pierwszą i po ostatniej jeździe okresu są puste. Kilometry są też w dymku po najechaniu.

### Uwagi
- Bez migracji i nowych zmiennych. Publiczne API bez zmian: kilometry są już w `GET /api/v1/stats/consumption` (`data[].distance_km`).

## [0.54.0] - 2026-12-26

### Nowe
- Abonament (`/subscription`, w menu konta i w Ustawieniach): cena za auta na koncie, kupon, zamówienie miesiąca i historia płatności. Cennik brutto za miesiąc: pierwsze auto 19,90 zł, auta 2–5 po 18,99 zł, od szóstego po 17,99 zł.
- Płatność jednorazowa przez Przelewy24 (BLIK, karta, przelew). Nie odnawia się sama. Nowy miesiąc zaczyna się po okresie próbnym albo po już opłaconym. Dostęp włączamy dopiero po sprawdzeniu podpisu i potwierdzeniu transakcji w Przelewy24.
- Zwykły przelew na konto firmy: po zamówieniu klient widzi dane do przelewu i dostaje je mailem, a nieopłacone zamówienie może anulować. Dane zapisujemy jeszcze 3 dni po końcu dostępu, żeby przelew zdążył dojść (raz do czasu zapłaty).
- Stan „opłacone do dnia”: po tym dniu nowe dane się nie zapisują, a historia zostaje. Wpłata wznawia zbieranie danych.
- Kupony: rabat procentowy na kolejne opłacone miesiące albo darmowe miesiące. Jeden kupon na konto, darmowe miesiące raz na auto.
- Maile: potwierdzenie płatności oraz przypomnienia 3 dni i 1 dzień przed końcem opłaconego okresu. Przypomnienia o końcu okresu próbnego podają cenę, gdy klient może już zapłacić.
- Publiczne API: `GET /api/v1/me` ma nowe pole `subscription` (`status`, `paid_until`, `days_left`, `grace_until`).

### Administrator
- Użytkownicy → Abonament: włącznik dla klientów, kupony (kod, rabat lub miesiące, ważność, limit użyć) oraz opłacone zamówienia z danymi do faktury i oznaczaniem zwrotów. Fakturę i sam zwrot pieniędzy robi się poza Milevą.
- Numer konta firmy wpisuje się w tej samej zakładce. Dopóki jest pusty, klienci nie widzą przelewu. Gdy wpłata dotrze na konto, zamówienie oznacza się jako opłacone.
- W trybie testowym Przelewy24 zapłacić na niby może tylko administrator, więc klient nie dostanie tak darmowego dostępu.

### Uwagi
- Migracja 029. Nowe zmienne `P24_MERCHANT_ID`, `P24_POS_ID`, `P24_CRC`, `P24_API_KEY`, `P24_MODE` (domyślnie `test`). Bez nich i bez włącznika w panelu klienci nie widzą żadnej zmiany. Kolejność uruchamiania: `docs/serwer.md`, sekcja „Płatności”.
- Eksport danych obejmuje zamówienia i kupon. Po usunięciu konta zostają opłacone zamówienia (dokumenty sprzedaży), a porzucone kasujemy.

## [0.53.3] - 2026-12-25

### Poprawki
- Dokumentacja API (`/api/docs`) otwiera się tylko po zalogowaniu. Kto wejdzie bez logowania, trafia na ekran logowania, a po nim wraca do dokumentacji. Link w Ustawieniach przy kluczach API działa jak dotąd.
- Publiczne API: opis `GET /api/v1/openapi.json` wymaga teraz zalogowania w przeglądarce albo dowolnego klucza API w nagłówku `Authorization`. Bez tego zwraca 401. Import adresu do Postmana lub generatora klientów potrzebuje więc klucza.

### Uwagi
- Bez migracji. Pozostałe trasy i pola v1 bez zmian.

## [0.53.2] - 2026-12-25

### Poprawki
- Dioda i procent baterii przy nazwie auta w menu zmieniają się na żywo. Dotąd pokazywały stan z chwili otwarcia strony, więc dioda zostawała szara, gdy auto połączyło się później, mimo napisu „Telemetria na żywo” na Panelu.
- Dioda auta online jest zielona (wcześniej błękitna), w menu i na Panelu.
- Podgląd na żywo (`/api/live`) jest jeden dla całej aplikacji, a po zerwaniu połączenia strona pobiera bieżący stan aut.

### Uwagi
- Bez migracji i nowych zmiennych. Publiczne API bez zmian.

## [0.53.1] - 2026-12-25

### Poprawki
- Bezpieczeństwo, ważne: osoba znająca hasło mogła ominąć weryfikację dwuetapową. Ciasteczko „czeka na kod” miało ten sam podpis co sesja i działało jak ona przez 5 minut. Teraz ma osobny podpis.
- Błędne kody 2FA w Ustawieniach (nowe kody zapasowe, wyłączenie 2FA) liczą się do tej samej blokady co przy logowaniu.
- Zgadywanie hasła: 30 prób na 15 minut na jedno konto, niezależnie od adresu IP. Potwierdzanie hasłem w Ustawieniach: 10 prób na 15 minut. Próby są liczone przed sprawdzeniem, więc wysłanie wielu naraz nie omija blokady, a sieć IPv6 /64 liczy się jako jeden adres.
- Bardzo długi adres e-mail (także w formularzu „Poproś o dostęp”, bez logowania) albo spreparowany plik CSV z Tessie mogły zawiesić serwer na wiele sekund.
- Wylogowanie, zmiana hasła, blokada konta i unieważnienie klucza API zamykają w ciągu 25 sekund także otwarty podgląd na żywo (`/api/live`, `/api/v1/stream`).
- Trasy, które za każdym razem pytają Teslę (lista aut, wygląd, stan konfiguracji, włączenie telemetrii): 60 wywołań na godzinę na konto, żeby jedno konto nie wyczerpało wspólnego limitu kosztów.
- Nazwa auta do 80 znaków, pojemność baterii do 300 kWh. Błędy programu nie pokazują już szczegółów.

### Uwagi
- Bez migracji i nowych zmiennych. Nikt nie zostanie wylogowany. Pola i trasy publicznego API bez zmian.

## [0.53.0] - 2026-12-25

### Nowe
- Okres próbny dla nowych kont: 14 dni od pierwszego połączenia konta Tesli. Ile dni zostało, widać w menu konta i w Ustawieniach → Moje konto.
- Maile z przypomnieniem 3 dni i 1 dzień przed końcem, po polsku albo angielsku (w języku aplikacji).
- Po okresie próbnym klient nadal się loguje i widzi swoją historię, ale Mileva nie zapisuje nowych danych: wyłącza telemetrię w autach i nie wysyła zapytań do Tesli.
- Publiczne API: `GET /api/v1/me` ma nowy obiekt `trial` z polami `status`, `last_day`, `days_left`, `data_paused`.

### Administrator
- Użytkownicy → Konta → Okres próbny: przełącznik, czy po 14 dniach przestać zbierać dane. Po wyłączeniu wstrzymane konta wracają, a telemetria w autach włącza się sama.
- Przy każdym koncie: „Przedłuż o 7 dni” (wznawia też wstrzymane konto), „Bez limitu” i „Włącz okres próbny”.

### Uwagi
- Migracja `028_trial.sql`. Konta sprzed tej wersji i administratorzy nie mają limitu.
- Wyłączenie lub włączenie telemetrii, które się nie uda, serwer ponawia co godzinę przez 3 dni. Przypomnienia wymagają podłączonej poczty.
- Razem z aplikacją trzeba wdrożyć stronę 0.13.2 (regulamin i polityka prywatności).

## [0.52.0] - 2026-12-25

### Nowe
- Powiadomienia mailowe o aucie: Ustawienia → Powiadomienia mailowe. Do wyboru: auto stoi otwarte dłużej niż N minut, bateria na postoju spadła poniżej N%, ładowanie się zakończyło, jest nowa aktualizacja oprogramowania. Domyślnie wszystkie są wyłączone, każdy włącza je sam.
- Maile są w języku aplikacji (polski albo angielski), idą na adres konta i nie zawierają lokalizacji. Jest przycisk „Wyślij próbny mail” i lista ostatnio wysłanych.
- Publiczne API: nowa trasa `GET /api/v1/notifications` (zakres `history:read`) z polami `id`, `vin`, `kind`, `channel`, `title`, `body`, `sent_at`.

### Administrator
- Sekcja jest widoczna tylko z podłączoną pocztą. O tym samym zdarzeniu idzie jeden mail, najwyżej 20 na dobę na konto. Nieudaną wysyłkę serwer ponawia przez godzinę, najwyżej 5 razy.
- Powiadomienia push w przeglądarce nadal są wyłączone (`NOTIFICATIONS_ENABLED`).

### Uwagi
- Migracja `027_mail_alerts.sql` (nowe kolumny w `notifications_log`). Bez nowych zmiennych i bez zmian w telemetrii aut.
- Razem z aplikacją trzeba wdrożyć stronę 0.13.1 (polityka prywatności).

## [0.51.1] - 2026-12-25

### Poprawki
- Superchargery: Mileva pobiera historię tylko u osób, które kliknęły „Połącz historię Superchargerów”. Dotąd wystarczał zakres `vehicle_charging_cmds` w tokenie, a starsze połączenie mogło go mieć bez tej prośby, więc historia pobierała się sama.
- Publiczne API: `access_granted` w `/api/v1/superchargers` oznacza teraz także tę zgodę.

### Uwagi
- Migracja `026_supercharger_consent.sql`: kolumna `charging_consent_at` w `tesla_accounts`. Zgoda jest uzupełniona osobom, które łączyły konto Tesli już po wersji 0.48.0 i mają pobraną historię. Migracja nie usuwa pobranych sesji.

## [0.51.0] - 2026-12-25

### Administrator
- Prośby o dostęp z formularza na stronie produktu (strona 0.12.0) przychodzą mailem na contact@mileva-app.com. „Odpowiedz” pisze od razu do osoby, która prosi. Zgłoszeń nie zapisujemy w bazie.
- Ochrona przed spamem: 5 zgłoszeń na godzinę z jednego adresu IP, 30 łącznie i ukryte pole dla automatów. Limit jest osobny, więc nie blokuje „Nie pamiętam hasła”.

### Uwagi
- Kolejność wdrożenia: aplikacja, `docker compose restart caddy` (nowa trasa `POST /api/access-request` na domenie strony), na końcu strona 0.12.0. Restart Caddy to kilka sekund przerwy.
- Bez migracji i nowych zmiennych. Publiczne API bez zmian.

## [0.50.0] - 2026-12-25

### Nowe
- „Nie pamiętam hasła” na ekranie logowania (kod z 0.42.0), widoczne po podłączeniu poczty.

### Administrator
- `scripts/poczta.sh` podłącza pocztę wychodzącą: pyta o dane SMTP, wysyła próbny mail i zapisuje je w `.env` dopiero po potwierdzeniu, że mail dotarł.

### Uwagi
- Najpierw podłącz pocztę skryptem, potem wdróż tę wersję, bo „Co nowego” zapowiada użytkownikom „Nie pamiętam hasła”. Skrypt działa już z obrazem od 0.42.0.
- Rejestracja nadal jest wyłączona. Bez migracji i nowych zmiennych. Publiczne API bez zmian.

## [0.49.1] - 2026-12-25

### Poprawki
- Ponowne łączenie z Teslą: gdy na koncie, na które się zalogowano, nie ma żadnego auta użytkownika, Mileva zostaje przy poprzednim połączeniu i podpowiada, co zrobić. Dotąd np. konto firmowe zapamiętane w przeglądarce podmieniało prywatne. Aby celowo przejść na inne konto, trzeba najpierw odłączyć obecne.
- Superchargery: komunikat przy koncie firmowym podpowiada ponowne połączenie konta, na którym są auta.

### Uwagi
- Sprawdzenie to jedno dodatkowe zapytanie o listę aut przy ponownym łączeniu. Bez migracji.

## [0.49.0] - 2026-12-25

### Nowe
- Bateria: przy „Pobierz PDF” jest checkbox, który umieszcza w raporcie pełny numer VIN. Domyślnie jest odznaczony i raport pokazuje 6 ostatnich znaków.

### Uwagi
- Bez migracji. Publiczne API bez nowych tras i pól: PDF nie jest dostępny w v1, a `battery/report` dotyczy auta, którego VIN jest w adresie zapytania.

## [0.48.2] - 2026-12-25

### Poprawki
- Odzysk z rekuperacji pokazujemy tylko wtedy, gdy auto go przysyła: kafelek i seria na wykresie dziennym w Baterii, kafelek w Szczegółach auta i w raporcie PDF. Dotąd był tam zawsze pusty „–”.

### Uwagi
- Tesla opisuje licznik `LifetimeEnergyGainedRegen` w dokumentacji, ale żadne auto w bazie go nie przysłało (zgłoszenia 398 i 436 w teslamotors/fleet-telemetry). Nadal o niego prosimy, więc pole pojawi się samo, gdy Tesla zacznie go wysyłać.
- Publiczne API bez zmian: `lifetime_regen_kwh`, `regen_kwh` i `regen_share_pct` zostają i mają wartość `null`.

## [0.48.1] - 2026-12-25

### Poprawki
- Superchargery: Tesla odrzucała zapytanie o historię (błąd 400, niedozwolone sortowanie). Mileva nie prosi już o sortowanie, a gdy sesje nie przychodzą od najnowszej, czyta wszystkie strony.
- Konto firmowe Tesli: zamiast „spróbuje ponownie za kilka godzin” widać, że Tesla nie udostępnia mu tej historii (błąd 404). Mileva nie ponawia wtedy zapytań sama; „Odśwież” nadal działa.

## [0.48.0] - 2026-12-25

### Nowe
- Ładowania: sekcja „Superchargery” z historią z konta Tesli: miejsce, energia, cena za kWh, kwota, opłaty dodatkowe (np. za postój) i faktury PDF do pobrania. Są tu też ładowania sprzed dodania auta do Milevy. Działa z filtrem okresu na górze strony.
- Prawdziwe koszty: ładowanie zapisane przez Milevę dostaje kwotę z rachunku Tesli zamiast szacunku (oznaczenie „Tesla” przy kwocie). Koszt wpisany ręcznie zostaje. Rachunki w innej walucie przeliczamy po średnim kursie NBP z dnia ładowania.
- Szczegóły ładowania pokazują rachunek z Superchargera i fakturę.
- Publiczne API: nowe trasy `GET /api/v1/superchargers` (zakres `history:read`, parametry `period`, `days`, `vin`; pola `period`, `from`, `to`, `access_granted`, `last_sync_at`, `sessions`, `energy_kwh`, `cost_pln`, `other_cost_pln`, `data`) i `GET /api/v1/superchargers/{id}/invoices/{invoice}` (PDF, zakres `location:read`). Nowe pole `cost_source` (`tesla`, `manual`, `estimate`) w ładowaniach.

### Administrator
- Historia wymaga zakresu `vehicle_charging_cmds` (Vehicle Charging Management). Tesla łączy w nim odczyt historii ze sterowaniem ładowaniem, więc Mileva prosi o niego osobno: tylko osoby, które klikną „Połącz historię Superchargerów”. Zwykłe połączenie konta bez zmian. Mileva wywołuje wyłącznie odczyt.
- Przed użyciem trzeba zaznaczyć „Vehicle Charging Management” w firmowej aplikacji Tesli („Mileva App”) na developer.tesla.com.
- Zapytania do Tesli: godzinę po szybkim ładowaniu, potem raz na dobę (do 5 dni), dopóki brakuje rachunku albo faktury, i kontrolnie raz w tygodniu. Każde 50 ładowań i każda faktura to jedno zapytanie (ok. 0,8 gr). W statystykach są w grupie „Ładowanie”.

### Uwagi
- Migracja `025_superchargers.sql`: tabela `supercharger_sessions` i trzy kolumny w `tesla_accounts`. Faktur PDF nie zapisujemy na serwerze. Bez zgody na lokalizację nazwa Superchargera nie jest zapisywana.
- Bez nowych zmiennych.

## [0.47.0] - 2026-12-25

### Nowe
- Bateria: przycisk „Pobierz PDF” tworzy dwustronicowy raport baterii dla kupującego auto, po polsku albo angielsku (według języka aplikacji). Jest w nim pojemność i zasięg przy 100%, wykres i zmiana w okresie pomiarów, kondycja według Tesli, cykle, gwarancja na baterię, nawyki ładowania i tabela miesięcy.
- Raport zawiera tylko wartości podane przez auto albo Teslę. Pojemności nowej baterii wpisanej w Ustawieniach w nim nie ma, bo sprzedający mógłby nią zawyżyć kondycję. Bez lokalizacji i nazwy auta, a z VIN tylko 6 ostatnich znaków.
- Zmianę pojemności raport podaje od 28 dni pomiarów (pierwszy tydzień wobec ostatniego), a tempo na miesiąc od 90 dni.
- Nawyki ładowania liczymy bez ładowań z importu (Tessie), bo plik CSV można zmienić.

### Uwagi
- Publiczne API: nowa trasa `GET /api/v1/vehicles/{vin}/battery/report` (zakres `vehicles:read`) z polami `generated_at`, `vehicle`, `battery`, `trend`, `lifetime`, `charging`, `warranty`, `months`, `history`.
- Raport korzysta z tej samej pamięci podręcznej co „Szczegóły auta”: specyfikacja z kondycją (0,40 zł) jest pobierana z Tesli najwyżej raz na 30 dni.
- Raport powstaje na żądanie i nie jest zapisywany na serwerze. Bez migracji. Nowa zależność serwera: `pdfkit`; kroje pisma (licencja OFL) są w `server/assets/fonts`.

## [0.46.0] - 2026-12-25

### Nowe
- Ustawienia → „Import historii z Tessie”: wczytanie jazd i ładowań z plików CSV wyeksportowanych z Tessie (kilometry albo mile). Podgląd pokazuje, ile pozycji się zaimportuje, ile już jest w Milevie i których wierszy nie da się odczytać. Nic nie zapisuje się przed kliknięciem „Importuj”, a każdy import można cofnąć.
- Pozycje, które Mileva już zapisała, są pomijane (pokrycie w czasie co najmniej w połowie krótszej z nich), także przy ponownym wczytaniu pliku.
- Plik nie zawiera strefy czasowej ani VIN, więc wybiera się je przed importem. Koszty ładowań: kwoty z pliku (w złotych) albo wyliczone z cen Milevy.
- Zaimportowane jazdy mają adresy i etykiety z Tessie. Filtr „Miejsce” w Jazdach szuka też po adresie.

### Poprawki
- Daty z innego roku niż bieżący pokazują rok.
- Lista jazd informuje, że pokazuje najwyżej 500 pozycji naraz.

### Uwagi
- Migracja `023_imports.sql`: tabela `imports` oraz kolumny `import_id`, `start_address`, `end_address`, `tag` w jazdach i `import_id`, `address` w ładowaniach.
- Pliki nie zawierają przebiegu tras, krzywych ładowania ani postojów. Historia z importu nie wchodzi do prognozy baterii ani do liczników „Od dodania do Milevy”.
- Bez zgody na lokalizację adresy i współrzędne z pliku są pomijane, a „usuń historię położenia” kasuje też adresy.
- Publiczne API: nowa trasa `GET /api/v1/imports`; nowe pola `tag` i `import_id` w jazdach, `import_id` w ładowaniach oraz `address` w położeniu startu, celu i ładowania. Import plików przez API nie jest dostępny, bo klucze są tylko do odczytu.

## [0.45.1] - 2026-12-24

### Poprawki
- Szczegóły ładowania: wykres „Poziom baterii w czasie” jest teraz pierwszy (był na samym dole) i ma na osi godziny zegarowe zamiast minut od startu. Widać, o której auto się ładowało i jak przybywało baterii.
- „Moc w czasie” ma tę samą oś z godzinami, a po najechaniu oba wykresy pokazują datę i godzinę.

### Uwagi
- Bez migracji. Publiczne API bez nowych tras i pól: `GET /api/v1/charges/{id}` podaje już czas (`ts`) i poziom baterii (`soc`) każdej próbki.

## [0.45.0] - 2026-12-24

### Administrator
- Panel Użytkownicy: nad listą kont i na górze „Zapytań do Tesli” jest pasek „Darmowe 40 zł od Tesli w tym miesiącu” z kwotą wykorzystaną, pozostałą i do zapłaty. Dotąd zniżka była tylko drobnym drukiem przy jednym kafelku w „Zapytania do Tesli”, który pasek zastępuje.
- Koszty liczymy według cennika Tesli w złotych (4,02 zł za 150 000 sygnałów telemetrii, 500 zapytań o dane, 1000 komend albo 50 wybudzeń, specyfikacja auta 0,40 zł), a nie z dolarów po kursie NBP. Zniżka to równo 40 zł. Kwoty mają się zgadzać z rozliczeniem w panelu Tesli. Zmiana obejmuje też wcześniejsze miesiące.
- „Szacowany koszt” ma dopisek, że to kwota przed zniżką.

### Uwagi
- Koszt przy pojedynczym koncie jest nadal przed zniżką, bo Tesla odejmuje ją od sumy.
- Mileva nie pobiera już kursu dolara z NBP, a zmienna `USD_PLN_RATE` nie jest używana.
- Bez migracji. Publiczne API bez nowych tras i pól (to dane administratora).

## [0.44.3] - 2026-12-24

### Poprawki
- Szczegóły auta: karta „Bateria według Tesli” pokazuje kondycję i pojemność podane przez Teslę. Tesla przysyła je jako tekst z jednostką („99.3%”, „81.7kWh”), a Mileva czytała tylko same liczby i pisała, że oceny jeszcze nie ma.

### Uwagi
- Dane pobrane wcześniej pokażą się od razu, bez nowego płatnego zapytania.
- Bez migracji. Publiczne API bez nowych tras i pól; istniejące pola stanu baterii według Tesli przestają być puste, gdy Tesla podała ocenę.

## [0.44.2] - 2026-12-24

### Poprawki
- „Włącz telemetrię” działa z nową aplikacją w Tesli. Tesla wymaga, żeby auta wysyłały dane na zarejestrowaną domenę, więc pod app.mileva-app.com działa drugi odbiornik telemetrii (port 8443). Auta jeszcze nieprzełączone wysyłają dane na poprzedni adres.

### Uwagi
- Nowe zmienne w `.env`: `TELEMETRY_HOSTNAME`, `TELEMETRY_PORT` i `COMPOSE_PROFILES=telemetry-app`. Bez nich nic się nie zmienia. Kolejność: `docs/serwer.md`.
- Bez migracji. Publiczne API bez nowych tras i pól.

## [0.44.1] - 2026-12-24

### Poprawki
- Szczegóły auta: „Specyfikacja i stan baterii według Tesli” prosi teraz Teslę o właściwy zakres (`vehicle_specs`). Dotąd Tesla odrzucała to zapytanie (403). Po zmianie aplikacji w Tesli Mileva próbuje od razu, bez czekania tygodnia po poprzedniej odmowie.
- Nowa aplikacja w Tesli może mieć własną parę kluczy, bo Tesla nie przyjmuje klucza używanego już przez inną aplikację. Nowy adres podaje nowy klucz, a stary adres nadal poprzedni.
- Włączenie telemetrii przed ponownym połączeniem konta Tesli pokazuje jasny komunikat, co zrobić najpierw.

### Uwagi
- Działa dopiero, gdy w Tesla Developer zaznaczony jest zakres „Vehicle Specs”. Użytkownicy nie muszą dawać dodatkowej zgody. Udane pobranie kosztuje 0,10 USD (raz na 30 dni dla auta, ręczne odświeżenie najwyżej raz na dobę).
- Nowa zmienna w `.env`: `TESLA_KEY_DIR` (katalog z parą kluczy nowej aplikacji, np. `./keys/app`). Bez niej nic się nie zmienia. Kolejność przełączenia: `docs/serwer.md`.
- Bez migracji. Publiczne API bez nowych tras i pól.

## [0.44.0] - 2026-12-24

### Administrator
- Lista kont: obok nagłówka „Koszt w tym miesiącu” jest licznik dni, z których są dane w bieżącym miesiącu (np. „8 dni”). Dzień się liczy, gdy jest z niego choć jedno zapytanie do Tesli albo sygnał telemetrii któregokolwiek konta. Po najechaniu widać też, ile dni miesiąca już minęło. Na telefonie licznik jest przy etykiecie kosztu.

### Uwagi
- Bez migracji i nowych zmiennych w `.env`. Publiczne API bez nowych tras i pól: to dane tylko dla administratora (wewnętrzna trasa `/api/admin/month-days`).

## [0.43.0] - 2026-12-23

### Nowe
- Odtwarzanie przejazdu: w szczegółach jazdy pod mapą jest przycisk odtwarzania, a po trasie jedzie autko obrócone w kierunku jazdy. Widać godzinę, prędkość i baterię w danym momencie. Suwak przenosi w dowolne miejsce trasy, tempo zmienia się między 0,5×, 1×, 2× i 4×.
- Tempo autka odpowiada prawdziwej prędkości na trasie. Cały przejazd trwa od 15 do 75 sekund (w tempie 1×), a dłuższe postoje są skrócone.
- Po przybliżeniu mapa jedzie za autem, dopóki nie przesunie się jej ręcznie.

### Uwagi
- Zmiana tylko w interfejsie, na punktach trasy, które już były zapisywane: bez migracji i nowych zmiennych w `.env`. Publiczne API bez nowych tras i pól.

## [0.42.2] - 2026-12-23

### Poprawki
- Objaśnienia pod wykresami w Baterii (4 wykresy) i w Aktywności (oś czasu i 2 wykresy): co wykres oznacza i skąd są dane. Po polsku i angielsku.

### Uwagi
- Zmiana tylko w interfejsie: bez migracji i nowych zmiennych w `.env`. Publiczne API bez nowych tras i pól.

## [0.42.1] - 2026-12-23

### Poprawki
- Oddalona mapa jest pełna także na szerokich monitorach (21:9). Wcześniej poza okolicami Polski brakowało lądu, granic i dróg, bo plik mapy zawierał tylko kafelki stykające się z Polską.

### Administrator
- `scripts/maps.sh` pobiera dodatkowo `data/maps/mileva-swiat.pmtiles`: przegląd całego świata do zbliżenia 7 (`MAP_OVERVIEW_MAXZOOM`). `MAP_ONLY=swiat` pobiera sam przegląd.

### Uwagi
- Po wdrożeniu uruchom raz na serwerze `MAP_ONLY=swiat ./scripts/maps.sh`. Bez tego pliku mapa działa jak dotychczas.
- Przy dużym zbliżeniu poza obszarem szczegółowym (`MAP_BBOX`) mapa nadal jest pusta.
- Bez migracji i nowych zmiennych w `.env`. Publiczne API bez nowych tras i pól.

## [0.42.0] - 2026-12-23

### Nowe
- Samodzielna rejestracja: klient podaje e-mail i akceptuje regulamin, dostaje mail z linkiem, sam ustawia hasło i jest od razu zalogowany. Domyślnie wyłączona.
- „Nie pamiętam hasła” na ekranie logowania: mail z linkiem do ustawienia nowego hasła. Po zmianie inne urządzenia są wylogowane, a na adres konta idzie informacja. Weryfikacja dwuetapowa nadal obowiązuje.
- Maile po polsku i angielsku, zależnie od języka ekranu. W żadnym nie ma hasła.

### Administrator
- Użytkownicy → Konta: nowa sekcja „Rejestracja” z włącznikiem, limitem nowych kont na dobę (domyślnie 10) i liczbą kont z ostatnich 24 godzin.

### Uwagi
- Linki są jednorazowe: do rejestracji działają 24 godziny, do nowego hasła godzinę. W bazie jest tylko skrót tokenu, a wygasłe wpisy są kasowane raz na dobę. Konto powstaje dopiero po ustawieniu hasła.
- Nowe zmienne w `.env`: `SMTP_HOST`, `SMTP_PORT` (domyślnie 465), `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` (domyślnie `SMTP_USER`). Bez nich rejestracja i „Nie pamiętam hasła” są wyłączone i ukryte. Opis i lista rzeczy do zrobienia przed otwarciem rejestracji: `docs/serwer.md`.
- Próbny mail: `docker compose exec app node dist/tools/testMail.js adres`.
- Po ustawieniu poczty dopisz „Nie pamiętam hasła” do `CHANGELOG.users.md`; do tego czasu użytkownicy nic nowego nie widzą.
- Migracja 022. Nowa zależność serwera: `nodemailer`.
- Publiczne API bez nowych tras i pól: zakładanie konta i hasła nie są dostępne dla kluczy API.

## [0.41.0] - 2026-12-22

### Poprawki
- Powiadomienia push są wyłączone, a sekcja „Powiadomienia” w Ustawieniach ukryta. Serwer nie wysyła żadnych powiadomień, także na urządzenia, na których były włączone.
- Powiadomienie o deszczu usunięte razem z zapytaniami o pogodę do Open-Meteo, więc położenie auta nie trafia już do serwisu pogodowego.
- Teksty na ekranie logowania, w samouczku, w zgodzie na lokalizację i przy aktualizacjach auta nie wspominają o powiadomieniach.

### Uwagi
- Przywrócenie powiadomień (bez deszczu): `NOTIFICATIONS_ENABLED` w `server/src/lib/settings.ts` i `web/src/push.ts`. Zapisane urządzenia i ustawienia zostają w bazie.
- Bez migracji i nowych zmiennych. Publiczne API bez nowych tras i pól.

## [0.40.3] - 2026-12-22

### Poprawki
- Analiza → Jazdy: nowe kolory mapy „Gdzie jeździsz”. Rzadkie trasy są niebieskie, częstsze fioletowe i różowe, a najczęstsze czerwone (wcześniej najczęstsze były prawie białe).

### Uwagi
- Bez migracji i nowych zmiennych. Publiczne API bez nowych tras i pól.

## [0.40.2] - 2026-12-22

### Poprawki
- Ustawienia → Moje konto: zmiana e-maila i hasła stoją obok siebie w dwóch kolumnach, weryfikacja dwuetapowa ma pod nimi osobne pole na całą szerokość, a „Wyloguj” jest u góry przy nazwie konta. Na telefonie jedna kolumna z liniami między częściami.

### Uwagi
- Bez migracji i nowych zmiennych. Publiczne API bez nowych tras i pól.

## [0.40.1] - 2026-12-22

### Poprawki
- Komputer: konto stoi na wysokości tytułu strony, bez osobnego górnego paska, więc cała treść wróciła na poprzednią wysokość. Telefon i tablet bez zmian.

### Uwagi
- Bez migracji i nowych zmiennych. Publiczne API bez nowych tras i pól.

## [0.40.0] - 2026-12-22

### Nowe
- Konto w prawym górnym rogu na każdym ekranie: inicjały i nazwa zalogowanej osoby (na telefonie same inicjały). Po kliknięciu widać nazwę i e-mail, link „Moje konto” oraz przycisk „Wyloguj”.
- „Moje konto” otwiera Ustawienia od razu na sekcji z e-mailem, hasłem i weryfikacją dwuetapową.

### Uwagi
- Na komputerze doszedł górny pasek (wcześniej był tylko na telefonie i tablecie). „Wyloguj” w Ustawieniach zostaje.
- Bez migracji i nowych zmiennych. Publiczne API bez nowych tras i pól.

## [0.39.0] - 2026-12-22

### Nowe
- Samouczek krok po kroku dla nowych użytkowników. Po pierwszym zalogowaniu (konto bez Tesli i bez aut) sam podświetla kolejne elementy aplikacji: Ustawienia, połączenie Tesli, lista aut, klucz, telemetria, miejsca i ceny prądu, a potem zakładki Jazdy, Ładowania, Analiza i Bateria.
- Samouczek nie blokuje aplikacji: można klikać obok, pominąć krok, zamknąć go i wznowić. Po wykonaniu zadania sam przechodzi dalej, także po powrocie ze strony Tesli.
- Film „Pierwsze kroki” ma przycisk „Pokaż film w osobnym oknie”. Małe okno zostaje nad aplikacją (obraz w obrazie), więc można oglądać i klikać. W przeglądarkach bez tej funkcji otwiera się zwykłe osobne okno.
- Ustawienia: nowa sekcja „Pomoc na start” z samouczkiem i filmem (film był wcześniej w sekcji Auta).
- Panel: gdy auto jest dodane, ale nie wysłało jeszcze żadnych danych, pojawia się podpowiedź z przyciskiem do kroku z kluczem i telemetrią.

### Poprawki
- Ustawienia na telefonie: wybór wyglądu auta i przycisk „Pobierz wygląd z Tesli” nie wychodzą już poza ekran.

### Uwagi
- Postęp samouczka jest zapisany w przeglądarce, osobno dla każdego konta. Bez migracji i nowych zmiennych.
- Publiczne API bez nowych tras i pól.

## [0.38.0] - 2026-12-22

### Nowe
- Analiza → Jazdy: mapa „Gdzie jeździsz”. Wszystkie przejazdy z wybranego okresu są na jednej mapie, a drogi, którymi jeździsz częściej, świecą jaśniej (jak heatmapa w Stravie). Działa z tym samym filtrem okresu co reszta zakładki, domyślnie „Ten miesiąc”.
- Pod mapą jest liczba jazd, skala kolorów i informacja, ile jazd nie ma zapisanej trasy.
- Publiczne API: nowa trasa `GET /api/v1/drives/heatmap` (zakres `location:read`, parametry `period`, `days`, `vin`). Pola: `period`, `from`, `to`, `drives`, `max_passes`, `accuracy_m`, `tracks` (`drive_id`, `started_at`, `lines`).

### Uwagi
- Trasy są upraszczane na serwerze (dokładność od 6 m, przy bardzo długich okresach mniejsza). Po utracie sygnału GPS na ponad 2 km linia jest przerywana.
- Bez migracji i nowych zmiennych.

## [0.37.0] - 2026-12-22

### Nowe
- Dwie historie zmian. Użytkownicy widzą w „Co nowego” krótką wersję, pisaną prostym językiem i bez spraw technicznych. Wersji bez zmian dla użytkowników (np. 0.36.0) w niej nie ma.

### Administrator
- „Co nowego” ma przełącznik: „Pełna” (wszystkie wpisy, jak dotąd) i „Dla użytkowników” (dokładnie to, co widzą użytkownicy).

### Uwagi
- Historia dla użytkowników jest w nowym pliku `CHANGELOG.users.md`. Dotychczasowe wpisy zostały przejrzane i napisane od nowa. Zasady są w CLAUDE.md, a test pilnuje zgodności obu plików.
- Pełna historia nie jest już wbudowana w publiczne pliki strony. Oddaje ją trasa `/api/admin/changelog`, dostępna tylko dla administratora.
- Publiczne API bez nowych tras i pól. Wdrożenie: zwykłe git pull i docker compose up -d --build. Bez migracji.

## [0.36.0] - 2026-12-21

### Nowe
- Mileva może działać pod nowym adresem (docelowo app.mileva-app.com). Strony otwierane pod starym adresem przekierowują na nowy, a publiczne API odpowiada na obu. Pod nowym adresem trzeba się raz zalogować i włączyć powiadomienia.
- Zmiana aplikacji Mileva w Tesli bez przerwy w danych: dotychczasowe połączenia działają, dopóki nie połączysz konta Tesli ponownie. Na Panelu i w Ustawieniach pojawia się wtedy prośba o ponowne połączenie. Historia jazd i ładowań zostaje.

### Uwagi
- Nowe zmienne w `.env`: `APP_DOMAIN` (nowy adres aplikacji) i `TESLA_KEY_DOMAIN` (domena zarejestrowana w Tesli). Bez nich nic się nie zmienia. Telemetria aut zostaje pod `DOMAIN`. Kolejność przełączenia: `docs/serwer.md`.
- Tę wersję trzeba uruchomić raz ze starym `TESLA_CLIENT_ID`, zanim zostanie zmieniony: przy starcie zapisuje, która aplikacja wydała obecne tokeny.
- Migracja `021_tesla_client` uruchamia się sama. Po włączeniu nowej telemetrii w aucie telemetria starej aplikacji jest w nim wyłączana.
- Token partnera nie prosi już o uprawnienia do komend.
- `scripts/vps-bootstrap.sh`: na serwerach z cloud-init logowanie hasłem przez SSH jest teraz faktycznie wyłączane (plik `01-iskra.conf`).
- Publiczne API bez nowych tras i pól.

## [0.35.0] - 2026-12-19

### Nowe
- Analiza: nowa zakładka „Zużycie” (druga, zaraz po Jazdach). Działa z tym samym filtrem okresu co pozostałe zakładki, domyślnie „Ten miesiąc”.
- Liczniki: średnie zużycie w Wh/km z porównaniem do ostatnich 12 miesięcy, zużyta energia (kWh i kWh/100 km), najoszczędniejsza i najmniej oszczędna jazda w okresie (liczą się jazdy od 5 km, kliknięcie otwiera jazdę).
- Wykres zużycia dzień po dniu (okres do dwóch miesięcy) albo miesiąc po miesiącu. Kolor słupka pokazuje zużycie (zielony oszczędnie, czerwony dużo), wartość jest na słupku, a linia pokazuje średnią temperaturę na zewnątrz. Kliknięcie słupka zawęża okres do tego dnia albo miesiąca.
- Wykresy „Zużycie a średnia prędkość jazdy” i „Zużycie a temperatura na zewnątrz” przeniesione z zakładki Jazdy do Zużycia. Jazdy pokazują teraz kilometry, koszt i najczęstsze trasy.
- Publiczne API: nowa trasa `GET /api/v1/stats/consumption` (zakres `history:read`, parametry `period`, `days`, `vin`). Pola: `period`, `from`, `to`, `bucket`, `summary` (`drives`, `distance_km`, `energy_kwh`, `wh_per_km`, `kwh_per_100km`, `avg_outside_temp_c`, `reference_wh_per_km`, `vs_reference_pct`), `best_drive` i `worst_drive` (`id`, `started_at`, `distance_km`, `wh_per_km`), `data` (`start`, `drives`, `distance_km`, `energy_kwh`, `wh_per_km`, `avg_outside_temp_c`), `by_speed` i `by_temp` (`bucket`, `drives`, `distance_km`, `wh_per_km`).

### Poprawki
- Jazdy: średnia prędkość nie pokazuje już nierealnych wartości (np. 31 602 km/h przy jeździe trwającej 0 minut). Przy jeździe krótszej niż minuta albo prędkości powyżej 250 km/h średnia prędkość jest pusta. Takie jazdy nie zawyżają też wykresu zużycia według prędkości.

### Uwagi
- Migracja `020_avg_speed_cleanup` uruchamia się sama przy starcie i czyści błędne średnie prędkości w zapisanych jazdach. Wdrożenie: zwykłe git pull i docker compose up -d --build.

## [0.34.2] - 2026-12-19

### Poprawki
- Bezpieczeństwo: nowi użytkownicy łączą konto Tesli tylko z uprawnieniami do odczytu danych i lokalizacji. Mileva nie prosi już o uprawnienia do sterowania autem (otwieranie, ładowanie, klimatyzacja), bo z nich nie korzysta. Dzięki temu nawet w razie włamania na serwer nikt nie wyśle przez Milevę komendy do auta. Zgodę na sterowanie dodamy osobno, razem z pierwszymi funkcjami sterowania.

### Uwagi
- Obecni użytkownicy bez zmian: ich tokeny Tesli zachowują dotychczasowe zakresy aż do ponownego połączenia konta Tesli. Po ponownym połączeniu dostaną już węższe zakresy.
- Jeśli na serwerze w `.env` jest ustawione `TESLA_SCOPES`, nadpisuje nową domyślną wartość. Trzeba je wtedy usunąć albo zmienić na `openid offline_access vehicle_device_data vehicle_location`.
- Do sprawdzenia po wdrożeniu: pierwsze nowe konto (albo ponowne połączenie konta Tesli) powinno mieć telemetrię zsynchronizowaną (Ustawienia auta, stan konfiguracji). Dokumentacja Tesli nie podaje wprost, czy konfiguracja telemetrii wymaga `vehicle_cmds`. Gdyby Tesla ją odrzuciła, wystarczy dopisać zakres z powrotem w `TESLA_SCOPES`.
- Token partnera (rejestracja domeny w Tesli) bez zmian: nie daje dostępu do żadnego auta. Publiczne API bez zmian. Wdrożenie: zwykłe git pull i docker compose up -d --build. Bez migracji.

## [0.34.1] - 2026-12-19

### Poprawki
- Analiza: nowa kolejność zakładek: Jazdy, Postoje, Ładowania, Inne. Zakładka „Trasy” nazywa się teraz „Jazdy”, tak jak w bocznym menu, i otwiera się jako pierwsza.

### Uwagi
- Stary adres `/analysis?tab=routes` nadal otwiera zakładkę Jazdy. Tylko zmiana w interfejsie, publiczne API bez zmian. Wdrożenie: zwykłe git pull i docker compose up -d --build. Bez migracji.

## [0.34.0] - 2026-12-19

### Nowe
- Analiza: jeden filtr okresu dla wszystkich zakładek (Ładowania, Trasy, Postoje, Inne), domyślnie „Ten miesiąc”. Wykresy, liczniki i tabele w każdej zakładce pokazują wybrany okres. Okres zostaje przy przechodzeniu między zakładkami.
- Analiza → Trasy: nowy wykres „Kilometry i koszt jazdy”. Słupki pokazują przejechane kilometry i koszt prądu na jazdy, z wartościami na słupkach. Okres do dwóch miesięcy jest pokazany dzień po dniu, a dłuższy miesiąc po miesiącu. Nad wykresem są liczniki: przejechane km, koszt prądu (także na 100 km) i koszt tego dystansu na paliwie z oszczędnością. W dymku widać liczbę jazd, zużycie i koszt paliwa. Kliknięcie słupka zawęża okres do tego dnia albo miesiąca.
- Analiza → Trasy: najczęstsze trasy oraz wykresy zużycia według prędkości i temperatury liczą tylko jazdy z wybranego okresu.
- Analiza → Postoje: zamiast przycisków 7, 30 i 90 dni działa wspólny filtr okresu. Dłuższy okres jest pokazany miesiąc po miesiącu.
- Analiza → Inne: zestawienie kilometrów obejmuje miesiące wybranego okresu, a liczniki sumują ten okres.
- Analiza → Ładowania: kliknięcie słupka zawęża okres w Analizie, zamiast przechodzić na stronę Ładowania.
- Publiczne API v1: nowa trasa `GET /api/v1/drives/series` z parametrem `period` (albo `days`). Zwraca pola `period`, `from`, `to`, `bucket` (`day` albo `month`), `price_per_kwh_pln` i `data`: każdy dzień albo miesiąc okresu z polami `start`, `drives`, `distance_km`, `energy_kwh`, `wh_per_km`, `cost_pln`, `fuel_cost_pln`.

### Uwagi
- Koszt jazdy to energia zużyta w jazdach × średnia cena kWh z ładowań z ostatniego roku (tak samo jak przy pojedynczej jeździe).
- Wdrożenie: zwykłe git pull i docker compose up -d --build. Bez migracji.

## [0.33.0] - 2026-12-19

### Nowe
- Ładowania: wykres pokazuje teraz dane z okresu wybranego w filtrze, tak samo jak karty z podsumowaniem i lista ładowań. Okres do dwóch miesięcy (np. „Ten miesiąc”) jest pokazany dzień po dniu, a dłuższy (kwartał, półrocze, rok) miesiąc po miesiącu. Na słupkach są wartości energii (kWh) i kosztu (zł). Kliknięcie słupka zawęża widok do tego dnia albo miesiąca.
- Kolejność na stronie Ładowania: najpierw filtr okresu i podsumowanie, pod nim wykres, a niżej lista ładowań.
- Analiza → Ładowania: zakładka ma ten sam filtr okresu (domyślnie „Ten miesiąc”), a wykres i tabela pokazują wybrany okres.
- Publiczne API v1: nowa trasa `GET /api/v1/charges/series` z parametrem `period` (albo `days`). Zwraca pola `period`, `from`, `to`, `bucket` (`day` albo `month`) i `data`: każdy dzień albo miesiąc okresu z polami `start`, `charges`, `energy_added_kwh`, `dc_kwh`, `cost_pln`.

### Uwagi
- Wdrożenie: zwykłe git pull i docker compose up -d --build. Bez migracji.

## [0.32.0] - 2026-12-19

### Nowe
- Porównanie z autem spalinowym liczy się teraz po prawdziwych cenach paliwa. Raz w miesiącu Mileva pobiera średnią cenę benzyny 95 i diesla w wybranym kraju (Biuletyn Naftowy Komisji Europejskiej, ceny z podatkami, 27 krajów UE i średnia Unii).
- Każdy miesiąc w historii liczy się po cenie z tamtego miesiąca, więc nowe ceny nie zmieniają starszych wyliczeń. Dotyczy jazd, ładowań, Panelu i zestawienia miesięcznego w Analizie. Bieżący miesiąc, zanim się skończy, liczony jest po średniej z poprzedniego.
- Ustawienia → Porównanie z autem spalinowym: podajesz tylko średnie spalanie (domyślnie 8 l/100 km), rodzaj paliwa i kraj. Pod spodem widać średnie ceny z ostatnich miesięcy. Nadal można wpisać własną cenę ręcznie.
- W szczegółach jazdy obok spalania widać cenę litra użytą do porównania.
- Publiczne API v1: nowa trasa `GET /api/v1/fuel-prices` (zakres `history:read`) z ustawieniami porównania i średnimi miesięcznymi cenami (`price_pln_per_l`, `price_eur_per_l`, `eur_pln`, `weeks`). Jazdy (`GET /api/v1/drives`, `GET /api/v1/drives/{id}`) mają nowe pole `fuel_price_pln_per_l`. Pole `fuel_cost_pln` w jazdach, podsumowaniach i zestawieniu miesięcznym liczy się teraz po cenie z danego miesiąca.

### Uwagi
- Ceny pochodzą z pliku historii biuletynu (ok. 4,5 MB, energy.ec.europa.eu). Serwer sprawdza raz na dobę, czy ma już cenę za poprzedni miesiąc, i tylko wtedy pobiera plik (zwykle 1–3 razy na początku miesiąca, bo biuletyn z ostatniego poniedziałku wychodzi kilka dni później). Przy pierwszym uruchomieniu dopisuje średnie od 2015 roku (ok. 8 tys. wierszy). Zapisanych miesięcy nigdy nie nadpisuje.
- Złote liczone są po tygodniowym kursie euro z biuletynu, a ceny w euro dla innych krajów też przeliczane są na złote.
- Dotychczasowe ustawienia zostają: spalanie się nie zmienia, a wpisana wcześniej cena służy jako zapasowa, gdyby ceny z kraju nie dały się pobrać. Domyślnie włączone są średnie ceny z Polski.
- Wdrożenie: zwykłe git pull i docker compose up -d --build. Nowa migracja `019_fuel_prices.sql` (tabela `fuel_prices`). Serwer musi mieć dostęp do energy.ec.europa.eu. Zmienne opcjonalne: `FUEL_PRICES=off` wyłącza pobieranie, `FUEL_PRICES_URL` podmienia adres pliku.

## [0.31.0] - 2026-12-19

### Nowe
- Ładowania: nowy filtr okresu. Szybkie wybory to teraz Ten miesiąc, Ten kwartał, To półrocze i Ten rok. Strona zawsze otwiera się na bieżącym miesiącu.
- Obok jest lista „Konkretny okres”. Można w niej wybrać dowolny miesiąc, kwartał albo rok albo wpisać własny zakres dat od–do. Wybrany okres widać na przycisku listy, np. „III kwartał 2026”, a jego daty pod nagłówkiem „Podsumowanie”.
- Filtr jest wspólnym elementem aplikacji, więc w kolejnych wersjach trafi do pozostałych widoków z danymi z okresu.
- Publiczne API v1: parametr `period` w `GET /api/v1/charges/summary` i `GET /api/v1/stats/summary` przyjmuje nowe wartości: `this_quarter`, `this_half`, kwartał `RRRR-Q1`…`RRRR-Q4`, półrocze `RRRR-H1`/`RRRR-H2`, rok `RRRR` oraz dowolny zakres dni `RRRR-MM-DD..RRRR-MM-DD` (oba dni włącznie, najwyżej 10 lat). Dotychczasowe wartości działają jak wcześniej. Niemożliwy zakres (np. odwrócony) zwraca błąd 400.

### Uwagi
- Filtry „30 dni”, „90 dni”, „Rok”, „Poprzedni miesiąc” i „Poprzedni kwartał” zniknęły z interfejsu. Stare linki z `?period=last_month` nadal działają.
- Wdrożenie: zwykłe git pull i docker compose up -d --build. Bez migracji.

## [0.30.3] - 2026-12-18

### Poprawki
- Szczegóły auta, karta „Bateria według Tesli”: zamiast ogólnego „Brak uprawnień do tych danych” Mileva pisze teraz „Tesla nie udostępnia tych danych naszej aplikacji”. Ocenę stanu baterii (endpoint specyfikacji) Tesla udostępnia tylko wybranym partnerom. „Kondycja według Milevy” z telemetrii działa jak dotąd.

### Uwagi
- Nowy komunikat liczony jest przy odczycie, więc obejmuje też wcześniej zapisane odmowy Tesli (bez czekania na ponowne zapytanie). Inne źródła z błędem 403 mają dawny opis.
- Wdrożenie: zwykłe git pull i docker compose up -d --build. Bez migracji. Publiczne API bez nowych pól; w `sources[].error` dla `specs` pojawia się nowy tekst.

## [0.30.2] - 2026-12-18

### Poprawki
- Nowy film „Pierwsze kroki z Milevą” (ok. 3,5 min) pokazuje obecną wersję aplikacji: nazwę Mileva, zgodę na zapis lokalizacji, nowe menu, pobranie wyglądu aut z Tesli, dodawanie klucza na telefonie przez zakładkę „Więcej”, włączenie telemetrii oraz dodanie miejsc ładowania z cenami prądu, których Mileva używa w statystykach. Na koniec krótki przegląd: Panel z danymi, wykres ładowań w kolejnych miesiącach i zakładki w Analizie. Lektorem jest teraz Szymon, twórca Milevy. Film jest na Panelu, dopóki nie masz aut, i w Ustawieniach przy autach.

### Uwagi
- Film nagrany na lokalnej kopii aplikacji z danymi demo (konto anna@example.com, zmyślone VIN-y). Ekran logowania Tesli i odpowiedzi Fleet API (wygląd auta, klucz, telemetria) były w nagraniu podstawione. Film nie pokazuje funkcji administratora.
- Wdrożenie: zwykłe git pull i docker compose up -d --build. Bez migracji. Publiczne API bez zmian.

## [0.30.1] - 2026-12-18

### Poprawki
- Usunięcie konta (albo odłączenie Tesli z usunięciem historii) nie zostawia już VIN-u auta w statystykach kosztów administratora. Sumy zostają, ale zamiast VIN-u jest losowy identyfikator, po którym nie da się wskazać auta ani osoby.
- Jeśli po usunięciu konta auto nadal wysyła telemetrię (np. nie udało się jej wyłączyć w Tesli), Mileva nie zapisuje już tych danych. Wcześniej trafiały do bazy jako auto bez właściciela, niewidoczne dla nikogo.
- Ustawienia → Prywatność i dane: przy usuwaniu konta widać, że dane kasujemy od razu, a z kopii zapasowych znikają najpóźniej po 14 dniach.

### Uwagi
- Raz na dobę (i przy starcie serwera) Mileva sprząta dane bez właściciela: auta bez konta razem z historią, historię aut, których już nie ma, oraz VIN-y usuniętych aut w statystykach kosztów. Pierwsze uruchomienie usunie też takie dane z wcześniejszych usunięć kont; w logu serwera pojawi się wtedy wpis „sprzątanie danych bez właściciela”.
- Sygnały telemetrii z aut bez konta są nadal liczone w kosztach (Tesla je rozlicza), ale pod wspólnym identyfikatorem „bez-wlasciciela” zamiast VIN-u.
- Kopie zapasowe bez zmian: `scripts/backup.sh` trzyma 14 ostatnich codziennych kopii. Ten termin trzeba podać w polityce prywatności.
- Wdrożenie: zwykłe git pull i docker compose up -d --build. Bez migracji. Publiczne API bez zmian.

## [0.30.0] - 2026-12-18

### Nowe
- Ekrany ultraszerokie i 4K (od 2800 px szerokości, np. 3440×1440): zamiast powiększać zawartość, Panel pokazuje więcej danych naraz i zajmuje całą szerokość okna. Auto, sześć kart, ostatnie jazdy i ostatnie ładowania (po 8 pozycji zamiast 5) stoją w jednym rzędzie, a niżej mapa i statystyki z 30 dni. Na monitorze 3440×1440 cały Panel mieści się na jednym ekranie bez przewijania.
- Na tych ekranach pod statystykami 30 dni jest wykres kilometrów i zużycia w ostatnich 12 miesiącach (szczegóły w Analizie, zakładka Inne).

### Poprawki
- Na ekranach od 3200 px szerokości interfejs nie jest już powiększany o 40%.

### Uwagi
- Tylko zmiana w interfejsie. Wdrożenie: zwykłe git pull i docker compose up -d --build. Bez migracji. Publiczne API bez zmian: wykres korzysta z istniejącej trasy /api/stats/monthly (w API v1 te same dane są pod /api/v1/stats/monthly).

## [0.29.1] - 2026-12-18

### Poprawki
- Boczne menu: po rozwinięciu listy aut była widoczna tylko część listy, a procent baterii drugiego auta był ucięty. Lista mieści się teraz w całości w bocznym menu, pokazuje pełny VIN i ma pełne tło, więc pozycje menu nie prześwitują przez nią.

### Uwagi
- Tylko zmiana w stylach (CSS). Wdrożenie: zwykłe git pull i docker compose up -d --build. Bez migracji. Publiczne API bez zmian.

## [0.29.0] - 2026-12-18

### Nowe
- Ładowania: nowy wykres „Ładowania w kolejnych miesiącach”. Dla każdego miesiąca dwa słupki: dodana energia (kWh) i koszt (zł), z wartościami wypisanymi na słupkach. Kliknięcie słupka pokazuje ładowania z tego miesiąca. Na telefonie wykres obejmuje ostatnie 6 miesięcy, na komputerze 12.
- Ładowania: więcej filtrów okresu. Oprócz 30 dni, 90 dni i roku są teraz: Ten miesiąc, Poprzedni miesiąc, Poprzedni kwartał (ostatni pełny kwartał), Ten rok (od 1 stycznia) oraz wybór dowolnego miesiąca z listy. Pod nagłówkiem „Podsumowanie” widać zakres dat wybranego okresu.
- Ładowania: filtr okresu działa teraz na całą stronę. Karty podsumowania i lista ładowań pokazują ten sam okres. Wybrany okres jest w adresie strony, więc można do niego wrócić albo dodać go do zakładek.
- Analiza: raporty są pogrupowane w zakładkach. „Ładowania” (wykres miesięczny i tabela: liczba ładowań, energia, w tym DC, koszt i średnia cena za kWh), „Trasy” (najczęstsze trasy oraz zużycie a prędkość i temperatura), „Postoje” i „Inne” (zestawienie kilometrów miesiąc po miesiącu). Kliknięcie miesiąca w zakładce Ładowania otwiera listę ładowań z tego miesiąca.
- Publiczne API v1: nowa trasa `GET /api/v1/charges/summary` (podsumowanie ładowań: `energy_added_kwh`, `dc_kwh`, `charging_hours`, `cost_pln`, `avg_price_per_kwh_pln`, `efficiency_pct`, `loss_kwh`, `wh_per_km`, `km_equivalent`, `fuel_cost_pln`, `saved_pln`). Ta trasa i `GET /api/v1/stats/summary` przyjmują nowy parametr `period`: `this_month`, `last_month`, `last_quarter`, `this_year` albo miesiąc `RRRR-MM` (czas polski). Obie zwracają nowe pola `period`, `from` i `to`. Opis jest na stronie /api/docs.

### Uwagi
- Okresy kalendarzowe liczy serwer w czasie polskim (Europe/Warsaw). Wewnętrzne `/api/charges` i `/api/charges/summary` przyjmują `period` (lista ładowań również `days`).
- Wdrożenie: zwykłe git pull i docker compose up -d --build. Bez migracji.

## [0.28.0] - 2026-12-18

### Nowe
- Boczne menu: funkcje administratora (Użytkownicy i Zapytania do Tesli) są teraz w osobnej sekcji „Administrator” na dole menu, oddzielone od funkcji dostępnych dla każdego użytkownika. Zapytania do Tesli mają własną pozycję w menu. Zwykły użytkownik tej sekcji nie widzi.
- Telefon: w dolnym pasku są teraz Panel, Jazdy, Ładowania, Analiza i nowa zakładka „Więcej”. Otwiera listę pozostałych stron (Bateria, Aktywność, Oprogramowanie, Ustawienia, Co nowego) oraz, dla administratora, osobną sekcję „Administrator”. Dzięki temu na telefonie dostępne są wszystkie zakładki z bocznego menu, a nie tylko pięć głównych.

### Uwagi
- Tylko zmiana w interfejsie. Wdrożenie: zwykłe git pull i docker compose up -d --build. Bez migracji. Publiczne API bez zmian (zmiana nie pokazuje ani nie zbiera nowych danych).

## [0.27.0] - 2026-12-18

### Nowe
- Interfejs dopasowuje się do dużych monitorów i wykorzystuje wolne miejsce na dane, zamiast zostawiać puste pasy po bokach. Na laptopach, tabletach i telefonach wygląd się nie zmienia.
- Full HD (od 1600 px szerokości): Panel ma 4 kolumny kart, mapa z zasięgiem stoi obok statystyk z 30 dni, a pod nimi pojawiają się nowe karty „Ostatnie jazdy” i „Ostatnie ładowania” (po 5 pozycji, kliknięcie otwiera szczegóły). Wykresy na stronach Bateria, Analiza i Aktywność układają się parami obok siebie, a w szczegółach jazdy mapa trasy jest obok wykresów.
- 2K (od 2200 px): Panel ma 5 kolumn z większą kartą auta, a dół Panelu trzy kolumny: mapa, statystyki 30 dni i ostatnie jazdy z ładowaniami. Mapy i wykresy są wyższe.
- 4K (od 3200 px, czyli monitor 4K bez skalowania w systemie): układ jak w 2K, ale całość jest powiększona, żeby tekst i liczby były czytelne z normalnej odległości. Monitor 4K ze skalowaniem 150% lub 200% dostaje automatycznie układ 2K albo Full HD.

### Uwagi
- Tylko zmiana w interfejsie. Wdrożenie: zwykłe git pull i docker compose up -d --build. Bez migracji. Publiczne API bez zmian: karty ostatnich jazd i ładowań korzystają z istniejących danych (w API v1 są już jako /api/v1/drives i /api/v1/charges).

## [0.26.4] - 2026-12-18

### Poprawki
- Animacja iskier na ekranie logowania zatrzymywała się po kilku sekundach. Gdy przy obrocie sieci któryś punkt trafiał za „kamerę”, rysowanie kończyło się błędem i tło zamierało. Takie punkty są teraz pomijane, a pojedynczy błąd rysowania nie zatrzyma już animacji.

### Uwagi
- Tylko zmiana w interfejsie. Wdrożenie: zwykłe git pull i docker compose up -d --build. Bez migracji. Publiczne API bez zmian.

## [0.26.3] - 2026-12-18

### Poprawki
- Statystyki API, tabela „Według rodzaju danych”: długie nazwy pól telemetrii (np. przy Oprogramowaniu) rozpychały tabelę, przez co kolumny Koszt i Udział wychodziły poza kartę. Lista pól zawija się teraz do kolejnej linii i tabela mieści się w karcie.
- Na telefonie lista pól i adres e-mail pod nazwą w tabelach-kartach są teraz pod tytułem, a nie obok niego.

## [0.26.2] - 2026-12-17

### Poprawki
- Po przewinięciu jednej zakładki w dół i przejściu na inną (np. na Panel) nowa strona otwierała się w połowie, na wysokości mapy, zamiast od góry. Teraz każde przejście z menu albo linku zaczyna się od góry strony, na komputerze i na telefonie. Przycisk Wstecz w przeglądarce dalej wraca w miejsce, w którym się było.

### Uwagi
- Tylko zmiana w interfejsie. Wdrożenie: zwykłe git pull i docker compose up -d --build. Bez migracji. Publiczne API bez zmian.

## [0.26.1] - 2026-12-17

### Poprawki
- Wizualizacja auta z konfiguratora Tesli czasem się nie pokazywała (puste pole z poświatą), najczęściej po przejściu z Panelu do Ustawień albo do szczegółów auta. Obrazek był już w pamięci przeglądarki i wczytywał się szybciej, niż aplikacja zaczynała na niego czekać, więc zostawał niewidoczny. Teraz auto pokazuje się zawsze.

## [0.26.0] - 2026-12-17

### Nowe
- Ładowania: prostszy widok energii. Zamiast dwóch liczb „z sieci → do baterii” każde ładowanie pokazuje jedną wartość: dodaną energię w kWh. Kafelek w podsumowaniu też nazywa się teraz „Dodana energia”.
- Usunięta sprawność ładowania (kolumna w tabeli i kafelek w podsumowaniu), bo opierała się na szacunku energii w baterii i bywała myląca.

### Uwagi
- Koszt prądu i porównanie z paliwem liczą się jak dotąd z energii dodanej (licznik auta), więc kwoty się nie zmieniają.
- Publiczne API v1 bez zmian: pola battery_added_kwh i efficiency_pct w /api/v1/.../charges zostają (zasada zgodności wstecz).
- Wdrożenie: zwykłe git pull i docker compose up -d --build. Bez migracji.

## [0.25.0] - 2026-12-17

### Nowe
- Nowa nazwa i logo: aplikacja nazywa się teraz Mileva (mile + EV). Napis MILEVA ma litery narysowane od zera, w kursywie: EV w gradiencie Zorzy, a ostatnie A to droga z linią środkową. Nowa ikona aplikacji to monogram „mEV” na ciemnym kafelku.
- Nazwa Mileva jest w menu, na ekranie logowania, w tytule karty, w ikonie na ekranie początkowym, w powiadomieniach i we wszystkich tekstach po polsku i po angielsku.
- Publiczne API: dokumentacja i opis OpenAPI nazywają się „Mileva API v1”. Nowe klucze API zaczynają się od „mlv_”. Klucze utworzone wcześniej („evk_”) działają dalej bez zmian.

### Uwagi
- Przy nowym włączeniu 2FA aplikacja uwierzytelniająca pokaże nazwę Mileva; wcześniej dodane wpisy zostają pod starą nazwą i działają dalej.
- Nazwa aplikacji w koncie Tesla Developer (ekran logowania Tesli, klucz w aucie) i film „Pierwsze kroki” mówią jeszcze „Iskra”.
- Plik mapy zmienił nazwę na data/maps/mileva.pmtiles. Przy wdrożeniu przed przebudową uruchom `MAP_RENAME_ONLY=1 scripts/maps.sh` (tylko przenosi istniejący evoke.pmtiles, nic nie pobiera); bez tego mapy będą puste.
- Mileva i mapy (#28) trafiły do main w tym samym czasie z numerem 0.24.0; zmiana nazwy ma teraz numer 0.25.0.
- Wdrożenie: zwykłe git pull i docker compose up -d --build. Bez migracji.

## [0.24.0] - 2026-12-17

### Nowe
- Nowe mapy: podkład Protomaps (dane OpenStreetMap) w granatowym stylu dopasowanym do wyglądu aplikacji. Mapy są ostrzejsze, a nazwy miejsc pokazują się w języku aplikacji.
- Większa prywatność: mapa ładuje się z serwera EVoke, więc ani położenie auta, ani oglądany fragment mapy nie trafiają do zewnętrznego dostawcy map.

### Uwagi
- Kafelki tile.openstreetmap.org (nieprzeznaczone do użytku komercyjnego) zastąpił plik PMTiles na serwerze: data/maps/evoke.pmtiles, serwowany przez Caddy pod /maps/. Plik przygotowuje scripts/maps.sh (domyślnie Polska z marginesem; inne obszary przez MAP_BBOX). Opis w docs/serwer.md, sekcja 6a.
- Wdrożenie: git pull, potem ./scripts/maps.sh --dry-run (rozmiar i wolne miejsce), ./scripts/maps.sh i docker compose up -d --build (Caddy dostaje nowy katalog i konfigurację). Bez pliku mapy trasy rysują się na pustym tle.
- CSP: obrazki tylko z naszej domeny i serwera wizualizacji Tesli (zamiast dowolnego https).
- Bez zmian w bazie i w publicznym API.

## [0.23.0] - 2026-12-17

### Nowe
- Aplikacja po angielsku. Język wybiera się sam według języka przeglądarki: polski dla przeglądarki po polsku, angielski dla każdej innej.
- Przełącznik PL / EN: w bocznym menu obok numeru wersji, w Ustawieniach (nowa sekcja „Język aplikacji”) i na ekranie logowania. Wybór zostaje zapamiętany na tym urządzeniu.
- Po angielsku są wszystkie ekrany, komunikaty błędów z serwera, wskazówki pod krzywą ładowania, szczegóły auta oraz daty i liczby w angielskim formacie.

### Uwagi
- Historia zmian („Co nowego”) i treść powiadomień push zostają po polsku; w wersji angielskiej „Co nowego” pokazuje o tym informację.
- Wybór języka jest trzymany tylko w przeglądarce (localStorage), więc nie dochodzą nowe dane ani trasy publicznego API.
- Nowy tekst w interfejsie owijamy w t('...') i dopisujemy tłumaczenie w web/src/i18n.en.ts. Brakujące tłumaczenia pokazuje `cd web && npm run i18n:check`.

## [0.22.1] - 2026-12-17

### Poprawki
- Kliknięcie logo EVoke w lewym górnym rogu (menu boczne na komputerze, górny pasek na telefonie) otwiera Panel.

## [0.22.0] - 2026-12-17

### Administrator
- Panel Użytkownicy ma dwie zakładki: „Konta” (zakładanie kont i lista użytkowników z liczbą zapytań i kosztem w tym miesiącu) oraz „Zapytania do Tesli” (statystyki, wykres i koszty Fleet API). Zakładka zapytań ma własny adres /admin/api.
- W Ustawieniach → Administracja jest osobny skrót do zapytań do Tesli.

### Uwagi
- Tylko zmiana widoku panelu administratora: bez migracji i bez zmian w publicznym API.
- Wdrożenie: zwykłe git pull i docker compose up -d --build.

## [0.21.0] - 2026-12-17

### Nowe
- Na Panelu pod zdjęciem auta nowy przycisk „Pokaż szczegóły”. Otwiera stronę ze wszystkim, co wiemy o aucie.
- Auto według numeru VIN: model, nadwozie, strona kierownicy, napęd (liczba silników, Performance), rodzaj baterii (LFP albo NMC), rok, fabryka i numer seryjny.
- Konfiguracja fabryczna: wersja, lakier, felgi, wnętrze, Autopilot i pełna lista kodów opcji z nazwami.
- Bateria według Tesli: stan baterii (SoH) i pojemność wyliczone przez Teslę, obok pojemności z telemetrii i kondycji liczonej przez aplikację, oraz zalecany limit ładowania dla Twojej chemii ogniw.
- Gwarancja: każda gwarancja auta z datą i przebiegiem końca oraz tym, ile jeszcze zostało.
- Serwis: czy auto jest teraz w serwisie, historia wizyt z listą prac i kosztem oraz ostatnie alerty auta.
- Oprogramowanie: notatki Tesli do zainstalowanej wersji („Co nowego”).
- Wyposażenie i ustawienia: m.in. komputer Autopilota (HW3/HW4), wentylowane fotele, elektryczna klapa, maks. prąd ładowania AC, zalecane ciśnienie w oponach, HomeLink.
- Całe życie auta: przebieg, energia naładowana i zużyta od nowości, udział szybkich ładowarek, odzysk z rekuperacji, a także jazdy, ładowania i koszt prądu od dodania auta.
- Publiczne API: GET /api/v1/vehicles/{vin}/details zwraca te same dane (opis w dokumentacji API).

### Administrator
- Panel administratora → Według rodzaju danych: nowy wiersz „Szczegóły auta (gwarancja, serwis, specyfikacja)”. Specyfikacja ze stanem baterii kosztuje 0,10 USD za udany wynik i jest tak liczona w kosztach.

### Uwagi
- Migracja 018_vehicle_details dodaje tabelę vehicle_details_cache. Odpowiedzi Tesli są w niej trzymane i pobierane ponownie dopiero, gdy się zestarzeją: gwarancja i historia serwisu co tydzień, status serwisu, alerty i wyposażenie co dobę, notatki po każdej aktualizacji, specyfikacja raz w miesiącu. Dane pobieramy tylko przy otwarciu widoku, bez budzenia auta. Szacunkowo kilka centów miesięcznie na auto.
- Specyfikacja (endpoint specs) wymaga tokenu partnera. Jeśli Tesla nie udostępnia jej w regionie EU, widok pokaże „Tesla nie ma tych danych”, a reszta działa normalnie.
- Wdrożenie: zwykłe git pull i docker compose up -d --build.

## [0.20.0] - 2026-12-17

### Nowe
- Publiczne API (v1) do integracji: dane Twoich aut z EVoke we własnych aplikacjach, skryptach, Home Assistant czy arkuszach. Dostęp tylko do odczytu i tylko do własnych aut.
- Ustawienia → Klucze API: tworzenie kluczy z nazwą, wyborem zakresów (auta, historia, położenie osobno) i datą ważności, lista z ostatnim użyciem i unieważnianie. Klucz widać tylko raz, a do jego utworzenia trzeba podać hasło.
- Trasy: konto i klucz, lista aut i jedno auto ze stanem na żywo, stan baterii, strumień zmian na żywo, jazdy i ładowania (ze stronicowaniem, punktami trasy i krzywą ładowania), podsumowanie okresu, zestawienie miesięczne i zapisane miejsca.
- Pełna dokumentacja pod /api/docs (szybki start, zakresy, limity, błędy, przykłady w curl, JavaScript, Pythonie i dla Home Assistant) oraz opis OpenAPI 3.1 pod /api/v1/openapi.json do Postmana i generatorów klientów.
- Limit 60 zapytań na minutę na klucz (z nagłówkami RateLimit) i ochrona przed zgadywaniem kluczy.

### Uwagi
- Migracja 017 dodaje tabelę api_keys (w bazie tylko skrót SHA-256 klucza). Wdrożenie: zwykłe git pull i docker compose up -d --build.
- Każda nowa funkcja od tej wersji dostaje od razu trasę i dokumentację w API v1 (zasady w CLAUDE.md, pilnuje tego test).

## [0.19.0] - 2026-12-17

### Nowe
- Nowa nazwa i logo: aplikacja nazywa się teraz EVoke. Logotyp ma litery EV w gradiencie Zorzy, rozcięte błyskawicą, a ikona to kafelek z tym samym EV.
- Nowe logo jest w menu bocznym, na ekranie logowania, w ikonie karty przeglądarki i ikonie aplikacji na ekranie początkowym.
- Animacje tła płyną wolniej i spokojniej: sieć iskier na ekranie logowania (ok. 2,5 raza wolniej) i zorza w tle aplikacji.
- Sieć iskier na ekranie logowania jest teraz trójwymiarowa: punkty leżą w przestrzeni, która powoli się obraca (pełny obrót ok. 4 minut), bliższe są większe i jaśniejsze, a ruch kursora lekko przechyla całą scenę.
- Wszystkie teksty w aplikacji, powiadomienia, kody zapasowe i nazwa w aplikacji uwierzytelniającej (przy nowym włączeniu 2FA) mówią „EVoke” zamiast „Iskra”.

### Uwagi
- Film „Pierwsze kroki” i nazwa aplikacji w koncie Tesla Developer (widoczna przy logowaniu do Tesli i przy kluczu w aucie) nadal mówią „Iskra”. Nazwę u Tesli zmienia się na developer.tesla.com.
- Na iPhonie ikona na ekranie początkowym zmieni się po usunięciu i ponownym dodaniu aplikacji.
- Wdrożenie: zwykłe git pull i docker compose up -d --build.

## [0.18.1] - 2026-12-17

### Poprawki
- Panel administratora → Według rodzaju danych: wiersz „Pozostałe” nazywa się teraz „Pozostałe, bez podziału”. Trafiają do niego sygnały, których nie da się przypisać do konkretnego pola (np. policzone przed wersją 0.17.0).

## [0.18.0] - 2026-12-17

### Nowe
- Koszty Fleet API w panelu administratora są w złotych, przeliczone po średnim kursie dolara z NBP (kurs i jego data są podane pod statystykami).
- Na liście kont nowa kolumna „Koszt w tym miesiącu”: szacowany koszt zapytań i telemetrii każdego użytkownika od początku bieżącego miesiąca.
- W kolumnie „Zapytania API” pod sumą widać teraz liczbę zapytań z bieżącego miesiąca (zamiast z ostatnich 30 dni).

### Uwagi
- Serwer pobiera kurs z api.nbp.pl raz na 6 godzin. Gdy NBP nie odpowiada, używa ostatniego znanego kursu (a bez niego kursu z 16.12.2026: 4,167 zł). Zmienna USD_PLN_RATE w .env ustawia stały kurs.
- Wdrożenie: zwykłe git pull i docker compose up -d --build.

## [0.17.0] - 2026-12-17

### Nowe
- Panel administratora → Zapytania do API Tesli: szacowany koszt według cennika Tesli (sygnały telemetrii $1 za 150 000, dane $1 za 500, komendy $1 za 1000, wybudzenia $1 za 50).
- Koszt za wybrany okres z podziałem na telemetrię, dane, komendy i wybudzenia oraz koszt bieżącego miesiąca po odjęciu rabatu Tesli ($10 miesięcznie).
- Nowa tabela „Według rodzaju danych”: ile kosztują jazdy i lokalizacja, bateria, ładowanie, zamki i szyby, temperatury, opony, oprogramowanie, wygląd auta, konfiguracja klucza i telemetrii oraz lista aut. Przy każdym rodzaju widać najczęściej wysyłane pola telemetrii.
- Koszt przy każdym użytkowniku (z udziałem w całości) i przy każdym adresie Fleet API.

### Uwagi
- Migracja 016 dodaje tabelę telemetry_fields_daily (sygnały telemetrii na dzień, auto i pole). Podział na rodzaje danych liczy się od tej wersji; wcześniejsze sygnały są w wierszu „Pozostałe”.
- Koszt jest szacunkiem: płatne są zapytania z kodem odpowiedzi poniżej 500, odświeżenia tokenów nie są w cenniku Fleet API.
- Wdrożenie: zwykłe git pull i docker compose up -d --build.

## [0.16.0] - 2026-12-17

### Nowe
- Panel administratora → Zapytania do API Tesli: ile zapytań Iskra wysłała do Tesli w wybranym okresie (dziś, 7 dni, 30 dni, ten i poprzedni miesiąc, 90 dni albo własne daty), z wykresem dzień po dniu.
- Podział na użytkowników: kto wygenerował ile zapytań (dane, komendy, wybudzenia, odświeżenia tokenów), ile z nich zakończyło się błędem i ile sygnałów telemetrii wysłały jego auta.
- Lista najczęściej odpytywanych adresów Fleet API z liczbą błędów i średnim czasem odpowiedzi.
- Na liście kont nowa kolumna „Zapytania API”: suma zapytań każdego użytkownika od początku liczenia i z ostatnich 30 dni.

### Uwagi
- Liczenie zaczyna się od tej wersji; wcześniejszych zapytań Iskra nie zapisywała.
- Migracja 015 dodaje tabele api_calls (każde zapytanie do Tesli) i telemetry_daily (sygnały telemetrii na dzień i auto). Wpisy starsze niż 400 dni są usuwane automatycznie.
- Wdrożenie: zwykłe git pull i docker compose up -d --build.

## [0.15.1] - 2026-12-16

### Bezpieczeństwo
- Wylogowanie naprawdę kończy sesję: skopiowane wcześniej ciasteczko tej sesji przestaje działać. Inne Twoje urządzenia zostają zalogowane.
- Przeglądarka dostaje nagłówki bezpieczeństwa: Iskry nie da się osadzić w ramce na cudzej stronie, nie uruchomi się skrypt z obcej domeny, a połączenie zawsze idzie przez HTTPS.
- Zgadywanie kodów weryfikacji dwuetapowej jest coraz wolniejsze: każda kolejna blokada konta po 5 błędnych kodach trwa dwa razy dłużej (do 24 godzin).
- Powiadomienia push można zapisać tylko z adresem usługi powiadomień przeglądarki (Google, Mozilla, Apple, Microsoft).
- Dokładniejsze sprawdzanie danych przy dodawaniu miejsc (nazwa do 80 znaków, poprawne współrzędne, promień i cena).
- Błędy bazy danych nie pokazują już szczegółów technicznych, a dane z API nie są zapisywane w pamięci podręcznej przeglądarki.

### Uwagi
- Migracja 014 dodaje tabelę revoked_sessions (wylogowane sesje do końca ich ważności).
- Kod autoryzacji Tesli nie trafia już do logów serwera (logi zapisują adresy bez parametrów).
- scripts/backup.sh zapisuje nowe kopie bazy z uprawnieniami tylko dla właściciela. Starsze kopie: chmod 600 backups/*.sql.gz.
- Wdrożenie: zwykłe git pull i docker compose up -d --build.

## [0.15.0] - 2026-12-16

### Nowe
- Zgoda na zapis lokalizacji. Po zalogowaniu Iskra zapyta, czy może zapisywać położenie Twoich aut. Bez zgody nadal widzisz baterię, ładowania, przebieg i zużycie energii (jazdy liczone z licznika), ale bez map, miejsc i powiadomienia o deszczu.
- Ustawienia → Prywatność i dane: wycofanie zgody na lokalizację (z opcją usunięcia całej historii położenia), pobranie wszystkich swoich danych w jednym pliku i usunięcie konta.
- Usunięcie konta wymaga hasła, a przy włączonej weryfikacji dwuetapowej także kodu. Auta przestają wtedy wysyłać dane do Iskry, a cała historia znika.
- Odłączając konto Tesli, możesz od razu usunąć historię aut. Auta przestają też wysyłać dane do Iskry.

### Bezpieczeństwo
- Klucze dostępu do kont Tesla i sekrety weryfikacji dwuetapowej są w bazie zaszyfrowane (AES-256-GCM). Sama kopia bazy nie wystarcza już do dostępu do aut.

### Administrator
- Usunięcie konta w panelu administratora wyłącza też telemetrię w autach tego konta, żeby nie płacić Tesli za dane, których nikt nie zobaczy.
- Każdy użytkownik musi raz wyrazić lub odmówić zgody na lokalizację. Do czasu decyzji Iskra nie zapisuje położenia jego aut, więc warto poprosić innych użytkowników o zalogowanie się po aktualizacji.

### Uwagi
- Migracja 013 dodaje kolumny users.location_consent i users.location_consent_at. Przy starcie serwer szyfruje zapisane tokeny i sekrety 2FA (jednorazowo, w logu pojawi się „zaszyfrowano zapisane sekrety”) i czyści starą tabelę tesla_tokens.
- Nowa opcjonalna zmienna DATA_KEY w .env (openssl rand -base64 32). Jeśli chcesz osobny klucz szyfrowania, dopisz ją przed wdrożeniem tej wersji. Bez niej klucz powstaje z SESSION_SECRET, więc SESSION_SECRET nie wolno już zmieniać (trzeba by ponownie połączyć konta Tesli).
- Wdrożenie: zwykłe git pull i docker compose up -d --build. Konfiguracji telemetrii nie trzeba wysyłać ponownie.

## [0.14.0] - 2026-12-16

### Nowe
- Krzywa ładowania. Kliknij ładowanie na liście w zakładce Ładowania, a zobaczysz, jak zmieniała się moc wraz z poziomem baterii, moc i poziom baterii w czasie oraz najważniejsze liczby: szczyt mocy i przy jakim poziomie baterii, średnią moc, czas 10 → 80% i temperaturę baterii.
- Porównanie z Twoim typowym ładowaniem: na wykresie widać przerywaną linią, jak zwykle ładuje się Twoje auto (osobno DC i AC), a kafelek pokazuje, o ile procent dane ładowanie było szybsze lub wolniejsze w tym samym zakresie baterii.
- Krótkie wnioski pod liczbami, np. że zimna bateria ograniczyła moc, od jakiego poziomu moc wyraźnie spada albo jakie napięcie, prąd i liczba faz ograniczały ładowanie AC.
- Na stronie Ładowania nowa sekcja „Krzywa ładowania”: typowa krzywa DC Twojego auta, najwyższa moc DC, typowy czas 10 → 80% i typowa moc AC.
- Iskra zapisuje teraz moc, poziom baterii, napięcie, prąd i temperaturę co 20 sekund w trakcie każdego ładowania. Ładowania sprzed tej wersji mają krzywą przybliżoną z odczytów co 10 minut.

### Uwagi
- Migracja 012 dodaje tabelę charge_samples (próbki co ok. 20 s w trakcie ładowania, kasowane razem z ładowaniem). Wdrożenie: zwykłe git pull i docker compose up -d --build. Konfiguracji telemetrii nie trzeba wysyłać ponownie, bo Iskra korzysta z pól, które auto już wysyła.
- Poprawiony nagłówek wersji 0.13.1 w historii zmian (jej punkty pokazywały się pod 0.13.2).

## [0.13.2] - 2026-12-15

### Poprawki
- Prognoza żywotności baterii nie pokazuje już tysięcy lat. Przy świeżo podłączonym aucie Iskra dzieliła kilka dni ładowań przez 90 dni, przez co tempo zużywania cykli wychodziło kilkadziesiąt razy za małe. Teraz liczy tempo z rzeczywistego okresu danych, a dopóki nie ma 14 dni historii, pokazuje „zbieram dane”.
- Kilometry na cykl (i przebieg na koniec) liczymy z całego życia auta: przebieg podzielony przez dotychczasowe cykle, zamiast z kilku ostatnich dni.

## [0.13.1] - 2026-12-15

### Poprawki
- Wizualizacja z Tesli pokazuje się także w autach, dla których wcześniej wybrano zdjęcie w Ustawieniach. To zdjęcie zostaje jako zapas, gdy obrazek z Tesli się nie wczyta. Wolisz zdjęcie? Wybierz je w Ustawieniach → Auta → Wygląd.
- Starsze auta (np. Model 3 z 2019 roku) też dostają wizualizację z Tesli, w innym ujęciu.

### Uwagi
- Migracja 011 dodaje kolumnę vehicles.tesla_image (domyślnie włączona).

## [0.13.0] - 2026-12-15

### Nowe
- Panel pokazuje teraz Twoje auto tak, jak w aplikacji Tesli: w Twoim kolorze, z Twoimi felgami i w Twojej wersji. Iskra pobiera te dane z Tesli, a obrazek rysuje konfigurator Tesli.
- Ustawienia → Auta → Wygląd: podgląd wizualizacji z nazwą lakieru i przycisk „Pobierz wygląd z Tesli”. Jeśli wolisz zdjęcie, wybierz je z listy jak dotąd.
- Gdy Tesla nie poda wyglądu auta albo obrazek się nie wczyta, zostaje zdjęcie z Wikimedia Commons.

### Uwagi
- Wdrożenie: zwykłe git pull i docker compose up -d --build. Migracja 010 dodaje w tabeli vehicles kolumny option_codes, vehicle_config i look_checked_at.
- Kody opcji pochodzą z Fleet API /api/1/dx/vehicles/options (nie budzi auta). Gdy ta lista nie ma lakieru, Iskra pyta o vehicle_config, ale tylko gdy auto jest online. Serwer sprawdza wygląd sam: 20 s po starcie, potem co 30 minut dla aut bez danych i raz na 30 dni dla pozostałych.
- Obrazek ładuje przeglądarka bezpośrednio z static-assets.tesla.com (bez nagłówka Referer, bez VIN w adresie). To nieoficjalny adres Tesli, a obrazki należą do Tesli: do prywatnego użytku.

## [0.12.0] - 2026-12-15

### Nowe
- Weryfikacja dwuetapowa przy logowaniu. Włączysz ją w Ustawieniach → Moje konto: skanujesz kod QR aplikacją uwierzytelniającą na telefonie (Google Authenticator, Microsoft Authenticator, 1Password i inne) i od tej pory przy logowaniu oprócz hasła wpisujesz 6-cyfrowy kod z aplikacji.
- 10 jednorazowych kodów zapasowych na wypadek, gdy nie masz przy sobie telefonu. Nowe kody wygenerujesz w Ustawieniach.
- „Zapamiętaj to urządzenie na 30 dni”: na swoim telefonie czy komputerze nie musisz wpisywać kodu przy każdym logowaniu. Zmiana hasła unieważnia zapamiętane urządzenia.

### Administrator
- Panel „Użytkownicy” pokazuje, kto ma włączoną weryfikację dwuetapową (znaczek 2FA), i pozwala ją wyłączyć użytkownikowi, który zgubił telefon i kody zapasowe.
- Po 5 błędnych kodach logowanie na dane konto jest wstrzymane na 5 minut.

### Uwagi
- Wdrożenie: zwykłe git pull i docker compose up -d --build. Migracja 009 dodaje kolumny 2FA w tabeli users. Nowa zależność serwera: qrcode.

## [0.11.1] - 2026-12-15

### Poprawki
- Ładowania: bardzo krótkie wpięcie kabla (np. 30 sekund) nie pokazuje już energii „z sieci” z poprzedniego ładowania. Auto wysyła licznik energii z ładowarki najwyżej raz na minutę, więc przy krótkiej sesji zostawała stara wartość. Teraz, gdy licznik się nie zmienił, Iskra bierze przyrost energii w baterii. Błędne wpisy z przeszłości zostały poprawione.
- Ładowania: energia z sieci jest brana z licznika zgodnego z rodzajem ładowarki (AC dla domowej, DC dla szybkiej), a nie z większego z dwóch.

## [0.11.0] - 2026-12-15

### Nowe
- Automatyczne wylogowanie po 15 minutach bez aktywności (bez ruchu myszy, klawiatury i dotyku). Liczy się aktywność we wszystkich kartach Iskry na danym urządzeniu. Po powrocie do uśpionego telefonu lub komputera wylogowanie następuje od razu, jeśli minęło więcej czasu. Na ekranie logowania widać, dlaczego trzeba zalogować się ponownie.

## [0.10.2] - 2026-12-15

### Poprawki
- Panel: po przełączeniu na auto bez jazd karta „Ostatnia jazda” nie pokazuje już jazdy poprzedniego auta.

## [0.10.1] - 2026-12-15

### Poprawki
- Film „Pierwsze kroki z Iskrą” ma teraz lektorkę, która czyta instrukcję krok po kroku, i cichą muzykę w tle. Numery VIN aut w filmie są rozmyte.

## [0.10.0] - 2026-12-14

### Nowe
- Film „Pierwsze kroki z Iskrą” (2 min): jak połączyć konto Tesli, dodać klucz Iskry w aucie i włączyć telemetrię. Jest na Panelu, dopóki nie masz aut, i w Ustawieniach przy autach.

## [0.9.2] - 2026-12-14

### Poprawki
- Wybór auta: auta bez nadanej nazwy pokazują model (np. „Model 3”) zamiast pustego pola.

## [0.9.1] - 2026-12-14

### Poprawki
- Logowanie: pole loginu nie wymaga już znaku „@”, więc da się zalogować loginem „admin”.

## [0.9.0] - 2026-12-14

### Nowe
- Własne konto w Iskrze: logujesz się swoim adresem e-mail i hasłem. Przy pierwszym logowaniu ustawiasz własne hasło. E-mail i hasło zmienisz w Ustawieniach (Moje konto).
- Każdy widzi wyłącznie swoje auta i ich historię: jazdy, ładowania, baterię, statystyki, miejsca, ustawienia i powiadomienia.
- Ustawienia → Auta: dodanie klucza Iskry do auta jednym linkiem i przycisk „Włącz telemetrię”, ze sprawdzaniem, czy klucz jest dodany i czy auto pobrało konfigurację.
- Konto Tesli można odłączyć w Ustawieniach; historia aut zostaje.
- Nowy ekran logowania: animowana sieć świecących punktów, po której biegną iskry (reaguje na kursor, kliknięcie wypuszcza serię iskier).
- Nowe logo aplikacji, także jako ikona na telefonie i w karcie przeglądarki.

### Administrator
- Panel „Użytkownicy” (menu boczne i Ustawienia → Administracja): zakładanie kont z hasłem startowym, nowe hasło, blokowanie i usuwanie kont razem z autami i historią.
- Pierwsze uruchomienie zakłada konto administratora z loginem z ADMIN_EMAIL (domyślnie „admin”, do zmiany na swój e-mail w Ustawieniach) i dotychczasowym hasłem APP_PASSWORD. Wszystkie dotychczasowe auta, tokeny Tesli, miejsca, ustawienia i urządzenia z powiadomieniami trafiają na to konto.
- Auto może mieć w Iskrze tylko jednego właściciela; auto przypisane już do innego konta nie zostanie dodane drugiej osobie.
- Telemetrię każdego auta konfigurujemy tokenem jego właściciela, także w npm run configure-telemetry. Koszty Fleet API za auta wszystkich użytkowników idą na jedno konto deweloperskie Tesli.
- Zmiana hasła, blokada lub reset hasła wylogowują użytkownika ze wszystkich urządzeń.

## [0.8.0] - 2026-12-14

### Nowe
- Porównanie z autem spalinowym: koszt paliwa na tym samym dystansie i oszczędność w jazdach, ładowaniach, na Panelu i w zestawieniu miesięcznym. Cenę paliwa i spalanie ustawiasz w Ustawieniach.
- Jazdy: filtry (dystans od–do, daty, miejsce), sortowanie oraz rekordy, w tym najdłuższy odcinek bez ładowania.
- Szczegóły jazdy: koszt prądu i koszt tej samej trasy na paliwie.
- Ładowania: sprawność (energia z sieci a dodana do baterii), dodany zasięg, podsumowanie za 30 dni, 90 dni lub rok.
- Ładowania: ręczna zmiana kosztu sesji (kwota albo cena za kWh), np. dla Superchargera i ładowarek publicznych.
- Panel: mapa zasięgu z obecnego poziomu baterii (w jedną stronę oraz tam i z powrotem), liczona z Twojego średniego zużycia.
- Panel: ciśnienie w oponach z ostrzeżeniem o zbyt niskim lub nierównym ciśnieniu.
- Oprogramowanie: aktualna wersja, oczekująca aktualizacja z postępem pobierania i historia aktualizacji auta.
- Bateria: prognoza żywotności (ile lat i kilometrów do 1500 cykli przy obecnym tempie).
- Powiadomienia push na telefon i komputer: auto niezamknięte, deszcz przy otwartych szybach, nowa aktualizacja oprogramowania.
- Aktywność: oś czasu (online, sen, jazdy, ładowania) i wykresy baterii dla dowolnego zakresu dat.

### Uwagi
- Opony, szyby i postęp aktualizacji wymagają ponownego wysłania konfiguracji telemetrii (configureTelemetry).

## [0.7.0] - 2026-12-13

### Nowe
- Panel: prawdziwe zdjęcia aut z Wikimedia Commons: Model 3 Highland, Model Y (2020–2024) i Model Y Juniper (od 2025), z podpisem autora i licencji.
- Zdjęcie dobierane automatycznie po modelu i roczniku z numeru VIN; w Ustawieniach można wybrać inne.
- Serwer prosi auto o typ modelu (po ponownej konfiguracji telemetrii).

## [0.6.0] - 2026-12-13

### Nowe
- Analiza: wykres postojów, czyli ile godzin zaparkowane auto spało, a ile było wybudzone, każdego dnia.
- Ubytek baterii na postoju (drenaż): % i km zasięgu na dobę, łącznie stracone kWh i lista ostatnich postojów.
- Przełącznik okresu 7, 30 albo 90 dni.
- Serwer zapisuje odtąd każde połączenie i rozłączenie auta, więc wykres snu zbiera dane od tej wersji.

## [0.5.0] - 2026-12-13

### Nowe
- Zakładka „Co nowego” z historią zmian, dostępna z Ustawień i z numeru wersji w menu.
- Numer wersji aplikacji widoczny w menu bocznym i w Ustawieniach.
- Plik CHANGELOG.md w repozytorium, uzupełniany przy każdej nowej wersji.

## [0.4.0] - 2026-12-13

### Nowe
- Nowy wygląd „Zorza”: ciemne tło z animowaną zorzą, szklane karty i gradient niebiesko‑fioletowy.
- Panel z grafiką auta, pierścieniem baterii, mini‑mapą ostatniej trasy i wykresem tygodnia.
- Animacje kart i rysowania trasy na mapie (wyłączane, gdy system prosi o ograniczenie ruchu).

### Poprawki
- Logo i gradienty wyświetlają się poprawnie w każdym widoku.
- Dolny pasek na telefonie jest nieprzezroczysty i czytelny.

## [0.3.0] - 2026-12-13

### Nowe
- Analiza: zestawienie miesięczne z kilometrami, liczbą jazd, zużyciem energii, ładowaniami i kosztem.

## [0.2.0] - 2026-12-13

### Nowe
- Sekcja Bateria: stan, pojemność, degradacja, temperatura, napięcie i historia.
- Wybór auta w menu głównym; wszystkie zakładki pokazują dane wybranego samochodu.
- Interfejs dopasowany do telefonu i tabletu (dolny pasek, karty zamiast tabel).

### Poprawki
- Mapa korzysta z OpenStreetMap, zniknął komunikat „API KEY REQUIRED”.
- Telemetria działa poprawnie z certyfikatem Caddy na serwerze.

## [0.1.0] - 2026-12-12

### Nowe
- Pierwsza wersja: logowanie, połączenie z kontem Tesli, odbiór telemetrii na żywo.
- Panel na żywo, historia jazd i ładowań z mapą, zużycie energii i koszt w PLN.
- Analiza tras: częste trasy, kolorowanie zużycia na odcinkach, wpływ prędkości i temperatury.
- Instrukcja i skrypty przygotowania serwera VPS, kopie zapasowe bazy.

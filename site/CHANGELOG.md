# Historia zmian strony produktu

Strona ma własną numerację wersji, niezależną od aplikacji.

## 0.19.1 (30 grudnia 2026)

### Zmiany
- Strona znów informuje, że dane są na serwerze w Unii Europejskiej (Włochy): na stronie głównej, w pytaniach, na stronie porównania i w llms.txt. Od 21 grudnia aplikacja i baza działają we Włoszech, a stary serwer w Singapurze jest wyczyszczony.
- Polityka prywatności: zamiast zapowiedzi usunięcia kopii z Singapuru jest data jej usunięcia (29 grudnia 2026, gdy znika też automatyczna kopia OVH).

## 0.19.0 (30 grudnia 2026)

### Nowe
- Poradnik „Ile prądu zużywa Tesla na 100 km?” (`/poradnik/zuzycie-energii-tesli/`): zużycie według prędkości, zimą i według WLTP, zasięg Modelu Y zimą, przykład z dwóch prawdziwych aut, postój i sposoby na niższe zużycie.
- Kafle poradnika układają się na komputerze po dwa w rzędzie.

## 0.18.0 (28 grudnia 2026)

### Nowe
- Podstrona „Podwykonawcy przetwarzania danych” (`/podwykonawcy/`, EN `/en/sub-processors/`): kto przetwarza dane w naszym imieniu, po co, jakie i gdzie. Link jest w stopce, mapie witryny i llms.txt.
- Na liście i w §4 Polityki prywatności jest też Anthropic (Claude), bo przy pracach na serwerze mogą być widoczne dane z bazy. Polityka obowiązuje od 28 grudnia 2026.

### Uwagi
- Lista musi się zgadzać z §4 Polityki prywatności: nowego dostawcę dopisuj w obu miejscach, po polsku i angielsku.

## 0.17.1 (28 grudnia 2026)

### Zmiany
- „Dla firm” nazywa się teraz „Dla flot” (EN „For fleets”): w menu, stopce, na stronie głównej i na samej podstronie. Adresy `/dla-firm/` i `/en/business/` zostają.
- Nad tytułem podstrony jest „Dla firm z flotą aut, już od kilku samochodów”, żeby mniejsze firmy wiedziały, że to też dla nich.
- Podział na stronie głównej: „Dla Ciebie” i „Dla flot”. O małej firmie bez floty mówi opis pierwszej części.

## 0.17.0 (27 grudnia 2026)

### Nowe
- Formularz „Poproś o dostęp” pyta, dla kogo jest Mileva: „Dla siebie lub małej firmy” albo „Dla firmy (flota aut)”. Przyciski na podstronie „Dla firm” otwierają go z zaznaczoną firmą. Odpowiedź jest w mailu z prośbą.
- Podział na stronie głównej nazywa się teraz „Dla Ciebie lub małej firmy” i „Dla firm”.
- Polityka prywatności wspomina o tym pytaniu.

### Uwagi
- Wymaga aplikacji 0.63.0: starsza nie dopisuje odpowiedzi do maila.

## 0.16.0 (27 grudnia 2026)

### Nowe
- Podstrona „Dla firm” (`/dla-firm/`, EN `/en/business/`): panel floty, mapa zaparkowanych aut, raporty PDF i CSV, role dla zespołu, ceny netto i pytania. Zrzuty ekranu pokazują wymyśloną firmę.
- Strona główna: sekcja „Jedno auto czy cała flota” z podziałem na użytkowników prywatnych i firmy. „Dla firm” jest też w menu, stopce, mapie witryny i llms.txt.

### Uwagi
- Ceny dla firm są w `src/lib/pricing.ts` (`FLEET_TIERS`) i w aplikacji (`server/src/lib/subscription.ts`): zmieniaj je razem.
- Wymaga aplikacji 0.62.0.

## 0.15.0 (27 grudnia 2026)

### Nowe
- Podstrona „Dane spółki” (`/dane-spolki/`, EN `/en/company-details/`) z kompletem danych wymaganych na stronie spółki z o.o. (art. 206 KSH). Jest też w mapie witryny i llms.txt.

### Zmiany
- Stopka: zamiast pełnych danych sama nazwa spółki, NIP i link „Pełne dane spółki”.
- Polityka prywatności (PL i EN), obowiązuje od 27 grudnia 2026 r.: te same pełne dane spółki co w regulaminie (doszły siedziba, sąd rejestrowy, REGON i kapitał zakładowy). Zasady przetwarzania danych bez zmian.

### Poprawki
- Regulamin miał nagłówek i tytuł „Funkcje”, a polityka prywatności „Regulamin” (PL i EN). Teraz tytuły są właściwe.

## 0.14.2 (26 grudnia 2026)

### Zmiany
- Nagłówek strony głównej bez nazwy Tesla: „Cała historia Twojego auta w jednym miejscu.” (EN: „Your car's whole history in one place.”).

## 0.14.1 (26 grudnia 2026)

### Zmiany
- Informacja, że 14 dni próby nie wymaga podania karty (PL i EN): góra strony, cennik, pierwszy krok, dół strony, formularz „Poproś o dostęp” i fakty.
- Regulamin (PL i EN), obowiązuje od 26 grudnia 2026 r.: płatność przelewem na rachunek spółki, a operator płatności dopiero po jego uruchomieniu; do 3 dni zapasu na dojście przelewu; anulowanie nieopłaconego zamówienia; zwrot przelewem.
- Polityka prywatności (PL i EN), obowiązuje od 26 grudnia 2026 r.: dane z przelewu, bank jako odbiorca, czas przechowywania zamówień, także po usunięciu konta.

## 0.14.0 (26 grudnia 2026)

### Nowe
- Cennik (PL i EN): 19,90 zł za pierwsze auto, 18,99 zł za auta 2–5, 17,99 zł od szóstego, brutto za miesiąc, z kalkulatorem do 10 aut. Kwoty są też w FAQ, faktach, porównaniu, llms.txt i danych strukturalnych, wszystkie z `src/lib/pricing.ts`.

### Zmiany
- Regulamin (PL i EN), obowiązuje od 26 grudnia 2026 r.: cennik, płatność za miesiąc z góry bez automatycznego odnawiania, kody promocyjne, samodzielna rejestracja, zmiana ceny tylko za wyraźną zgodą, historia zostaje po braku płatności.
- FAQ „Jak zrezygnować?”: abonament nie odnawia się sam.

### Uwagi
- Przyciski nadal prowadzą do formularza „Poproś o dostęp”. Rejestracja rusza 15 stycznia, płatności najwcześniej 29 stycznia 2027 r.
- Przed sprzedażą brakuje jeszcze: telefonu kontaktowego, nazwy operatora płatności w regulaminie i polityce oraz znaków płatności w stopce.

## 0.13.3 (26 grudnia 2026)

### Zmiany
- „Kilka aut” zamienione na „wiele aut” (PL i EN): strona główna, strona Funkcje i odpowiedź w FAQ (także w llms-full.txt i danych dla wyszukiwarek).

## 0.13.2 (25 grudnia 2026)

### Zmiany
- Regulamin §5 (PL i EN): nowe konta mają 14 dni od połączenia Konta Tesla, potem historia zostaje, a nowe dane się nie zapisują.
- Polityka prywatności (PL i EN): data końca okresu próbnego, język konta i przypomnienia mailowe.

### Uwagi
- Wdrożyć razem z aplikacją 0.53.0.

## 0.13.1 (25 grudnia 2026)

### Zmiany
- Polityka prywatności (PL i EN): powiadomienia mailowe o aucie (aplikacja 0.52.0) i Zoho jako dostawca ich wysyłki.

### Uwagi
- Wdrożyć razem z aplikacją 0.52.0.

## 0.13.0 (25 grudnia 2026)

### Nowe
- Google Analytics 4 na stronie, dopiero po zgodzie odwiedzającego. Pytanie pojawia się na dole strony (PL i EN), a wybór można zmienić przyciskiem „Ustawienia cookie” w stopce.
- Wysłanie formularza „Poproś o dostęp” liczy się w Analytics jako zdarzenie `generate_lead`, bez treści formularza.
- Polityka prywatności (PL i EN): statystyki strony, Google jako odbiorca i pliki cookie Google Analytics.

### Uwagi
- Wymaga nowego Caddyfile (domeny Google w CSP): najpierw przeładowanie Caddy, potem strona.
- Funkcje reklamowe Google są wyłączone, a ciasteczka nie trafiają do app.mileva-app.com.

## 0.12.0 (25 grudnia 2026)

### Nowe
- „Poproś o dostęp” prowadzi do formularza (`/dostep/`, `/en/access/`) zamiast otwierać program pocztowy. Pola: e-mail oraz nieobowiązkowe imię i wiadomość. Gdy wysyłka się nie uda, strona podaje adres contact@mileva-app.com.

### Zmiany
- Polityka prywatności (PL i EN): formularz oraz Zoho jako dostawca wysyłki wiadomości z aplikacji.

### Uwagi
- Wymaga aplikacji 0.51.0 i nowego Caddyfile: najpierw one, potem strona.

## 0.11.0 (25 grudnia 2026)

### Nowe
- Podstrona „Funkcje” (PL i EN) ma trzy nowe sekcje ze zrzutami: „Superchargery” (rachunki i faktury PDF), „Raport baterii” (PDF dla kupującego) i „Import z Tessie”. Są też w spisie na górze.
- Strona główna: po jednym nowym punkcie przy każdym z trzech filarów (import z Tessie, rachunki i faktury z Superchargerów, raport baterii).
- FAQ: cztery nowe pytania o raport baterii, faktury z Superchargerów, przeniesienie historii z Tessie i zalogowanie się na niewłaściwe konto Tesli. Odpowiedź o liczeniu kosztów wspomina o rachunkach z Superchargerów. Te same teksty są w llms-full.txt i w danych strukturalnych.

### Uwagi
- Zrzuty pokazują wymyślone dane z lokalnej kopii aplikacji 0.49.1.

## 0.10.4 (25 grudnia 2026)

### Poprawki
- Funkcje, sekcja Bateria: bez „odzysku z hamowania”, bo auta nie wysyłają tej wartości. Zamiast tego udział szybkiego ładowania DC w całej energii.
- Nowy zrzut ekranu Baterii (PL i EN), bez kafelka odzysku.

## 0.10.3 (25 grudnia 2026)

### Nowe
- Polityka prywatności, sekcja o bezpieczeństwie, FAQ i porównanie opisują dobrowolną historię Superchargerów z fakturami (aplikacja 0.48.0): jakie dane zapisujemy i dlaczego Tesla prosi wtedy o uprawnienie do zarządzania ładowaniem.

## 0.10.2 (25 grudnia 2026)

### Poprawki
- Na telefonie i tablecie (do 1000 px) górne menu ma przycisk, który rozwija wszystkie pozycje: Funkcje, Bezpieczeństwo, Jak zacząć, Cennik, FAQ, a także „Zaloguj się” i „Poproś o dostęp”. Wcześniej widoczna była tylko pozycja „Funkcje”.
- Pozycje menu na stronie błędu 404 prowadzą do sekcji strony głównej (wcześniej nie prowadziły donikąd).

## 0.10.1 (24 grudnia 2026)

### Poprawki
- „Zaloguj się” i przykład zapytania API prowadzą pod nowy adres aplikacji: app.mileva-app.com.

## 0.10.0 (23 grudnia 2026)

### Nowe
- Podstrona „Funkcje” (/funkcje/, po angielsku /en/features/): 12 części aplikacji po kolei (Panel, Jazdy, Trasa, Mapa cieplna, Koszty, Zużycie, Ładowania, Krzywa ładowania, Bateria, Bateria w czasie, Aktywność, Oprogramowanie), każda z opisem i zrzutem ekranu, plus aplikacja na telefonie i lista pozostałych funkcji. Na górze spis funkcji z linkami do sekcji.
- „Funkcje” w górnym menu prowadzą teraz na nową podstronę; na telefonie ta pozycja menu jest widoczna, pozostałe jak dotąd schowane.
- Linki do podstrony ze strony głównej (przy każdym z trzech filarów, przy mapie cieplnej i pod listą „Także w Milevie”) oraz w stopce.
- Podstrona w sitemap.xml i llms.txt.
- Nowe zrzuty przy trzech filarach na stronie głównej (jazdy, koszty dzień po dniu, krzywa ładowania), osobne dla wersji polskiej i angielskiej, z danymi demo zamiast prawdziwych.

### Uwagi
- Zrzuty ekranu pochodzą z lokalnej kopii aplikacji (0.42.2) z wymyślonymi danymi: fikcyjne auta i trasy po Warszawie, bez danych prawdziwych użytkowników.

## 0.9.3 (23 grudnia 2026)

### Poprawki
- Poradnik o aplikacjach porównuje tylko znane marki: usunięta mało znana aplikacja Niko.

## 0.9.2 (23 grudnia 2026)

### Poprawki
- Poradnik o aplikacjach: opis dla Google i pierwszy akapit mówią, co pokazuje Mileva, a nie tylko co robi aplikacja Tesli.

## 0.9.1 (22 grudnia 2026)

### Poprawki
- Sekcja „Mapa cieplna”: nowy zrzut w kolorach z aplikacji 0.40.3 (rzadkie drogi niebieskie, najczęstsze czerwone) i opis dopasowany do tych kolorów (PL i EN). Zrzut nadal z przykładowych jazd demonstracyjnych.

## 0.9.0 (22 grudnia 2026)

### Nowe
- Pełny regulamin (/regulamin/, /en/terms/) i polityka prywatności (/polityka-prywatnosci/, /en/privacy/) zamiast zapowiedzi „Dokument w przygotowaniu”. Obie strony są w mapie witryny i w llms.txt.

### Poprawki
- Kafel „Powiadomienia” na stronie głównej zastąpiła „Historia aktualizacji”, bo powiadomienia są w aplikacji wyłączone od wersji 0.41.0 (PL i EN).

### Uwagi
- Przed startem sprzedaży trzeba uzupełnić w polityce nazwę operatora płatności.
- Polityka zapowiada usunięcie kopii danych ze starego serwera w Singapurze najpóźniej 4 stycznia 2027 r.

## 0.8.0 (22 grudnia 2026)

### Nowe
- Na stronie głównej nowa sekcja „Mapa cieplna” o mapie „Gdzie jeździsz” z aplikacji (od wersji 0.38.0): opis, cztery punkty i duży zrzut. Zrzut pokazuje przykładowe jazdy demonstracyjne, nie prawdziwe trasy (PL i EN).

## 0.7.0 (22 grudnia 2026)

### Nowe
- Poradnik „Aplikacje dla właścicieli Tesli: która do czego”: tabela ośmiu aplikacji, sterowanie autem, statystyki, planowanie tras i na co uważać przed połączeniem konta.
- Strona główna mówi wprost, że Mileva to aplikacja: tytuł i opis dla Google oraz tekst nad nagłówkiem (PL i EN).

### Poprawki
- Porównanie: Tessie ma polski interfejs, a TeslaFi także aplikacje na iOS i Androida.
- Poradnik: odnośniki „Czytaj też” są w osobnych wierszach.

## 0.6.1 (22 grudnia 2026)

### Poprawki
- Poradnik: przykładowe auta to Model 3 i Model Y Long Range AWD, a nie Performance. Poprawione też zużycie WLTP, z którym porównujemy Model 3 (14,3 zamiast 15,8 kWh/100 km).

## 0.6.0 (22 grudnia 2026)

### Nowe
- Poradnik po polsku, pod adresem /poradnik/, z dwoma artykułami: „Degradacja baterii Tesli” oraz „Ile kosztuje ładowanie Tesli” z kalkulatorem kosztu 100 km. Każda liczba ma źródło i datę, a przykłady pochodzą z dwóch prawdziwych aut (bez lokalizacji i VIN).
- Linki do poradnika na stronie głównej (PL), w stopce, w mapie witryny i w llms.txt.

### Poprawki
- Z cennika i FAQ zniknęły niewypełnione pola (kwoty, rabat roczny, operator płatności). Do startu sprzedaży jest tam „Cenę podamy przed startem sprzedaży” (PL i EN).

- Główne przyciski to teraz „Poproś o dostęp” i otwierają e-mail do contact@mileva-app.com (PL i EN), bo konta zakłada na razie administrator. Wcześniej prowadziły do logowania.

### Uwagi
- Ceny prądu i paliwa w poradniku są w `src/lib/charging.ts`. Trzeba je odświeżać raz w miesiącu.

## 0.5.0 (22 grudnia 2026)

### Nowe
- API udostępniamy na życzenie: strona nie linkuje już do dokumentacji API. Sekcja „Dla integracji”, kafel „API na życzenie”, cennik, FAQ, tabela porównania i opisy dla wyszukiwarek mówią, że dostęp i dokumentację wysyłamy po kontakcie. Przycisk „Napisz w sprawie API” otwiera e-mail z gotowym tematem. Ze stopki zniknął link „Dokumentacja API” (PL i EN).

## 0.4.3 (21 grudnia 2026)

### Nowe
- Stopka zawiera pełne dane spółki: adres siedziby, KRS z sądem rejestrowym i kapitał zakładowy (PL i EN).

## 0.4.2 (21 grudnia 2026)

### Nowe
- Stopka podaje, kto prowadzi Milevę: DDK Services Sp. z o.o. z numerem NIP (PL i EN). Te same dane są w danych strukturalnych strony.

### Poprawki
- Adres kontaktowy to teraz contact@mileva-app.com.

## 0.4.1 (20 grudnia 2026)

### Poprawki
- Usunięte zdania o serwerze w Unii Europejskiej (hasło, sekcja „Bezpieczeństwo”, „Mileva w skrócie”, FAQ, porównanie, opis strony, llms.txt). Obecny serwer stoi poza UE; wrócą po przeniesieniu aplikacji na serwer w UE.
- Sekcja „Bezpieczeństwo” nazywa się teraz „Twoje dane pod kontrolą”, a kafel o serwerze w UE zastąpił „Dane tylko dla Ciebie”.

## 0.4.0 (20 grudnia 2026)

### Nowe
- Strona przygotowana pod wyszukiwarki AI (ChatGPT, Perplexity, Gemini, Claude) i Google: jasna definicja „Mileva to aplikacja internetowa ze statystykami i analizami dla właścicieli aut Tesla” w kilku miejscach strony.
- Nowa sekcja „Mileva w skrócie” na stronie głównej: dziewięć faktów (czym jest, dla kogo, gdzie działa, języki, skąd dane, tylko odczyt, dane w UE, API, opłaty).
- FAQ rozbudowane z 6 do 17 pytań, m.in. „Czy Mileva to oficjalna aplikacja Tesli?”, „Czy Mileva może sterować moim autem?”, „Jak sprawdzić degradację baterii Tesli?”, „Czym Mileva różni się od Tessie, TeslaFi i TeslaMate?”.
- Nowa strona porównania: /porownanie/ i /en/comparison/ (Mileva, Tessie, TeslaFi, TeslaMate, TezLab): tabela cech, „Co wybrać” i „Czym wyróżnia się Mileva”. Bez cen innych aplikacji, z datą stanu i prośbą o sprawdzenie u producentów. Link w stopce i w FAQ.
- Dane strukturalne schema.org (JSON-LD): Organization, WebSite, WebPage, SoftwareApplication, FAQPage i BreadcrumbList.
- /llms.txt i /llms-full.txt: opis Milevy, fakty, pełne FAQ i porównanie po angielsku i polsku dla modeli językowych.
- /sitemap.xml z wersjami PL i EN, a robots.txt wprost wpuszcza roboty AI (GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot, Google-Extended i inne) i wskazuje mapę strony.

### Uwagi
- Wszystkie nowe teksty są w site/src/i18n/geo.ts; z tego samego pliku powstają strona, JSON-LD i llms.txt.
- Ceny w danych strukturalnych (offers) dopiszemy, gdy cennik przestanie być szkicem.
- Po wdrożeniu warto dodać mileva-app.com do Google Search Console i Bing Webmaster Tools i zgłosić sitemap.xml (Bing zasila m.in. ChatGPT i Copilot).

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

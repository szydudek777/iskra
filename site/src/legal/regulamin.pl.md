## §1. Postanowienia ogólne i definicje

1. Regulamin określa zasady korzystania z aplikacji internetowej Mileva. Logowanie do aplikacji znajduje się na stronie [mileva-app.com](https://mileva-app.com).
2. Milevę prowadzi DDK Services Sp. z o.o. z siedzibą w Wieprzu, ul. Browarna 950, 34-382 Wieprz, wpisana do rejestru przedsiębiorców KRS pod numerem 0001084516 (Sąd Rejonowy w Bielsku-Białej, VIII Wydział Gospodarczy KRS), NIP 5532588947, REGON 527577467, kapitał zakładowy 5000 zł, e-mail: [contact@mileva-app.com](mailto:contact@mileva-app.com) (dalej „Usługodawca”).
3. Jest to regulamin świadczenia usług drogą elektroniczną w rozumieniu art. 8 ustawy z dnia 18 lipca 2002 r. o świadczeniu usług drogą elektroniczną.
4. Mileva jest niezależną usługą. Tesla, Inc. ani jej spółki zależne jej nie wytwarzają, nie wspierają ani nie autoryzują. „Tesla” i nazwy modeli są znakami towarowymi Tesla, Inc. i służą tu wyłącznie do wskazania zgodności.
5. Użyte w Regulaminie określenia oznaczają:
   1. **Serwis** – aplikacja internetowa Mileva z jej stronami i funkcjami,
   2. **Użytkownik** – osoba, która ma Konto w Serwisie,
   3. **Konsument** – Użytkownik będący konsumentem w rozumieniu art. 22¹ Kodeksu cywilnego; postanowienia o Konsumencie stosuje się także do osoby fizycznej prowadzącej działalność gospodarczą, jeżeli umowa jest związana z tą działalnością, ale nie ma dla tej osoby charakteru zawodowego (art. 7aa ustawy o prawach konsumenta),
   4. **Konto** – indywidualne konto Użytkownika w Serwisie,
   5. **Konto Tesla** – konto Użytkownika w systemach Tesli, do którego przypisany jest jego samochód,
   6. **Pojazd** – samochód marki Tesla połączony z Kontem,
   7. **API Tesli** – interfejs Tesla Fleet API i usługa Fleet Telemetry, z których Serwis pobiera dane Pojazdu,
   8. **Subskrypcja** – odpłatny dostęp do Serwisu na okres rozliczeniowy,
   9. **Operator Płatności** – podmiot obsługujący płatności za Subskrypcję inne niż zwykły przelew na rachunek Usługodawcy, wskazany przy zakupie.

## §2. Zakres usług i wymagania techniczne

1. Serwis pozwala przeglądać i analizować dane Pojazdów pobierane z API Tesli, w szczególności:
   1. bieżący stan Pojazdu, np. poziom naładowania, zasięg, temperatury, zamki, okna i opony,
   2. historię jazd i ładowań, a za zgodą Użytkownika także trasy i miejsca na mapie,
   3. statystyki zużycia energii, kosztów i kondycji baterii.
2. Serwis tylko odczytuje dane. Nie wysyła do Pojazdu poleceń, np. otwarcia drzwi, włączenia klimatyzacji lub rozpoczęcia ładowania.
3. Na prośbę Użytkownika Usługodawca udostępnia interfejs API do odczytu jego własnych danych. Użytkownik odpowiada za bezpieczne przechowywanie kluczy API i przestrzega limitów podanych w dokumentacji.
4. Dane w Serwisie mają charakter informacyjny. Pochodzą z systemów Tesli, więc mogą być opóźnione, niepełne lub niedokładne. Koszty, zużycie i kondycja baterii są wyliczane szacunkowo.
5. Do korzystania z Serwisu potrzebne są:
   1. urządzenie z dostępem do internetu i aktualną przeglądarką (Chrome, Safari, Firefox lub Edge) z włączoną obsługą JavaScript i plików cookie,
   2. aktywny adres e-mail,
   3. Konto Tesla z prawem dostępu do Pojazdu,
   4. Pojazd obsługujący API Tesli oraz dodanie do niego klucza wirtualnego Serwisu.
6. Użytkownik nie może dostarczać treści o charakterze bezprawnym.

## §3. Konto i połączenie z Kontem Tesla

1. Konto zakłada Usługodawca na prośbę wysłaną przez formularz na stronie mileva-app.com lub na adres contact@mileva-app.com. Przed założeniem Konta wskazuje osobie zainteresowanej ten Regulamin i [Politykę prywatności](/polityka-prywatnosci/). Gdy Serwis udostępnia rejestrację, Konto można też założyć samodzielnie: trzeba podać adres e-mail, zaakceptować Regulamin i ustawić hasło przez link wysłany e-mailem.
2. Umowa o świadczenie usług drogą elektroniczną zostaje zawarta na czas nieoznaczony z chwilą ustawienia własnego hasła do Konta.
3. Użytkownikiem może być osoba pełnoletnia, mająca pełną zdolność do czynności prawnych.
4. Użytkownik łączy Konto z Kontem Tesla na stronie logowania Tesli. Serwis nie poznaje hasła do Konta Tesla. Otrzymuje tylko klucze dostępu w zakresie zaakceptowanym przez Użytkownika.
5. Użytkownik łączy z Kontem wyłącznie Pojazdy, do których ma prawo. Informuje osoby korzystające z tych Pojazdów, że Serwis zbiera ich dane, a po wyrażeniu zgody także lokalizację.
6. Użytkownik może w każdej chwili odłączyć Konto Tesla w ustawieniach Serwisu, cofnąć dostęp na Koncie Tesla albo usunąć klucz wirtualny z Pojazdu. Serwis przestaje wtedy pobierać nowe dane.
7. Użytkownik chroni swoje dane logowania. Zalecamy włączenie logowania dwuetapowego. Konto jest osobiste i nie wolno udostępniać go innym osobom.

## §4. Zależność Serwisu od Tesli

1. Serwis działa dzięki API Tesli, które Tesla udostępnia Usługodawcy na podstawie odrębnej umowy.
2. Tesla może w każdej chwili, także bez uprzedzenia, zmienić, ograniczyć, zawiesić lub zakończyć udostępnianie API Tesli, zmienić jego opłaty albo zakres danych. Usługodawca nie ma na to wpływu.
3. Skutkiem może być czasowa niedostępność Serwisu, utrata części funkcji albo trwałe zakończenie jego działania.
4. Jeżeli Serwis traci dostęp do API Tesli na dłużej niż 7 dni albo na stałe, Usługodawca:
   1. niezwłocznie informuje o tym Użytkowników e-mailem i w Serwisie,
   2. wstrzymuje pobieranie kolejnych opłat za Subskrypcję,
   3. zwraca część opłaty za niewykorzystany okres Subskrypcji, liczoną proporcjonalnie od dnia utraty dostępu,
   4. przez co najmniej 30 dni umożliwia przeglądanie i eksport zebranych wcześniej danych, o ile pozwalają na to przepisy i umowa z Teslą.
5. Przerwy w działaniu API Tesli trwające do 7 dni nie są podstawą do zwrotu opłat. Nie ogranicza to praw Konsumenta wynikających z przepisów o niezgodności usługi cyfrowej z umową.
6. Usługodawca nie sprzedaje dostępu dożywotniego ani opłaconego z góry na dłużej niż 12 miesięcy.

## §5. Opłaty i Subskrypcja

1. Do dnia uruchomienia sprzedaży Subskrypcji korzystanie z Serwisu jest bezpłatne, a Usługodawca nie zbiera danych do płatności. Sprzedaż rusza nie wcześniej niż 29 stycznia 2027 r. Ust. 4–10 stosuje się od dnia jej uruchomienia.
2. Nowy Użytkownik ma pełny, bezpłatny dostęp przez 14 dni od połączenia Konta Tesla, raz na osobę i bez podawania danych karty. Usługodawca może bezpłatnie przedłużyć ten okres. Ograniczenie nie dotyczy Kont założonych przed 25 grudnia 2026 r.
3. Po okresie bezpłatnym lub opłaconym Serwis przestaje zapisywać nowe dane Pojazdów, a Użytkownik nadal może przeglądać i pobrać zebraną historię. Subskrypcja nigdy nie zaczyna się sama: wymaga zamówienia złożonego przyciskiem, który wyraźnie wskazuje na obowiązek zapłaty.
4. Cena Subskrypcji za jeden miesiąc jest sumą opłat za wszystkie Pojazdy na Koncie. Są to ceny brutto, z podatkiem VAT:
   1. pierwszy Pojazd: 19,90 zł,
   2. od drugiego do piątego Pojazdu: 18,99 zł za każdy,
   3. od szóstego Pojazdu: 17,99 zł za każdy.

   Na przykład za trzy Pojazdy opłata wynosi 57,88 zł miesięcznie. Ten sam cennik jest na stronie mileva-app.com. Ceny w euro podane w angielskiej wersji strony zaczną obowiązywać, gdy Usługodawca udostępni płatność w euro. Do tego czasu opłata jest pobierana w złotych. Walutę i łączną kwotę Użytkownik widzi przed złożeniem zamówienia.
5. Okres rozliczeniowy trwa miesiąc i jest opłacany z góry. Zaczyna się po zakończeniu okresu bezpłatnego lub poprzedniego opłaconego okresu, a jeżeli już się one skończyły, w dniu, w którym Usługodawca odnotuje wpłatę. Cena zależy od liczby Pojazdów w chwili zamówienia. Pojazd dodany później jest objęty Subskrypcją bez dopłaty do końca opłaconego okresu.
6. Płatność jest jednorazowa i nie odnawia się sama. Przed końcem opłaconego okresu Usługodawca wysyła przypomnienie e-mailem. Jeżeli Serwis udostępni automatyczne odnawianie, będzie ono działać tylko u Użytkownika, który wyraźnie je włączy. Może je wyłączyć w każdej chwili w ustawieniach Konta, a dostęp trwa wtedy do końca opłaconego okresu. Nieudane automatyczne obciążenie może być ponawiane przez 14 dni.
7. Dostępne sposoby płatności Użytkownik widzi przed złożeniem zamówienia. Mogą to być:
   1. przelew na rachunek bankowy Usługodawcy; numer rachunku, kwotę i tytuł przelewu Użytkownik widzi po złożeniu zamówienia i dostaje e-mailem,
   2. płatność przez Operatora Płatności, np. BLIK lub kartą, gdy Usługodawca ją udostępni; Usługodawca nie przechowuje danych kart płatniczych.

   Po zamówieniu z płatnością przelewem Serwis zapisuje dane Pojazdów jeszcze do 3 dni po końcu okresu bezpłatnego lub opłaconego, żeby przelew zdążył dotrzeć. Te dni są bezpłatne i przysługują raz do czasu zapłaty. Jeżeli wpłata nie dotrze w tym czasie, zapisywanie nowych danych zostaje wstrzymane do dnia jej odnotowania, a historia pozostaje dostępna. Nieopłacone zamówienie Użytkownik może bez kosztów anulować w Serwisie, a po 90 dniach wygasa ono samo.

   Sprzedawcą Subskrypcji jest Usługodawca. Użytkownik otrzymuje dokument sprzedaży do każdej płatności.
8. Usługodawca może zmienić cennik z ważnych przyczyn: zmiany opłat za API Tesli, kosztów serwerów lub obsługi płatności, zmiany przepisów podatkowych albo wskaźnika inflacji. Informuje o tym e-mailem co najmniej 30 dni wcześniej. Zmiana nie dotyczy okresów już opłaconych.
9. Nowa cena obowiązuje Użytkownika dopiero po jego wyraźnej zgodzie: gdy zamówi kolejny okres po nowej cenie, a przy automatycznym odnawianiu, gdy zaakceptuje ją w Serwisie. Brak odpowiedzi nie oznacza zgody. Subskrypcja kończy się wtedy z upływem opłaconego okresu, bez dodatkowych kosztów.
10. Usługodawca może udostępniać kody promocyjne. Rodzaj i wysokość korzyści, czas jej trwania, termin wpisania kodu i limit użyć podaje razem z kodem. Ponadto:
    1. na jednym Koncie można użyć jednego kodu, a kody nie łączą się ze sobą,
    2. rabat procentowy obniża łączną opłatę za wszystkie Pojazdy przez podaną liczbę kolejnych opłaconych miesięcy, a potem obowiązuje cena z cennika,
    3. przed zapłatą Użytkownik widzi cenę z rabatem, cenę bez rabatu i dzień, w którym rabat się kończy,
    4. bezpłatne miesiące przedłużają dostęp bez podawania danych karty, a ten sam Pojazd może z nich skorzystać raz; po ich upływie nic nie jest pobierane, a dalszy dostęp wymaga zamówienia,
    5. kodu nie można wymienić na pieniądze.

## §6. Prawo odstąpienia od umowy

1. Konsument może odstąpić od umowy o korzystanie z Serwisu oraz od umowy Subskrypcji w ciągu 14 dni od jej zawarcia, bez podawania przyczyny.
2. Wystarczy wysłać oświadczenie na adres contact@mileva-app.com albo listem na adres Usługodawcy przed upływem tego terminu. Można użyć wzoru z załącznika nr 1, ale nie jest to obowiązkowe. Usługodawca niezwłocznie potwierdza e-mailem otrzymanie oświadczenia.
3. Jeżeli Konsument przy zamówieniu wyraźnie zażądał rozpoczęcia Subskrypcji przed upływem terminu na odstąpienie, płaci za okres do chwili odstąpienia, proporcjonalnie do ceny. Resztę opłaty Usługodawca zwraca.
4. Zwrot następuje niezwłocznie, najpóźniej w ciągu 14 dni od otrzymania oświadczenia, tym samym sposobem płatności, którego użył Konsument, chyba że zgodzi się on na inny. Wpłatę dokonaną przelewem Usługodawca zwraca na rachunek, z którego przyszła.

## §7. Zasady korzystania

1. Na czas trwania umowy Usługodawca udziela Użytkownikowi niewyłącznej, nieprzenoszalnej licencji na korzystanie z Serwisu przez przeglądarkę, na własny użytek, bez prawa do sublicencji.
2. Prawa do Serwisu, w tym do kodu, wyglądu, logo i nazwy Mileva, należą do Usługodawcy lub jego licencjodawców.
3. Usługodawca nie rości sobie praw do danych Pojazdów Użytkownika. Użytkownik może je w każdej chwili pobrać w ustawieniach Serwisu.
4. Zabronione jest:
   1. łączenie z Kontem Pojazdów bez zgody ich właściciela lub innej osoby uprawnionej,
   2. odsprzedawanie lub udostępnianie dostępu do Serwisu innym osobom,
   3. automatyczne pobieranie danych inaczej niż przez udostępnione API, obciążanie Serwisu nadmierną liczbą zapytań oraz obchodzenie zabezpieczeń,
   4. dekompilacja i inżynieria wsteczna w zakresie niedozwolonym przez prawo,
   5. korzystanie z Serwisu w sposób naruszający prawo lub warunki dotyczące Konta Tesla.
5. Korzystanie z Serwisu do obsługi floty pojazdów, z których korzystają pracownicy, wymaga odrębnego uzgodnienia z Usługodawcą.

## §8. Dostępność i odpowiedzialność

1. Usługodawca dokłada starań, aby Serwis działał bez przerw. Może przerwać jego działanie na czas prac technicznych i w miarę możliwości uprzedza o tym w Serwisie.
2. Usługodawca nie odpowiada za:
   1. działanie Pojazdu, Konta Tesla, aplikacji Tesli i API Tesli,
   2. decyzje Użytkownika podjęte na podstawie danych z Serwisu, w szczególności dotyczące zasięgu, ładowania i bezpieczeństwa jazdy,
   3. skutki udostępnienia przez Użytkownika danych logowania lub kluczy API innym osobom.
3. Wobec Użytkowników niebędących Konsumentami odpowiedzialność Usługodawcy obejmuje tylko rzeczywiste szkody i jest ograniczona do kwoty opłat zapłaconych przez Użytkownika w ostatnich 12 miesiącach.
4. Ust. 2 i 3 nie wyłączają odpowiedzialności za szkodę wyrządzoną umyślnie ani praw Konsumenta, których nie można wyłączyć umową, w tym z tytułu niezgodności usługi cyfrowej z umową (rozdział 5b ustawy o prawach konsumenta).

## §9. Reklamacje i spory

1. Reklamację, także dotyczącą płatności, można wysłać na adres contact@mileva-app.com albo listem na adres Usługodawcy. Prosimy podać adres e-mail Konta i opis problemu.
2. Usługodawca odpowiada e-mailem w ciągu 14 dni od otrzymania reklamacji.
3. Konsument może skorzystać z pozasądowych sposobów rozwiązywania sporów, w szczególności z pomocy miejskiego lub powiatowego rzecznika konsumentów albo wojewódzkiego inspektoratu Inspekcji Handlowej. Informacje są na stronie [uokik.gov.pl](https://uokik.gov.pl).

## §10. Dane osobowe

1. Administratorem danych osobowych jest Usługodawca. Zasady ich przetwarzania opisuje [Polityka prywatności](/polityka-prywatnosci/).
2. Zapis dokładnej lokalizacji Pojazdu wymaga odrębnej, dobrowolnej zgody, którą można wycofać w każdej chwili. Bez niej Serwis działa dalej, ale bez map i miejsc.

## §11. Zakończenie umowy

1. Użytkownik może w każdej chwili i bez podania przyczyny rozwiązać umowę, usuwając Konto w ustawieniach Serwisu lub pisząc do Usługodawcy.
2. Usługodawca może wypowiedzieć umowę z ważnych przyczyn, w szczególności gdy kończy działanie Serwisu, z zachowaniem 30-dniowego terminu. Zwraca wtedy opłatę za niewykorzystany okres Subskrypcji.
3. Jeżeli Użytkownik rażąco narusza Regulamin i nie przestaje mimo wezwania, Usługodawca może wypowiedzieć umowę ze skutkiem natychmiastowym.
4. Usunięcie Konta kasuje od razu dane Użytkownika i jego Pojazdów. Z kopii zapasowych znikają one najpóźniej po 14 dniach. Dłużej przechowujemy tylko dane, których wymagają przepisy, np. podatkowe dane opłaconych zamówień. Przed usunięciem Konta Użytkownik może pobrać swoje dane.
5. Brak płatności za kolejny okres nie rozwiązuje umowy i nie usuwa danych. Zebrana historia pozostaje dostępna do czasu usunięcia Konta.

## §12. Postanowienia końcowe

1. Usługodawca może zmienić Regulamin z ważnych przyczyn: zmiany przepisów, zmiany warunków Tesli lub Operatora Płatności, zmiany funkcji Serwisu albo względów bezpieczeństwa. Informuje o tym e-mailem co najmniej 14 dni przed wejściem zmiany w życie. Użytkownik, który jej nie akceptuje, może rozwiązać umowę przed tym terminem.
2. Stosuje się prawo polskie. Nie pozbawia to Konsumenta ochrony, którą dają mu bezwzględnie obowiązujące przepisy państwa jego zwykłego pobytu.
3. Regulamin jest dostępny w języku polskim i angielskim. W razie rozbieżności rozstrzyga wersja polska, o ile nie narusza to praw Konsumenta.
4. Regulamin obowiązuje od 27 grudnia 2026 r.

## Załącznik nr 1. Wzór odstąpienia od umowy

Wypełnij i odeślij ten formularz tylko wtedy, gdy chcesz odstąpić od umowy.

- Adresat: DDK Services Sp. z o.o., ul. Browarna 950, 34-382 Wieprz, contact@mileva-app.com
- Niniejszym informuję o moim odstąpieniu od umowy o świadczenie następującej usługi: Mileva
- Data zawarcia umowy:
- Imię i nazwisko:
- Adres:
- Adres e-mail Konta:
- Podpis (tylko jeżeli formularz jest przesyłany w wersji papierowej):
- Data:

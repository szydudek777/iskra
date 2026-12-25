/**
 * Teksty podstrony „Funkcje” (/funkcje/, /en/features/). Zrzuty ekranu są w public/img/funkcje/{pl,en}/
 * i pokazują wyłącznie fikcyjne dane demonstracyjne (wymyślone auta i trasy), nigdy dane prawdziwych kont.
 */
import type { Lang } from '../lib/paths';

export interface Feature {
  /** Kotwica sekcji, np. /funkcje/#bateria. Ta sama w obu językach, bo linkuje do niej strona główna. */
  id: string;
  /** Krótka nazwa w spisie na górze strony */
  nav: string;
  k: string;
  t: string;
  d: string;
  p: string[];
  /** Plik w public/img/funkcje/{lang}/ */
  img: string;
  alt: string;
}

interface FeaturesText {
  metaTitle: string;
  metaDesc: string;
  navLabel: string;
  kicker: string;
  title: string;
  lead: string;
  tocLabel: string;
  demoNote: string;
  features: Feature[];
  phone: { id: string; nav: string; k: string; t: string; d: string; alts: string[] };
  moreK: string;
  more: { t: string; d: string }[];
  ctaT: string;
  ctaD: string;
  compare: string;
}

export const FEATURES: Record<Lang, FeaturesText> = {
  pl: {
    metaTitle: 'Funkcje aplikacji Mileva dla Tesli: jazdy, koszty, bateria',
    metaDesc: 'Co potrafi Mileva: historia jazd i ładowań, koszt każdego kilometra, mapa cieplna, krzywa ładowania, kondycja baterii i aktualizacje Tesli. Zobacz zrzuty ekranu.',
    navLabel: 'Funkcje',
    kicker: 'Funkcje aplikacji',
    title: 'Wszystko, co Mileva pokazuje o Twojej Tesli',
    lead: 'Mileva sama zbiera dane z auta i układa je w czytelne ekrany. Poniżej każda część aplikacji po kolei, ze zrzutami ekranu.',
    tocLabel: 'Spis funkcji',
    demoNote: 'Zrzuty ekranu pokazują przykładowe auta i wymyślone trasy, nie dane prawdziwego użytkownika.',
    features: [
      {
        id: 'panel', nav: 'Panel', k: 'Panel', t: 'Najważniejsze informacje na jednym ekranie.',
        d: 'Po zalogowaniu widzisz swoje auto takie, jakie jest w konfiguratorze Tesli, z poziomem baterii, zasięgiem i temperaturami. Obok podsumowanie ostatnich dni.',
        p: ['Bateria, zasięg, licznik i zamki na bieżąco', 'Ładowania z ostatnich 7 dni w kWh i złotych', 'Ostatnia jazda i zużycie z 30 dni', 'Kondycja baterii w procentach'],
        img: 'panel.jpg', alt: 'Panel Milevy: zdjęcie auta, poziom baterii, ładowania z tygodnia, ostatnia jazda i kondycja baterii',
      },
      {
        id: 'jazdy', nav: 'Jazdy', k: 'Jazdy', t: 'Każda jazda zapisana bez Twojego udziału.',
        d: 'Lista wszystkich jazd z dystansem, czasem, zużyciem i kosztem. Nazwij ulubione miejsca, a zamiast współrzędnych zobaczysz „Dom → Praca”.',
        p: ['Rekordy: najdłuższa jazda, najwięcej km w dzień, najoszczędniejsza trasa', 'Filtry po dystansie, dacie i miejscu', 'Koszt prądu i porównanie z paliwem przy każdej jeździe', 'Nazwy miejsc zamiast adresów'],
        img: 'jazdy.jpg', alt: 'Lista jazd w Milevie z rekordami, filtrami i kosztem każdej jazdy',
      },
      {
        id: 'trasa', nav: 'Trasa', k: 'Szczegóły jazdy', t: 'Trasa na mapie, pokolorowana według zużycia.',
        d: 'Na mapie od razu widać odcinki, na których auto zużyło najwięcej energii. Pod mapą wykres zużycia na kolejnych kilometrach oraz prędkość i bateria w czasie.',
        p: ['Zielone odcinki oszczędne, czerwone energochłonne', 'Porównanie z wcześniejszymi przejazdami tą samą trasą', 'Koszt jazdy i ile kosztowałaby autem spalinowym', 'Temperatura na zewnątrz w czasie jazdy'],
        img: 'trasa.jpg', alt: 'Trasa jazdy na mapie z kolorami zużycia energii i wykresem zużycia na kolejnych kilometrach',
      },
      {
        id: 'mapa-cieplna', nav: 'Mapa cieplna', k: 'Mapa cieplna', t: 'Wszystkie jazdy na jednej mapie.',
        d: 'Im częściej jeździsz daną drogą, tym bardziej robi się czerwona. Pod mapą lista najczęstszych tras z czasem przejazdu i zużyciem.',
        p: ['Dowolny okres: miesiąc, kwartał, rok', 'Najczęstsze trasy z najlepszym i średnim czasem', 'Najlepsze i najgorsze zużycie na każdej trasie', 'Tylko jeśli zgodzisz się na zapis lokalizacji'],
        img: 'mapa-cieplna.jpg', alt: 'Mapa cieplna jazd: najczęstsze drogi na czerwono, pod nią tabela najczęstszych tras',
      },
      {
        id: 'koszty', nav: 'Koszty', k: 'Koszty', t: 'Ile naprawdę kosztuje Cię jazda.',
        d: 'Kilometry i koszt prądu dzień po dniu, w wybranym okresie. Mileva liczy koszt z Twoich cen prądu w domu i na ładowarkach.',
        p: ['Koszt 100 km i średnia cena kWh', 'Ile ten sam dystans kosztowałby na benzynie', 'Oszczędność w złotych za miesiąc, kwartał i rok', 'Kliknięcie w słupek zawęża okres do jednego dnia'],
        img: 'koszty.jpg', alt: 'Analiza kosztów: przejechane kilometry, koszt prądu i porównanie z paliwem na wykresie dziennym',
      },
      {
        id: 'zuzycie', nav: 'Zużycie', k: 'Zużycie energii', t: 'Zobacz, co podnosi zużycie.',
        d: 'Średnie zużycie każdego dnia na tle temperatury na zewnątrz. Od razu widać, ile kosztuje zima i szybka jazda.',
        p: ['Zużycie w Wh/km dzień po dniu', 'Wpływ temperatury i prędkości', 'Najoszczędniejsza i najmniej oszczędna jazda', 'Porównanie z ostatnimi 12 miesiącami'],
        img: 'zuzycie.jpg', alt: 'Wykres zużycia energii dzień po dniu z temperaturą na zewnątrz',
      },
      {
        id: 'ladowania', nav: 'Ładowania', k: 'Ładowania', t: 'Każde ładowanie z energią i kosztem.',
        d: 'Ile energii dodano, za ile i gdzie. Ładowania w domu Mileva wycenia sama według Twojej taryfy, a koszt na innych ładowarkach wpiszesz jednym kliknięciem.',
        p: ['Podsumowanie miesiąca, kwartału i roku', 'Podział na ładowanie AC i DC', 'Najwyższa moc DC i typowa moc AC', 'Ładowania dzień po dniu na wykresie'],
        img: 'ladowania.jpg', alt: 'Ekran ładowań: dodana energia, koszt, wykres ładowań dzień po dniu',
      },
      {
        id: 'krzywa', nav: 'Krzywa ładowania', k: 'Krzywa ładowania', t: 'Czy auto ładuje się tak szybko, jak powinno?',
        d: 'Moc ładowania względem poziomu baterii, porównana z Twoim typowym ładowaniem DC. Mileva sama opisuje, co widać na wykresie.',
        p: ['Szczytowa i średnia moc', 'Od jakiego poziomu moc spada poniżej połowy', 'Temperatura baterii na starcie i maksymalna', 'Porównanie z typowym ładowaniem w tym samym zakresie'],
        img: 'krzywa-ladowania.jpg', alt: 'Krzywa ładowania DC: moc względem poziomu baterii na tle typowego ładowania',
      },
      {
        id: 'bateria', nav: 'Bateria', k: 'Bateria', t: 'Kondycja baterii bez zgadywania.',
        d: 'Pojemność przy 100%, degradacja względem nowej baterii, liczba pełnych cykli i prognoza, na ile lat i kilometrów wystarczy bateria przy Twoim sposobie jazdy.',
        p: ['Pojemność i degradacja w procentach', 'Pełne cykle i tempo zużycia baterii', 'Temperatura modułów i balans ogniw', 'Energia z ładowania DC i odzysk z hamowania'],
        img: 'bateria.jpg', alt: 'Ekran baterii: pojemność, degradacja, pełne cykle i prognoza żywotności',
      },
      {
        id: 'bateria-historia', nav: 'Bateria w czasie', k: 'Bateria w czasie', t: 'Jak zmienia się bateria z miesiąca na miesiąc.',
        d: 'Wykres pojemności baterii od pierwszego dnia z Milevą i temperatura modułów na tle temperatury na zewnątrz. Pod każdym wykresem krótkie wyjaśnienie, co oznacza i skąd są dane.',
        p: ['Pojemność baterii w czasie', 'Temperatura modułów i temperatura na zewnątrz', 'Objaśnienie pod każdym wykresem', 'Dane z komputera baterii (BMS)'],
        img: 'bateria-historia.jpg', alt: 'Wykres pojemności baterii w czasie i temperatury modułów baterii',
      },
      {
        id: 'aktywnosc', nav: 'Aktywność', k: 'Aktywność', t: 'Co auto robiło, godzina po godzinie.',
        d: 'Oś czasu pokazuje, kiedy auto spało, kiedy było online, kiedy jechało i kiedy się ładowało. Pod nią poziom baterii w tym samym czasie.',
        p: ['Dowolny okres: od 24 godzin do miesiąca', 'Jazdy i ładowania na osi czasu', 'Sen auta i wybudzenia', 'Poziom baterii i temperatura'],
        img: 'aktywnosc.jpg', alt: 'Oś czasu aktywności auta: online, sen, jazdy i ładowania',
      },
      {
        id: 'oprogramowanie', nav: 'Oprogramowanie', k: 'Oprogramowanie', t: 'Historia aktualizacji auta.',
        d: 'Każda wersja oprogramowania z datą instalacji i czasem, który minął do następnej. Widzisz też, czy czeka nowa aktualizacja.',
        p: ['Zainstalowana wersja', 'Oczekująca aktualizacja', 'Pełna historia wersji', 'Średni odstęp między aktualizacjami'],
        img: 'oprogramowanie.jpg', alt: 'Historia wersji oprogramowania auta z datami instalacji',
      },
    ],
    phone: {
      id: 'telefon', nav: 'Na telefonie', k: 'Na telefonie i tablecie', t: 'Ta sama aplikacja w kieszeni.',
      d: 'Mileva działa w przeglądarce na telefonie, tablecie i komputerze. Niczego nie instalujesz, a na telefonie masz wygodne menu na dole ekranu.',
      alts: ['Panel Milevy na telefonie', 'Jazdy i rekordy na telefonie', 'Bateria na telefonie'],
    },
    moreK: 'Także w Milevie',
    more: [
      { t: 'Kilka aut na jednym koncie', d: 'Przełączasz się między autami jednym kliknięciem.' },
      { t: 'Miejsca i ceny prądu', d: 'Dom, praca, ulubione ładowarki: każde miejsce z własną ceną za kWh.' },
      { t: 'Szczegóły auta', d: 'Konfiguracja fabryczna, chemia baterii, gwarancja i historia serwisu.' },
      { t: 'Eksport danych', d: 'Cała historia do pobrania w każdej chwili.' },
      { t: 'Logowanie dwuetapowe', d: 'Kod z aplikacji uwierzytelniającej i kody zapasowe.' },
      { t: 'Polski i angielski', d: 'Cała aplikacja w dwóch językach, przełączana jednym kliknięciem.' },
      { t: 'Samouczek', d: 'Krótki przewodnik krok po kroku przy pierwszym logowaniu.' },
      { t: 'Tylko odczyt', d: 'Mileva nie wysyła do auta żadnych komend. Tylko czyta dane i je analizuje.' },
    ],
    ctaT: 'Chcesz zobaczyć swoją Teslę w Milevie?',
    ctaD: 'Napisz do nas, a przygotujemy dla Ciebie konto.',
    compare: 'Porównanie z innymi aplikacjami',
  },
  en: {
    metaTitle: 'Mileva features for Tesla owners: drives, costs, battery',
    metaDesc: 'What Mileva does: drive and charging history, the cost of every kilometre, a heatmap, charging curves, battery health and Tesla software updates. See the screenshots.',
    navLabel: 'Features',
    kicker: 'App features',
    title: 'Everything Mileva shows about your Tesla',
    lead: 'Mileva collects data from your car on its own and turns it into clear screens. Below is every part of the app, one by one, with screenshots.',
    tocLabel: 'Feature list',
    demoNote: 'Screenshots show sample cars and made-up routes, not a real user’s data.',
    features: [
      {
        id: 'panel', nav: 'Dashboard', k: 'Dashboard', t: 'The essentials on one screen.',
        d: 'After signing in you see your car as it looks in Tesla’s configurator, with battery level, range and temperatures. Next to it, a summary of the last few days.',
        p: ['Battery, range, odometer and locks, live', 'Charging over the last 7 days in kWh and money', 'Last drive and 30-day efficiency', 'Battery health in percent'],
        img: 'panel.jpg', alt: 'Mileva dashboard: car image, battery level, weekly charging, last drive and battery health',
      },
      {
        id: 'jazdy', nav: 'Drives', k: 'Drives', t: 'Every drive recorded without lifting a finger.',
        d: 'A list of all drives with distance, time, consumption and cost. Name your favourite places and see “Home → Work” instead of coordinates.',
        p: ['Records: longest drive, most km in a day, most efficient trip', 'Filters by distance, date and place', 'Electricity cost and fuel comparison for every drive', 'Place names instead of addresses'],
        img: 'jazdy.jpg', alt: 'Mileva drive list with records, filters and the cost of each drive',
      },
      {
        id: 'trasa', nav: 'Route', k: 'Drive details', t: 'The route on a map, coloured by consumption.',
        d: 'The map shows at a glance where the car used the most energy. Below it, consumption per kilometre plus speed and battery over time.',
        p: ['Green sections efficient, red ones energy-hungry', 'Comparison with earlier drives on the same route', 'Drive cost and what it would cost in a petrol car', 'Outside temperature during the drive'],
        img: 'trasa.jpg', alt: 'Drive route on a map coloured by energy consumption, with a consumption-per-kilometre chart',
      },
      {
        id: 'mapa-cieplna', nav: 'Heatmap', k: 'Heatmap', t: 'All your drives on one map.',
        d: 'The more often you drive a road, the redder it gets. Below the map, your most frequent routes with travel time and consumption.',
        p: ['Any period: month, quarter, year', 'Most frequent routes with best and average time', 'Best and worst consumption on each route', 'Only if you agree to location history'],
        img: 'mapa-cieplna.jpg', alt: 'Drive heatmap: the most frequent roads in red, with a table of top routes below',
      },
      {
        id: 'koszty', nav: 'Costs', k: 'Costs', t: 'What driving really costs you.',
        d: 'Kilometres and electricity cost day by day for any period. Mileva works out the cost from your own electricity prices at home and at chargers.',
        p: ['Cost per 100 km and average price per kWh', 'What the same distance would cost on petrol', 'Savings per month, quarter and year', 'Click a bar to zoom in on one day'],
        img: 'koszty.jpg', alt: 'Cost analysis: distance, electricity cost and fuel comparison on a daily chart',
      },
      {
        id: 'zuzycie', nav: 'Consumption', k: 'Energy consumption', t: 'See what drives consumption up.',
        d: 'Average consumption each day against the outside temperature. Winter and fast driving show up right away.',
        p: ['Wh/km day by day', 'Effect of temperature and speed', 'Most and least efficient drive', 'Comparison with the last 12 months'],
        img: 'zuzycie.jpg', alt: 'Daily energy consumption chart with outside temperature',
      },
      {
        id: 'ladowania', nav: 'Charging', k: 'Charging', t: 'Every charge with energy and cost.',
        d: 'How much energy was added, for how much and where. Home charging is priced automatically from your tariff; for other chargers you enter the cost in one click.',
        p: ['Monthly, quarterly and yearly summary', 'AC and DC split', 'Peak DC power and typical AC power', 'Charging day by day on a chart'],
        img: 'ladowania.jpg', alt: 'Charging screen: energy added, cost and a day-by-day charging chart',
      },
      {
        id: 'krzywa', nav: 'Charging curve', k: 'Charging curve', t: 'Does the car charge as fast as it should?',
        d: 'Charging power against battery level, compared with your typical DC session. Mileva explains in plain words what the chart shows.',
        p: ['Peak and average power', 'The level at which power drops below half', 'Battery temperature at the start and maximum', 'Comparison with your typical charge in the same range'],
        img: 'krzywa-ladowania.jpg', alt: 'DC charging curve: power against battery level compared with a typical charge',
      },
      {
        id: 'bateria', nav: 'Battery', k: 'Battery', t: 'Battery health without guesswork.',
        d: 'Capacity at 100%, degradation compared with a new battery, full cycles and a forecast of how many years and kilometres the battery will last at your pace.',
        p: ['Capacity and degradation in percent', 'Full cycles and the pace of battery wear', 'Module temperature and cell balance', 'DC charging energy and regenerative braking'],
        img: 'bateria.jpg', alt: 'Battery screen: capacity, degradation, full cycles and lifetime forecast',
      },
      {
        id: 'bateria-historia', nav: 'Battery over time', k: 'Battery over time', t: 'How the battery changes month by month.',
        d: 'Battery capacity since your first day with Mileva, and module temperature against the outside temperature. Each chart comes with a short note on what it means and where the data comes from.',
        p: ['Battery capacity over time', 'Module and outside temperature', 'An explanation under every chart', 'Data from the battery computer (BMS)'],
        img: 'bateria-historia.jpg', alt: 'Charts of battery capacity over time and battery module temperature',
      },
      {
        id: 'aktywnosc', nav: 'Activity', k: 'Activity', t: 'What the car was doing, hour by hour.',
        d: 'A timeline shows when the car slept, was online, drove and charged. Below it, the battery level over the same time.',
        p: ['Any period from 24 hours to a month', 'Drives and charges on the timeline', 'Sleep and wake-ups', 'Battery level and temperature'],
        img: 'aktywnosc.jpg', alt: 'Car activity timeline: online, sleep, drives and charging',
      },
      {
        id: 'oprogramowanie', nav: 'Software', k: 'Software', t: 'Your car’s update history.',
        d: 'Every software version with its install date and how long it stayed until the next one. You also see whether an update is waiting.',
        p: ['Installed version', 'Pending update', 'Full version history', 'Average time between updates'],
        img: 'oprogramowanie.jpg', alt: 'Car software version history with install dates',
      },
    ],
    phone: {
      id: 'telefon', nav: 'On your phone', k: 'On phone and tablet', t: 'The same app in your pocket.',
      d: 'Mileva runs in the browser on your phone, tablet and computer. Nothing to install, and on a phone the menu sits at the bottom of the screen.',
      alts: ['Mileva dashboard on a phone', 'Drives and records on a phone', 'Battery on a phone'],
    },
    moreK: 'Also in Mileva',
    more: [
      { t: 'Several cars, one account', d: 'Switch between cars with one click.' },
      { t: 'Places and electricity prices', d: 'Home, work, favourite chargers: each place with its own price per kWh.' },
      { t: 'Car details', d: 'Factory configuration, battery chemistry, warranty and service history.' },
      { t: 'Data export', d: 'Download your whole history at any time.' },
      { t: 'Two-step sign-in', d: 'Authenticator app codes and backup codes.' },
      { t: 'Polish and English', d: 'The whole app in two languages, switched with one click.' },
      { t: 'Tutorial', d: 'A short step-by-step guide when you first sign in.' },
      { t: 'Read-only', d: 'Mileva never sends commands to the car. It only reads data and analyses it.' },
    ],
    ctaT: 'Want to see your Tesla in Mileva?',
    ctaD: 'Write to us and we will set up an account for you.',
    compare: 'Comparison with other apps',
  },
};

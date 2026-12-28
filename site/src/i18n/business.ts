/**
 * Teksty podstrony „Dla flot” (/dla-firm/, /en/business/). Zmiany wprowadzaj w obu językach.
 * Zrzuty w public/img/firmy/{pl,en}/ pokazują wymyśloną firmę, nigdy dane prawdziwych kont.
 */
import { FLEET_TIERS, SALES_FROM, money } from '../lib/pricing';
import type { Lang } from '../lib/paths';

interface BusinessText {
  metaTitle: string; metaDesc: string; navLabel: string;
  kicker: string; title: string; lead: string; cta: string; priceCta: string; trial: string;
  heroAlt: string; demoNote: string;
  sections: { id: string; k: string; t: string; d: string; p: string[]; img: string; alt: string }[];
  sameK: string; same: { t: string; d: string }[]; all: string;
  stepK: string; stepT: string; steps: { t: string; d: string }[];
  priceK: string; priceT: string; tiers: { cars: string; price: string }[]; per: string; priceNote: string;
  faqT: string; faq: { q: string; a: string }[];
  ctaT: string; ctaD: string;
}

const net = (lang: Lang) => FLEET_TIERS.map((t) => money(t.price, lang));
const salesDay = (lang: Lang) => new Date(`${SALES_FROM}T12:00:00Z`).toLocaleDateString(lang === 'pl' ? 'pl-PL' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
/** Zakresy liczby aut z progów cennika: „1–3”, „4–10”, a ostatni jako sama dolna granica. */
const ranges = FLEET_TIERS.map((t, i) => (FLEET_TIERS[i + 1] ? `${t.from}–${FLEET_TIERS[i + 1].from - 1}` : `${t.from}`));
const last = FLEET_TIERS.length - 1;

export const BUSINESS: Record<Lang, BusinessText> = {
  pl: {
    metaTitle: 'Mileva dla flot: firmowe auta Tesla w jednym panelu',
    metaDesc: 'Panel floty dla firm z autami Tesla: koszty ładowania, zużycie, pozycja zaparkowanych aut, raporty PDF i CSV dla księgowości oraz role dla zespołu.',
    navLabel: 'Dla flot',
    kicker: 'Dla firm z flotą aut, już od kilku samochodów',
    title: 'Wszystkie auta firmy w jednym widoku',
    lead: 'Mileva zbiera dane z firmowych aut Tesla i pokazuje, ile kosztuje cała flota, które auto odstaje od reszty i gdzie stoją samochody. Bez arkuszy i bez urządzeń w autach.',
    cta: 'Poproś o dostęp', priceCta: 'Zobacz ceny', trial: '14 dni za darmo, bez podawania karty.',
    heroAlt: 'Panel floty w Milevie: dystans, energia i koszty wszystkich aut, lista aut do sprawdzenia i mapa',
    demoNote: 'Zrzuty ekranu pokazują wymyśloną firmę i przykładowe dane.',
    sections: [
      {
        id: 'panel', k: 'Panel floty', t: 'Porównaj auta w jednej tabeli.',
        d: 'Każde auto ma swój wiersz: pozycja, bateria, przebieg, dystans, zużycie i koszt 100 km. Kliknij nagłówek, żeby posortować, albo auto, żeby zobaczyć szczegóły.',
        p: ['Sumy floty z porównaniem do poprzedniego okresu', 'Mapa z miejscami postoju aut', 'Aut w trasie nie pokazujemy na mapie'],
        img: 'mapa.jpg', alt: 'Mapa z zaparkowanymi autami firmy i tabela porównująca auta floty',
      },
      {
        id: 'raporty', k: 'Raporty', t: 'Gotowy raport dla szefa i księgowości.',
        d: 'Wybierz miesiąc, kwartał albo własny okres i pobierz podsumowanie całej floty. PDF nadaje się do wysłania, a CSV do arkusza.',
        p: ['Dystans, energia i koszt ładowań każdego auta', 'Liczba ładowań, których kosztu nie znamy', 'Bez tras i lokalizacji'],
        img: 'raport.jpg', alt: 'Raport floty w PDF: podsumowanie okresu, auta do sprawdzenia i tabela kosztów',
      },
      {
        id: 'zespol', k: 'Zespół', t: 'Każdy widzi tylko to, czego potrzebuje.',
        d: 'Zapraszasz osoby mailem i nadajesz im rolę. Same ustawiają hasło, a Ty w każdej chwili odbierasz dostęp.',
        p: ['Podgląd: panel i raporty, bez tras i lokalizacji', 'Manager: także jazdy, trasy i ładowania każdego auta', 'Wybierasz, które auta należą do floty, więc prywatne zostaje prywatne'],
        img: 'osoby.jpg', alt: 'Wybór aut należących do floty i lista osób z rolami Manager i Podgląd',
      },
    ],
    sameK: 'Ty wiesz pierwszy',
    same: [
      { t: 'Zużycie wyższe od reszty', d: 'Lista „Do sprawdzenia” wskazuje auto, które zużywa co najmniej 20% więcej niż pozostałe.' },
      { t: 'Ostrzeżenie o oponach', d: 'Widzisz, które auto zgłasza problem z ciśnieniem, zanim powie o tym kierowca.' },
      { t: 'Energia tracona na postoju', d: 'Pokazujemy auta, którym na parkingu szybko ubywa baterii.' },
      { t: 'Cisza w danych', d: 'Auto, które od tygodnia nie wysyła danych, od razu trafia na listę.' },
    ],
    all: 'Każde auto ma też wszystkie funkcje wersji dla osób prywatnych',
    stepK: 'Jak zacząć', stepT: 'Trzy kroki do panelu floty',
    steps: [
      { t: 'Napisz, ile masz aut', d: 'Wypełnij krótki formularz. Założymy konto firmy i ustalimy z Tobą zasady współpracy.' },
      { t: 'Połącz auta', d: 'Logujesz się na stronie Tesli kontem, na którym są firmowe auta, i zatwierdzasz klucz Milevy w każdym z nich.' },
      { t: 'Zaproś zespół', d: 'Dane zbierają się same. Dodajesz osoby, które mają widzieć panel, i pobierasz pierwszy raport.' },
    ],
    priceK: 'Cennik dla flot', priceT: 'Im więcej aut, tym niższa cena każdego',
    tiers: net('pl').map((price, i) => ({ price, cars: i === last ? `Od ${ranges[i]} aut` : `${ranges[i]} ${i === 0 ? 'auta' : 'aut'}` })),
    per: 'netto za auto miesięcznie',
    priceNote: `Do cen doliczamy 23% VAT. Stawka zależy od liczby aut i obowiązuje dla wszystkich aut na koncie. Płacisz za miesiąc z góry, a abonament nie odnawia się sam. Płatności przyjmujemy najwcześniej od ${salesDay('pl')}.`,
    faqT: 'Pytania firm',
    faq: [
      { q: 'Czym wersja dla flot różni się od prywatnej?', a: 'Każde auto ma w obu te same funkcje: jazdy, ładowania, koszty i baterię. Wersja dla flot dodaje panel całej floty, raporty zbiorcze i konta dla zespołu.' },
      { q: 'Czy Mileva śledzi kierowców?', a: 'Panel floty pokazuje tylko miejsce postoju, a auta w trasie bez położenia. Historię tras widzi konto firmy i osoby z rolą Manager. Lokalizację można wyłączyć dla całego konta. O monitorowaniu aut firma musi wcześniej poinformować pracowników.' },
      { q: 'Czy muszę montować coś w autach?', a: 'Nie. Dane przychodzą z oficjalnego Tesla Fleet API, za zgodą właściciela konta Tesli. Mileva tylko je odczytuje i nie wysyła komend do aut.' },
      { q: 'Skąd bierze się koszt ładowań?', a: 'Liczymy go z cen prądu, które ustawisz, np. osobno dla siedziby firmy. Historii Superchargerów z fakturami Tesla nie udostępnia kontom firmowym, więc tam też liczymy koszt z ustawionej ceny.' },
      { q: 'Czy dostanę fakturę VAT?', a: 'Tak, za każdą płatność, na dane firmy podane w zamówieniu.' },
      { q: 'Co z umową i danymi osobowymi?', a: 'Korzystanie z Milevy we flocie z autami pracowników wymaga osobnego uzgodnienia. Zrobimy to z Tobą przed startem, razem z zasadami powierzenia danych.' },
    ],
    ctaT: 'Pokaż nam swoją flotę', ctaD: 'Napisz, ile masz aut i jakie to modele. Odpiszemy, jak zacząć.',
  },
  en: {
    metaTitle: 'Mileva for fleets: your company Teslas in one panel',
    metaDesc: 'A fleet panel for companies with Tesla cars: charging costs, consumption, where parked cars are, PDF and CSV reports for accounting, and roles for your team.',
    navLabel: 'For fleets',
    kicker: 'For companies with a car fleet, from just a few cars',
    title: 'All your company cars in one view',
    lead: 'Mileva collects data from your company Teslas and shows what the whole fleet costs, which car stands out and where the cars are parked. No spreadsheets and no devices in the cars.',
    cta: 'Request access', priceCta: 'See prices', trial: '14 days free, no card needed.',
    heroAlt: 'Fleet panel in Mileva: distance, energy and costs of all cars, a list of cars to check and a map',
    demoNote: 'Screenshots show a made-up company and sample data.',
    sections: [
      {
        id: 'panel', k: 'Fleet panel', t: 'Compare your cars in one table.',
        d: 'Every car has its own row: position, battery, mileage, distance, consumption and cost per 100 km. Click a heading to sort, or a car to see its details.',
        p: ['Fleet totals compared with the previous period', 'A map of where the cars are parked', 'Cars on the road are not shown on the map'],
        img: 'mapa.jpg', alt: 'Map of parked company cars and a table comparing the cars in the fleet',
      },
      {
        id: 'raporty', k: 'Reports', t: 'A ready report for management and accounting.',
        d: 'Pick a month, a quarter or your own period and download a summary of the whole fleet. The PDF is ready to send, the CSV opens in a spreadsheet.',
        p: ['Distance, energy and charging cost of every car', 'The number of charges with an unknown cost', 'No routes and no locations'],
        img: 'raport.jpg', alt: 'Fleet report PDF: period summary, cars to check and a cost table',
      },
      {
        id: 'zespol', k: 'Team', t: 'Everyone sees only what they need.',
        d: 'You invite people by e-mail and give them a role. They set their own password, and you can remove their access at any time.',
        p: ['Viewer: the panel and reports, no routes or locations', 'Manager: also drives, routes and charging of every car', 'You choose which cars belong to the fleet, so a private car stays private'],
        img: 'osoby.jpg', alt: 'Choosing the cars in the fleet and a list of people with Manager and Viewer roles',
      },
    ],
    sameK: 'You know first',
    same: [
      { t: 'Higher consumption than the rest', d: 'The “To check” list points out a car that uses at least 20% more than the others.' },
      { t: 'Tyre warnings', d: 'You see which car reports a pressure problem before the driver mentions it.' },
      { t: 'Energy lost while parked', d: 'We show the cars whose battery drains quickly in the car park.' },
      { t: 'No data', d: 'A car that has sent nothing for a week goes straight onto the list.' },
    ],
    all: 'Every car also has all the features of the private version',
    stepK: 'Get started', stepT: 'Three steps to your fleet panel',
    steps: [
      { t: 'Tell us how many cars you have', d: 'Fill in a short form. We will create a company account and agree the terms with you.' },
      { t: 'Connect the cars', d: 'Sign in on Tesla’s website with the account that holds the company cars and approve the Mileva key in each of them.' },
      { t: 'Invite your team', d: 'Data collects itself. Add the people who should see the panel and download your first report.' },
    ],
    priceK: 'Fleet pricing', priceT: 'The more cars, the lower the price of each',
    tiers: net('en').map((price, i) => ({ price, cars: i === last ? `${ranges[i]} or more cars` : `${ranges[i]} cars` })),
    per: 'net per car per month',
    priceNote: `We add 23% VAT to these prices. The rate depends on the number of cars and applies to every car on the account. You pay for a month in advance and the subscription does not renew by itself. We accept payments from ${salesDay('en')} at the earliest.`,
    faqT: 'Questions from companies',
    faq: [
      { q: 'How is the fleet version different from the private one?', a: 'Every car has the same features in both: drives, charging, costs and battery. The fleet version adds a panel of the whole fleet, summary reports and accounts for your team.' },
      { q: 'Does Mileva track drivers?', a: 'The fleet panel shows only where a car is parked, and cars on the road without a position. Route history is visible to the company account and people with the Manager role. Location can be turned off for the whole account. The company must tell its employees about car monitoring in advance.' },
      { q: 'Do I need to install anything in the cars?', a: 'No. Data comes from the official Tesla Fleet API with the consent of the Tesla account owner. Mileva only reads it and sends no commands to the cars.' },
      { q: 'Where do charging costs come from?', a: 'We calculate them from the electricity prices you set, for example a separate one for your head office. Tesla does not provide Supercharger history with invoices to business accounts, so there we also use the price you set.' },
      { q: 'Will I get a VAT invoice?', a: 'Yes, for every payment, with the company details given in the order.' },
      { q: 'What about the contract and personal data?', a: 'Using Mileva for a fleet driven by employees requires a separate arrangement. We will agree it with you before you start, together with the data processing terms.' },
    ],
    ctaT: 'Show us your fleet', ctaD: 'Tell us how many cars you have and which models. We will write back with how to start.',
  },
};

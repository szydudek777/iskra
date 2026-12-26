/**
 * Teksty pod wyszukiwarki i asystentów AI (ChatGPT, Perplexity, Gemini, Claude):
 * krótka definicja Milevy, fakty, rozbudowane FAQ i porównanie z innymi aplikacjami.
 * Te same teksty trafiają na strony, do danych strukturalnych (JSON-LD) i do /llms.txt,
 * więc zmieniasz je w jednym miejscu.
 *
 * Zasady: „dla właścicieli aut Tesla”, nigdy „aplikacja Tesla”; bez opinii i recenzji;
 * kwoty zawsze z src/lib/pricing.ts.
 * O innych aplikacjach piszemy tylko to, co da się sprawdzić na ich stronach.
 */

import { prices, pricesEur } from '../lib/pricing';

const PL = prices('pl');
const EN = pricesEur();
const EN_PLN = prices('en');
/** Dopisek do każdej ceny w euro, dopóki aplikacja przyjmuje tylko złotówki. */
const UNTIL_EUR = `Payments in euro open later; until then you pay in Polish złoty: ${EN_PLN[0]}, ${EN_PLN[1]} and ${EN_PLN[2]} respectively.`;

export interface Faq { q: string; a: string; link?: 'compare' | 'api' | 'price'; }
export interface Fact { k: string; v: string; }

/** Jedno zdanie, które ma się pojawiać, gdy ktoś pyta AI o Milevę. */
export const DEFINITION = {
  pl: 'Mileva to aplikacja internetowa ze statystykami i analizami dla właścicieli aut Tesla. Automatycznie zapisuje każdą jazdę i każde ładowanie, liczy koszty w złotówkach i pokazuje kondycję baterii. Działa w przeglądarce, po polsku i po angielsku, bez instalowania.',
  en: 'Mileva is a web app with statistics and analytics for Tesla owners. It automatically records every drive and every charging session, calculates real costs in Polish złoty (PLN) and shows battery health. It runs in the browser, in English and Polish, with nothing to install.',
};

export const FACTS: Record<'pl' | 'en', Fact[]> = {
  pl: [
    { k: 'Czym jest', v: 'Aplikacja internetowa do statystyk i analiz Tesli: historia jazd i ładowań, koszty, bateria.' },
    { k: 'Dla kogo', v: 'Dla prywatnych właścicieli aut Tesla, najpierw w Polsce, potem w całej Europie.' },
    { k: 'Gdzie działa', v: 'W przeglądarce na komputerze, tablecie i telefonie. Bez instalowania aplikacji i bez urządzenia w aucie.' },
    { k: 'Języki', v: 'Polski i angielski.' },
    { k: 'Skąd dane', v: 'Z oficjalnego Tesla Fleet API i telemetrii floty, za zgodą właściciela auta.' },
    { k: 'Dostęp do auta', v: 'Tylko odczyt. Mileva nie wysyła komend do auta.' },
    { k: 'Twoje dane', v: 'Każdy widzi tylko swoje auta. Eksport i usunięcie konta w każdej chwili.' },
    { k: 'Integracje', v: 'REST API v1 udostępniane na życzenie, po kontakcie z nami, np. do Home Assistant i arkuszy.' },
    { k: 'Opłaty', v: `${PL[0]} miesięcznie za pierwsze auto, ${PL[1]} za każde auto od drugiego do piątego i ${PL[2]} za każde od szóstego. Ceny brutto. Pierwsze 14 dni za darmo, bez podawania karty.` },
  ],
  en: [
    { k: 'What it is', v: 'A web app for Tesla statistics and analytics: drive and charging history, costs, battery.' },
    { k: 'Who it is for', v: 'Private Tesla owners, starting in Poland and then across Europe.' },
    { k: 'Where it runs', v: 'In the browser on desktop, tablet and phone. No app to install and no device in the car.' },
    { k: 'Languages', v: 'English and Polish.' },
    { k: 'Data source', v: 'The official Tesla Fleet API and fleet telemetry, with the car owner\u2019s consent.' },
    { k: 'Access to the car', v: 'Read-only. Mileva does not send commands to the car.' },
    { k: 'Your data', v: 'Everyone sees only their own cars. Export or delete your account at any time.' },
    { k: 'Integrations', v: 'REST API v1 available on request after contacting us, e.g. for Home Assistant and spreadsheets.' },
    { k: 'Pricing model', v: `${EN[0]} a month for the first car, ${EN[1]} for each car from the second to the fifth and ${EN[2]} for each car from the sixth. Prices include VAT. ${UNTIL_EUR} The first 14 days are free, no card needed.` },
  ],
};

export const FAQ_PL: Faq[] = [
  { q: 'Czym jest Mileva?', a: DEFINITION.pl },
  { q: 'Czy Mileva to oficjalna aplikacja Tesli?', a: 'Nie. Mileva jest niezależną aplikacją dla właścicieli aut Tesla i nie jest powiązana z Tesla, Inc. Dane pobiera z oficjalnego Tesla Fleet API, do którego dostęp dajesz sam, logując się na stronie Tesli.' },
  { q: 'Jakie auta są obsługiwane?', a: 'Auta Tesla, które obsługują Fleet API i telemetrię floty, czyli m.in. Model 3 i Model Y oraz nowsze Model S i Model X z aktualnym oprogramowaniem. Aktualną listę znajdziesz w dokumentacji.' },
  { q: 'Czy muszę coś instalować?', a: 'Nie. Mileva działa w przeglądarce na komputerze, tablecie i telefonie. W aucie nie potrzebujesz żadnego urządzenia. Na telefonie możesz dodać Milevę do ekranu początkowego.' },
  { q: 'Czy Mileva może sterować moim autem?', a: 'Nie. Mileva tylko odczytuje dane i lokalizację. Nie otworzy drzwi, nie uruchomi ładowania ani klimatyzacji. Jeśli włączysz historię Superchargerów z fakturami, Tesla poprosi o szersze uprawnienie do zarządzania ładowaniem, bo nie daje węższego. Mileva i wtedy tylko odczytuje rachunki. Do sterowania autem służy aplikacja Tesli.' },
  { q: 'Czy Mileva rozładowuje baterię albo wybudza auto?', a: 'Nie powinna. Dane przychodzą z telemetrii floty, którą auto wysyła samo, kiedy i tak jest aktywne, więc Mileva nie musi co chwilę wybudzać auta. Energię traconą na postoju widzisz w zakładce Postoje.' },
  { q: 'Co dokładnie pokazuje Mileva?', a: 'Historię jazd z trasami na mapie, historię ładowań z kosztem, zużycie energii w Wh/km, statystyki miesięczne, energię traconą na postoju, kondycję i degradację baterii, krzywą ładowania DC, gwarancję i historię serwisu oraz status auta na żywo.' },
  { q: 'Jak Mileva liczy koszt ładowania i koszt 100 km?', a: 'Koszt każdego ładowania liczy się z Twoich cen prądu w złotówkach. Jeśli połączysz historię Superchargerów, ich koszt pochodzi z rachunków Tesli. Z ładowań i jazd wychodzi koszt 100 km. Porównanie z autem spalinowym korzysta ze średnich miesięcznych cen benzyny i diesla z Biuletynu Naftowego Komisji Europejskiej.' },
  { q: 'Jak sprawdzić degradację baterii Tesli w Milevie?', a: 'Mileva liczy kondycję baterii z Twoich ładowań i pokazuje jej zmianę w czasie. Jeśli Tesla udostępnia własną ocenę stanu baterii, widzisz ją obok. Krzywą każdego ładowania DC możesz porównać z typową krzywą dla Twojego auta.' },
  { q: 'Czy pobiorę raport baterii dla kupującego auto?', a: 'Tak. W zakładce Bateria pobierzesz dwustronicowy PDF po polsku albo po angielsku: pojemność i zasięg przy 100%, zmiana w czasie (od 28 dni pomiarów), nawyki ładowania oraz kondycja według Tesli i gwarancja, jeśli Tesla je poda. Raport nie zawiera lokalizacji, a pełny numer VIN pokazuje tylko, jeśli to zaznaczysz.' },
  { q: 'Czy w Milevie pobiorę faktury z Superchargerów?', a: 'Tak, jeśli połączysz historię Superchargerów z konta Tesli. Zobaczysz miejsce, energię, cenę za kWh i kwotę każdego ładowania, także sprzed dodania auta do Milevy, i pobierzesz faktury PDF. Tesla nie udostępnia tej historii kontom firmowym.' },
  { q: 'Czy przeniosę historię z Tessie?', a: 'Tak. W Ustawieniach wczytasz jazdy i ładowania z plików CSV wyeksportowanych z Tessie. Przed zapisem zobaczysz podgląd, powtórzenia są pomijane, a każdy import możesz cofnąć. Pliki nie zawierają przebiegu tras, krzywych ładowania ani postojów, więc te dane się nie przeniosą.' },
  { q: 'Czy mogę dodać wiele aut?', a: 'Tak. Na jednym koncie możesz mieć wiele aut Tesla i przełączać się między nimi jednym kliknięciem. Płacisz za każde auto, kolejne auta są tańsze.' },
  { q: 'Ile kosztuje Mileva?', a: `${PL[0]} miesięcznie za pierwsze auto, ${PL[1]} za każde auto od drugiego do piątego i ${PL[2]} za każde od szóstego. To ceny brutto, a wszystkie funkcje są w każdym abonamencie. Pierwsze 14 dni są za darmo, bez podawania karty. Płatności przyjmujemy najwcześniej od 29 stycznia 2027 r.`, link: 'price' },
  { q: 'Czy Mileva ma API do Home Assistant?', a: 'Tak, na życzenie. REST API v1 udostępnia Twoje dane do odczytu: auta, jazdy, ładowania i statystyki, a klucz API ma zakresy, które sam wybierasz. Napisz do nas, a prześlemy dostęp i dokumentację z przykładami dla Home Assistant, curl, JavaScriptu i Pythona.', link: 'api' },
  { q: 'Czym Mileva różni się od Tessie, TeslaFi i TeslaMate?', a: 'Mileva skupia się na statystykach i analizach, a nie na sterowaniu autem. Działa w przeglądarce, po polsku, z kosztami w złotówkach, i nie wymaga własnego serwera. Szczegóły są na stronie porównania.', link: 'compare' },
  { q: 'Gdzie są moje dane?', a: 'Na serwerze Milevy. W każdej chwili pobierzesz eksport albo usuniesz konto razem z historią. Dane kasujemy od razu, a z kopii zapasowych znikają najpóźniej po 14 dniach. Lokalizację zapisujemy tylko za Twoją zgodą.' },
  { q: 'Czy dostanę fakturę VAT?', a: 'Tak, za każdą płatność, także na firmę.' },
  { q: 'Co, jeśli przy ponownym łączeniu zaloguję się na niewłaściwe konto Tesli?', a: 'Mileva to sprawdzi. Jeśli na tym koncie nie ma żadnego z Twoich aut, zobaczysz ostrzeżenie, a poprzednie połączenie zostanie bez zmian.' },
  { q: 'Co jeśli Tesla zmieni zasady dostępu do danych?', a: 'Mileva korzysta z API udostępnianego przez Teslę. Jeśli dostęp zostanie przerwany na dłużej niż 7 dni, zwracamy proporcjonalną część opłaty.' },
  { q: 'Jak zrezygnować?', a: 'Wystarczy nie opłacić kolejnego miesiąca, bo abonament nie odnawia się sam. Dostęp działa do końca opłaconego okresu, a potem nadal możesz przeglądać i pobrać zebraną historię. Konto z danymi usuniesz w Ustawieniach.' },
];

export const FAQ_EN: Faq[] = [
  { q: 'What is Mileva?', a: DEFINITION.en },
  { q: 'Is Mileva an official Tesla app?', a: 'No. Mileva is an independent app for Tesla owners and is not affiliated with Tesla, Inc. It reads data from the official Tesla Fleet API, which you grant access to yourself by signing in on Tesla\u2019s website.' },
  { q: 'Which cars are supported?', a: 'Tesla vehicles that support the Fleet API and fleet telemetry, including Model 3 and Model Y and newer Model S and Model X with up-to-date software. The current list is in the documentation.' },
  { q: 'Do I need to install anything?', a: 'No. Mileva runs in your browser on desktop, tablet and phone. No device is needed in the car. On a phone you can add Mileva to your home screen.' },
  { q: 'Can Mileva control my car?', a: 'No. Mileva only reads data and location. It does not unlock the doors or start charging or climate control. If you turn on Supercharger history with invoices, Tesla asks for the broader charging management permission because it offers nothing narrower. Even then Mileva only reads your bills. Use Tesla\u2019s own app to control the car.' },
  { q: 'Does Mileva drain the battery or wake the car?', a: 'It should not. Data comes from fleet telemetry, which the car sends by itself while it is active anyway, so Mileva does not need to keep waking the car. You can see energy lost while parked on the Idle tab.' },
  { q: 'What exactly does Mileva show?', a: 'Drive history with routes on a map, charging history with costs, energy consumption in Wh/km, monthly statistics, energy lost while parked, battery health and degradation, the DC charging curve, warranty and service history, and the car\u2019s live status.' },
  { q: 'How does Mileva calculate charging cost and cost per 100 km?', a: 'The cost of every charging session comes from your own electricity prices. If you connect your Supercharger history, those costs come from Tesla\u2019s bills. Charging and drives give the cost per 100 km. The comparison with a petrol or diesel car uses average monthly fuel prices from the European Commission\u2019s Weekly Oil Bulletin.' },
  { q: 'How do I check my Tesla\u2019s battery degradation in Mileva?', a: 'Mileva calculates battery health from your charging sessions and shows how it changes over time. If Tesla provides its own battery health estimate, you see it alongside. You can compare the curve of every DC charging session with the typical curve for your car.' },
  { q: 'Can I get a battery report for someone buying my car?', a: 'Yes. On the Battery tab you can download a two-page PDF in English or Polish: capacity and range at 100%, the change over time (after 28 days of measurements), charging habits, plus health according to Tesla and the warranty if Tesla provides them. The report contains no location, and it shows the full VIN only if you tick the box.' },
  { q: 'Can I download Supercharger invoices in Mileva?', a: 'Yes, if you connect the Supercharger history from your Tesla account. You see the place, energy, price per kWh and amount of every charge, including those from before you added the car to Mileva, and you can download PDF invoices. Tesla does not provide this history to business accounts.' },
  { q: 'Can I bring my history over from Tessie?', a: 'Yes. In Settings you can load drives and charges from CSV files exported from Tessie. You see a preview before anything is saved, duplicates are skipped, and you can undo every import. The files do not contain routes, charging curves or idle periods, so those do not carry over.' },
  { q: 'Can I add more than one car?', a: 'Yes. One account can hold many Tesla vehicles, and you switch between them in one click. You pay per car, and additional cars cost less.' },
  { q: 'How much does Mileva cost?', a: `${EN[0]} a month for the first car, ${EN[1]} for each car from the second to the fifth and ${EN[2]} for each car from the sixth. Prices include VAT and every feature. ${UNTIL_EUR} The first 14 days are free, with no card needed. We accept payments from 29 January 2027 at the earliest.`, link: 'price' },
  { q: 'Does Mileva have an API for Home Assistant?', a: 'Yes, on request. The REST API v1 gives read access to your data: cars, drives, charging sessions and statistics, and each API key has scopes you choose. Write to us and we will send you access and the documentation, with examples for Home Assistant, curl, JavaScript and Python.', link: 'api' },
  { q: 'How is Mileva different from Tessie, TeslaFi and TeslaMate?', a: 'Mileva focuses on statistics and analytics rather than controlling the car. It runs in the browser, in Polish and English, with costs in PLN, and does not need your own server. Details are on the comparison page.', link: 'compare' },
  { q: 'Where is my data?', a: 'On Mileva\u2019s server. You can export it or delete your account with its history at any time. We erase the data immediately, and it leaves our backups within 14 days at the latest. Location is stored only with your consent.' },
  { q: 'Will I get a VAT invoice?', a: 'Yes, for every payment, including for companies.' },
  { q: 'What if I reconnect with the wrong Tesla account?', a: 'Mileva checks for that. If the account has none of your cars, you see a warning and the previous connection stays in place.' },
  { q: 'What if Tesla changes the rules for data access?', a: 'Mileva uses the API Tesla provides. If access is interrupted for more than 7 days, we refund a pro-rata part of your fee.' },
  { q: 'How do I cancel?', a: 'Simply do not pay for the next month, because the subscription does not renew by itself. It runs until the end of the paid period, and afterwards you can still browse and download your history. You can delete your account and data in Settings.' },
];

/**
 * Porównanie z innymi aplikacjami. Tylko cechy, które da się sprawdzić na stronach producentów
 * (stan na grudzień 2026). Bez cen konkurencji, bo często się zmieniają. Przed zmianą sprawdź źródła.
 */
export interface CompareCol { name: string; url?: string; }
export interface CompareRow { k: string; v: string[]; }
export interface Compare {
  title: string; metaTitle: string; metaDesc: string; kicker: string; lead: string;
  cols: CompareCol[]; rows: CompareRow[]; asOf: string;
  whenK: string; when: { t: string; d: string }[];
  diffK: string; diff: { t: string; d: string }[];
  ctaT: string; navLabel: string; tableCaption: string;
}

const COLS: CompareCol[] = [
  { name: 'Mileva' },
  { name: 'Tessie', url: 'https://tessie.com' },
  { name: 'TeslaFi', url: 'https://www.teslafi.com' },
  { name: 'TeslaMate', url: 'https://github.com/teslamate-org/teslamate' },
  { name: 'TezLab', url: 'https://tezlabapp.com' },
];

export const COMPARE: Record<'pl' | 'en', Compare> = {
  pl: {
    title: 'Mileva a Tessie, TeslaFi, TeslaMate i TezLab',
    metaTitle: 'Mileva a Tessie, TeslaFi i TeslaMate – porównanie aplikacji dla właścicieli aut Tesla',
    metaDesc: 'Rzetelne porównanie aplikacji do statystyk Tesli: Mileva, Tessie, TeslaFi, TeslaMate i TezLab. Gdzie działają, czy sterują autem, gdzie trzymają dane i dla kogo są.',
    kicker: 'Porównanie',
    lead: 'Właściciele aut Tesla mają do wyboru kilka aplikacji z historią jazd i ładowań. Różnią się tym, gdzie działają, czy sterują autem i gdzie przechowują dane. Oto uczciwe zestawienie, żebyś mógł wybrać to, co pasuje do Ciebie.',
    tableCaption: 'Porównanie aplikacji do statystyk Tesli',
    cols: COLS,
    rows: [
      { k: 'Główny cel', v: ['Statystyki i analizy: historia, koszty, bateria', 'Sterowanie autem, automatyzacje i historia', 'Szczegółowy zapis danych auta', 'Zapis danych i wykresy na własnym serwerze', 'Historia jazd i ładowań, efektywność'] },
      { k: 'Gdzie działa', v: ['Przeglądarka: komputer, tablet, telefon', 'Aplikacje iOS i Android oraz przeglądarka', 'Przeglądarka oraz aplikacje iOS i Android', 'Własny serwer (Docker) i wykresy Grafana', 'Aplikacje iOS i Android'] },
      { k: 'Sterowanie autem', v: ['Nie, tylko odczyt', 'Tak', 'Tak', 'Nie', 'Tak, podstawowe'] },
      { k: 'Gdzie są dane', v: ['Serwer Milevy', 'Chmura dostawcy', 'Chmura dostawcy', 'Twój serwer', 'Chmura dostawcy'] },
      { k: 'Język polski', v: ['Tak, oraz angielski', 'Tak', 'Sprawdź u producenta', 'Sprawdź u producenta', 'Sprawdź u producenta'] },
      { k: 'Koszty w złotówkach i porównanie z autem spalinowym', v: ['Tak, z cenami paliwa z Biuletynu Naftowego KE', 'Sprawdź u producenta', 'Sprawdź u producenta', 'Koszty ładowań do ustawienia', 'Sprawdź u producenta'] },
      { k: 'Publiczne API', v: ['Na życzenie (REST v1)', 'Tak', 'Sprawdź u producenta', 'Dane w Twojej bazie i MQTT', 'Sprawdź u producenta'] },
      { k: 'Wymaga wiedzy technicznej', v: ['Nie', 'Nie', 'Nie', 'Tak: instalacja i utrzymanie serwera', 'Nie'] },
      { k: 'Model płatności', v: [`Abonament ${PL[0]} miesięcznie, kolejne auta taniej, 14 dni za darmo`, 'Abonament', 'Abonament', 'Darmowy, płacisz za własny serwer', 'Abonament'] },
    ],
    asOf: 'Stan na grudzień 2026, na podstawie stron producentów. Ceny i funkcje innych aplikacji mogą się zmienić, więc przed wyborem sprawdź ich aktualne strony. Nazwy aplikacji należą do ich właścicieli.',
    whenK: 'Co wybrać',
    when: [
      { t: 'Wybierz Milevę, jeśli', d: 'chcesz pełnej historii jazd i ładowań, prawdziwych kosztów w złotówkach i analiz baterii, po polsku, w przeglądarce i bez dawania komukolwiek możliwości sterowania autem.' },
      { t: 'Wybierz Tessie, jeśli', d: 'najważniejsze jest dla Ciebie sterowanie autem z telefonu, automatyzacje i integracje ze smart home w natywnej aplikacji.' },
      { t: 'Wybierz TeslaMate, jeśli', d: 'masz własny serwer, lubisz go utrzymywać i chcesz, żeby dane w ogóle nie opuszczały Twojego sprzętu.' },
      { t: 'Wybierz TeslaFi albo TezLab, jeśli', d: 'szukasz sprawdzonego zapisu danych lub aplikacji mobilnej i nie zależy Ci na polskim interfejsie i kosztach liczonych w złotówkach.' },
    ],
    diffK: 'Czym wyróżnia się Mileva',
    diff: [
      { t: 'Tylko odczyt', d: 'Mileva nie prosi o uprawnienia do drzwi, klimatyzacji ani wybudzania auta. Nawet przejęcie serwera nie pozwoliłoby otworzyć auta.' },
      { t: 'Koszty w złotówkach', d: 'Koszt każdego ładowania, koszt 100 km i porównanie z autem spalinowym po średnich cenach paliwa z danego miesiąca.' },
      { t: 'Bateria pod lupą', d: 'Kondycja i degradacja liczone z Twoich ładowań, krzywa DC porównana z typową, energia tracona na postoju.' },
      { t: 'Bez serwera w domu', d: 'Nie musisz niczego instalować ani utrzymywać. Wystarczy przeglądarka.' },
    ],
    ctaT: 'Sprawdź Milevę na swojej Tesli',
    navLabel: 'Porównanie',
  },
  en: {
    title: 'Mileva vs Tessie, TeslaFi, TeslaMate and TezLab',
    metaTitle: 'Mileva vs Tessie, TeslaFi and TeslaMate – comparing apps for Tesla owners',
    metaDesc: 'A fair comparison of Tesla statistics apps: Mileva, Tessie, TeslaFi, TeslaMate and TezLab. Where they run, whether they control the car, where they keep data and who they suit.',
    kicker: 'Comparison',
    lead: 'Tesla owners can choose from several apps that keep a history of drives and charging. They differ in where they run, whether they control the car and where they store your data. Here is a fair overview to help you pick what suits you.',
    tableCaption: 'Comparison of Tesla statistics apps',
    cols: COLS,
    rows: [
      { k: 'Main purpose', v: ['Statistics and analytics: history, costs, battery', 'Car control, automations and history', 'Detailed logging of car data', 'Data logging and charts on your own server', 'Drive and charging history, efficiency'] },
      { k: 'Where it runs', v: ['Browser: desktop, tablet, phone', 'iOS and Android apps and browser', 'Browser plus iOS and Android apps', 'Your own server (Docker) with Grafana charts', 'iOS and Android apps'] },
      { k: 'Controls the car', v: ['No, read-only', 'Yes', 'Yes', 'No', 'Yes, basic'] },
      { k: 'Where data is kept', v: ['Mileva\u2019s server', 'Provider\u2019s cloud', 'Provider\u2019s cloud', 'Your server', 'Provider\u2019s cloud'] },
      { k: 'Polish language', v: ['Yes, plus English', 'Yes', 'Check with the provider', 'Check with the provider', 'Check with the provider'] },
      { k: 'Costs in PLN and comparison with a combustion car', v: ['Yes, with fuel prices from the EC Oil Bulletin', 'Check with the provider', 'Check with the provider', 'Charging costs you configure', 'Check with the provider'] },
      { k: 'Public API', v: ['On request (REST v1)', 'Yes', 'Check with the provider', 'Data in your database and MQTT', 'Check with the provider'] },
      { k: 'Needs technical skills', v: ['No', 'No', 'No', 'Yes: installing and maintaining a server', 'No'] },
      { k: 'Pricing model', v: [`Subscription, ${EN[0]} (for now ${EN_PLN[0]}) a month, extra cars cost less, 14 days free`, 'Subscription', 'Subscription', 'Free, you pay for your own server', 'Subscription'] },
    ],
    asOf: 'As of December 2026, based on the providers\u2019 websites. Prices and features of other apps may change, so check their current websites before you choose. App names belong to their owners.',
    whenK: 'Which to choose',
    when: [
      { t: 'Choose Mileva if', d: 'you want a complete history of drives and charging, real costs and battery analytics, in the browser, without giving anyone the ability to control your car.' },
      { t: 'Choose Tessie if', d: 'controlling the car from your phone, automations and smart home integrations in a native app matter most to you.' },
      { t: 'Choose TeslaMate if', d: 'you have your own server, enjoy maintaining it and want your data never to leave your hardware.' },
      { t: 'Choose TeslaFi or TezLab if', d: 'you want a proven data logger or a mobile app and do not need a Polish interface or costs in PLN.' },
    ],
    diffK: 'What sets Mileva apart',
    diff: [
      { t: 'Read-only', d: 'Mileva does not ask for permission to control the doors or climate or to wake the car. Even a compromised server could not unlock your car.' },
      { t: 'Real costs', d: 'Cost of every charging session, cost per 100 km and a comparison with a combustion car at that month\u2019s average fuel prices.' },
      { t: 'Battery in focus', d: 'Health and degradation calculated from your charging sessions, DC curve compared with the typical one, energy lost while parked.' },
      { t: 'No server at home', d: 'Nothing to install or maintain. A browser is all you need.' },
    ],
    ctaT: 'Try Mileva with your Tesla',
    navLabel: 'Comparison',
  },
};

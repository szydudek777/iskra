/** Teksty strony (PL). Kluczowe hasła pochodzą z dokumentu „Mileva – Lean Canvas i plan przekazu”. */
import { FAQ_PL } from './geo';
const pl = {
  "nav": [
    "Funkcje",
    "Dla flot",
    "Bezpieczeństwo",
    "Jak zacząć",
    "Cennik",
    "FAQ"
  ],
  "login": "Zaloguj się",
  "try": "Poproś o dostęp",
  "tryLong": "Poproś o dostęp",
  "how": "Jak to działa",
  "eyebrow": "Aplikacja dla właścicieli aut Tesla",
  "pos": "Twoje miejsce na statystyki i analizy Tesli",
  "h1a": "Cała historia Twojego auta",
  "h1b": "w jednym miejscu.",
  "sub": "Statystyki i analizy każdej jazdy, każdego ładowania i każdej złotówki, zbierane automatycznie. Po polsku, w przeglądarce, z danymi na serwerze w UE.",
  "trialNote": "14 dni za darmo, bez podawania karty. Niczego nie instalujesz. Działa na komputerze, tablecie i telefonie.",
  "probK": "Znasz to?",
  "probT1": "Aplikacja w aucie pokazuje teraz.",
  "probT2": "Mileva pokazuje wszystko, co było.",
  "problems": [
    {
      "t": "Brak historii",
      "d": "Widzisz stan auta tu i teraz. Nie widzisz, jak jeździłeś przez ostatni miesiąc."
    },
    {
      "t": "Brak prawdziwych kosztów",
      "d": "Nie wiesz, ile kosztuje 100 km przy ładowaniu w domu, na AC i na szybkiej ładowarce."
    },
    {
      "t": "Niepewność o baterię",
      "d": "Trudno ocenić, czy bateria traci pojemność i czy auto ładuje się tak szybko, jak powinno."
    }
  ],
  "pilK": "Statystyki i analizy",
  "pilT": "Trzy obszary analiz. Bez ręcznego zapisywania.",
  "pillars": [
    {
      "k": "Historia",
      "t": "Nic nie musisz zapisywać.",
      "d": "Mileva pamięta każdą jazdę i każde ładowanie.",
      "p": [
        "Jazdy i trasy na mapie",
        "Historia ładowań",
        "Statystyki miesięczne",
        "Import historii z Tessie",
        "Eksport danych"
      ]
    },
    {
      "k": "Koszty w złotówkach",
      "t": "Wiesz, ile naprawdę kosztuje Cię kilometr.",
      "d": "Według Twoich taryf, z porównaniem do auta spalinowego.",
      "p": [
        "Koszt każdego ładowania w PLN",
        "Rachunki i faktury PDF z Superchargerów",
        "Koszt 100 km",
        "Energia tracona na postoju"
      ]
    },
    {
      "k": "Bateria i auto",
      "t": "Widzisz kondycję baterii i samochodu.",
      "d": "Analizy liczone z Twoich ładowań, nie z ogólnych tabel.",
      "p": [
        "Zdrowie i degradacja baterii",
        "Raport baterii w PDF dla kupującego auto",
        "Krzywa ładowania DC porównana z typową",
        "Gwarancja i historia serwisu"
      ]
    }
  ],
  "pilMore": ["Więcej o jazdach i trasach","Więcej o kosztach","Więcej o baterii"],
  "heatMore": "Więcej o mapie cieplnej",
  "allFeatures": "Zobacz wszystkie funkcje ze zrzutami ekranu",
  "heatK": "Mapa cieplna",
  "heatT": "Zobacz, gdzie jeździsz najczęściej.",
  "heatD": "Wszystkie jazdy na jednej mapie. Pojedyncze przejazdy są niebieskie, a im częściej jeździsz daną drogą, tym bardziej robi się czerwona.",
  "heatP": ["Dowolny okres: tydzień, miesiąc albo cały rok", "Okres zawęzisz jednym kliknięciem w wykres", "Mapa z naszego serwera, bez zewnętrznego śledzenia", "Tylko jeśli zgodzisz się na zapis lokalizacji"],
  "heatAlt": "Mapa cieplna jazd w Milevie: najczęstsze drogi są czerwone, rzadkie niebieskie",
  "heatNote": "Na zrzucie przykładowe jazdy demonstracyjne.",
  "extraK": "Także w Milevie",
  "extras": [
    {
      "t": "Status na żywo",
      "d": "Bateria, zasięg, temperatury i zamki odświeżane z telemetrii."
    },
    {
      "t": "Historia aktualizacji",
      "d": "Wersje oprogramowania auta z datą instalacji."
    },
    {
      "t": "Wiele aut na jednym koncie",
      "d": "Przełączasz się między autami jednym kliknięciem."
    },
    {
      "t": "API na życzenie",
      "d": "Dane w Home Assistant, Skrótach na iPhonie i arkuszach. Dostęp po kontakcie z nami."
    }
  ],
  "splitK": "Dla kogo",
  "splitT": "Jedno auto czy cała flota",
  "split": [
    { "t": "Dla Ciebie", "d": "Historia jazd, ładowań, kosztów i baterii Twojej Tesli. Także wielu aut na jednym koncie i w małej firmie bez floty.", "a": "Zobacz funkcje" },
    { "t": "Dla flot", "d": "To samo dla każdego auta, a do tego panel całej floty, raporty dla księgowości i dostęp dla zespołu.", "a": "Zobacz wersję dla flot" }
  ],
  "secK": "Bezpieczeństwo",
  "secT": "Twoje dane pod kontrolą",
  "secMain": {
    "t": "Tylko odczyt. Żadnych komend do auta.",
    "d": "Mileva tylko czyta dane i je analizuje. Nie prosi o uprawnienia do drzwi, klimatyzacji ani wybudzania auta. Jedyny wyjątek jest dobrowolny: historię Superchargerów z fakturami Tesla udostępnia razem z uprawnieniem do zarządzania ładowaniem. Włączasz ją osobno, a Mileva i tak tylko odczytuje rachunki."
  },
  "security": [
    {
      "t": "Serwer w UE, dane tylko dla Ciebie",
      "d": "Baza i kopie zapasowe są na serwerze we Włoszech. Każdy widzi wyłącznie swoje auta i ich historię. Eksport i usunięcie konta w każdej chwili."
    },
    {
      "t": "Szyfrowane tokeny",
      "d": "Dostęp do auta przechowujemy zaszyfrowany. Nie znamy Twojego hasła do konta Tesla."
    },
    {
      "t": "Logowanie dwuetapowe",
      "d": "Kod z aplikacji uwierzytelniającej i kody zapasowe."
    },
    {
      "t": "Lokalizacja tylko za zgodą",
      "d": "Bez zgody nie zapisujemy położenia. Mapy działają na własnym serwerze, bez śledzenia."
    }
  ],
  "secNote": "Mówimy wprost: Tesla może zmienić zasady dostępu do danych. Co wtedy, opisujemy w FAQ.",
  "stepK": "Jak zacząć",
  "stepT": "Trzy kroki do pierwszej analizy",
  "steps": [
    {
      "t": "Poproś o dostęp",
      "d": "Wypełnij krótki formularz, a założymy Ci konto. Pierwsze 14 dni za darmo, bez podawania karty."
    },
    {
      "t": "Połącz konto Tesla",
      "d": "Logujesz się na stronie Tesli i dodajesz klucz Milevy w aucie. Nie podajesz nam hasła."
    },
    {
      "t": "Jedź jak zwykle",
      "d": "Jazdy i ładowania trafiają do historii automatycznie."
    }
  ],
  "apiK": "Dla integracji",
  "apiT": "Twoje dane w Twoich narzędziach",
  "apiSub": "REST API v1 tylko do odczytu, z kluczem i zakresami, które wybierasz. Udostępniamy je na życzenie: napisz do nas, a prześlemy dostęp i dokumentację.",
  "apiCta": "Napisz w sprawie API",
  "priceK": "Cennik",
  "priceT": "Płacisz za auto. Kolejne auta taniej.",
  "priceSub": "Pierwsze 14 dni za darmo, bez podawania karty. Płacisz dopiero, gdy zdecydujesz się na abonament.",
  "cars": "Liczba aut",
  "tiers": ["Pierwsze auto", "Auta od 2. do 5., za każde", "Od 6. auta, za każde"],
  "total": "Razem miesięcznie",
  "payNote": "Płacisz za miesiąc z góry. Nic nie odnawia się samo: przed końcem miesiąca wyślemy Ci przypomnienie e-mailem.",
  "incl": [
    "Wszystkie funkcje i aktualizacje",
    "Eksport danych, API na życzenie",
    "Rezygnacja w dowolnej chwili",
    "Wsparcie e-mail"
  ],
  "priceFoot": "Ceny brutto (z VAT) za miesiąc. Płatności przyjmujemy najwcześniej od 29 stycznia 2027 r.",
  "faqK": "FAQ",
  "faqT": "Najczęstsze pytania",
  "faq": FAQ_PL,
  "ctaT": "Zacznij zbierać historię swojej Tesli",
  "ctaSub": "14 dni za darmo, bez podawania karty. Bez instalowania aplikacji.",
  "aboutK": "Mileva w skrócie",
  "aboutT": "Najważniejsze fakty",
  "faqMore": { "compare": "Zobacz porównanie", "api": "Napisz do nas", "price": "Przejdź do cennika" },
  "foot": [
    "Funkcje",
    "Regulamin",
    "Polityka prywatności",
    "Kontakt",
    "Porównanie z innymi aplikacjami",
    "Dla flot",
    "Podwykonawcy"
  ],
  "disc": "Mileva jest niezależną aplikacją i nie jest powiązana z Tesla, Inc. ani przez nią sponsorowana. Tesla jest znakiem towarowym Tesla, Inc.",
  "copy": "© 2026 Mileva",
  "operator": "Milevę prowadzi {name}",
  "taxId": "NIP",
  "companyCountry": "",
  "court": "Sąd Rejonowy w Bielsku-Białej, VIII Wydział Gospodarczy KRS",
  "capital": "Kapitał zakładowy: 5000 zł",
  "companyLink": "Pełne dane spółki",
  "companyT": "Dane spółki",
  "companyDesc": "Dane spółki, która prowadzi Milevę: nazwa, adres, NIP, KRS i kapitał zakładowy.",
  "metaTitle": "Mileva – aplikacja dla właścicieli aut Tesla: jazdy, koszty, bateria",
  "metaDesc": "Aplikacja z całą historią Twojej Tesli: jazdy, ładowania, koszty w złotówkach i kondycja baterii. Po polsku, w przeglądarce, bez instalowania. 14 dni za darmo.",
  "skip": "Przejdź do treści",
  "langLabel": "Język",
  "menu": "Menu",
  "close": "Zamknij",
  "footNav": "Stopka",
  "legalDate": { "terms": "Obowiązuje od 26 grudnia 2026 r.", "privacy": "Obowiązuje od 30 grudnia 2026 r.", "processors": "Stan na 28 grudnia 2026 r." },
  "processorsT": "Podwykonawcy przetwarzania danych",
  "legalDesc": {
    "terms": "Zasady korzystania z Milevy: konto, połączenie z Teslą, opłaty, odstąpienie od umowy i reklamacje.",
    "privacy": "Jakie dane zbiera Mileva, po co, jak długo, gdzie są przechowywane i jakie masz prawa.",
    "processors": "Firmy, które przetwarzają dane w imieniu Milevy: do czego ich używamy, jakie dane otrzymują i gdzie."
  },
  "back": "Wróć na stronę główną",
  "nfT": "Nie ma takiej strony",
  "nfD": "Adres mógł się zmienić. Wróć na stronę główną Milevy.",
  "altPanel": "Panel Milevy w przeglądarce: bateria, zasięg i ładowania",
  "altPhone": "Mileva w przeglądarce telefonu",
  "altPil": [
    "Historia jazd w Milevie",
    "Kilometry i koszt jazdy dzień po dniu w Milevie",
    "Krzywa ładowania DC w Milevie"
  ],
  "minus": "Jedno auto mniej",
  "plus": "Jedno auto więcej",
  "mock": {
    "date": "Sobota, 19 grudnia",
    "title": "Rtęć odpoczywa",
    "online": "Online",
    "parked": "Zaparkowane",
    "locked": "Zamknięte",
    "time": "19 gru, 11:40",
    "details": "Pokaż szczegóły",
    "range": "Zasięg",
    "inside": "Wewnątrz",
    "outside": "Na zewnątrz",
    "odo": "Licznik",
    "odoVal": "28 888",
    "charges": "Ładowania · 7 dni",
    "chargesVal": "60,0",
    "chargesUnit": "kWh · 44 zł",
    "days": ["pt", "sb", "nd", "pn", "wt", "śr", "cz"],
    "lastDrive": "Ostatnia jazda",
    "lastDriveVal": "18 gru, 17:05",
    "eff": "Efektywność · 30 dni",
    "effVal": "152",
    "battery": "Kondycja baterii",
    "batteryVal": "96,8 %",
    "more": "Szczegóły",
    "limit": "limit 80%",
    "odo2": "19 320",
    "chg2": "108,6",
    "tabs": ["Panel", "Jazdy", "Bateria", "Ładowania", "Analiza"]
  }
};

export default pl;

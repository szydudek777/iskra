# Zasady pracy nad aplikacją (Mileva, wcześniej EVoke i Iskra)

## Publiczne API: każda nowa funkcja od razu z dokumentacją

Zasada właściciela projektu: **każda nowa funkcja, która pokazuje lub zbiera dane, trafia w tej samej zmianie (PR) także do publicznego API `/api/v1` razem z dokumentacją.** Nie odkładamy tego na później.

Jak to zrobić:
1. Logikę trzymaj w funkcji w `server/src/lib/` (np. `getVehicleDetails(userId, vin)`), żeby wewnętrzna trasa `/api/...` i trasa `/api/v1/...` korzystały z tego samego kodu.
2. Schemat odpowiedzi dopisz w `server/src/lib/apiSchemas.ts`: pola `snake_case`, jednostka w nazwie (`_km`, `_kwh`, `_kw`, `_pct`, `_c`, `_pln`, `_bar`, `_min`), każde pole z polskim opisem, `null` dla braku danych. Serializer wycina pola spoza schematu.
3. Trasę dopisz w `server/src/routes/publicApi.ts` z `config: { scope }` (`vehicles:read`, `history:read` albo `location:read`) i `schema` z `summary`, `description`, `tags`, parametrami i `response`. Współrzędne tylko przy `hasLoc(req)`.
4. Strona `/api/docs` i `/api/v1/openapi.json` generują się same ze schematów. Ogólne zasady (limity, błędy, przykłady) są w `server/src/lib/apiDocs.ts`.
5. Test `server/test/publicApi.test.ts` („dokumentacja API v1”) nie przepuści trasy v1 bez opisu, zakresu, schematu odpowiedzi i wpisu w OpenAPI.

Stabilność v1: wolno dodawać pola i trasy. Nie wolno usuwać ani zmieniać nazw, typów i jednostek istniejących pól. Zmiana niezgodna wstecz = nowe `/api/v2`.

## Dwa języki: polski i angielski

- Każdy tekst widoczny w interfejsie piszemy po polsku i owijamy w `t('...')` z `web/src/i18n.tsx` (zmienne: `t('Auta: {n}', { n })`, odmiana liczby: `plural()`). Tłumaczenie dopisujemy w `web/src/i18n.en.ts`; kluczem jest polski tekst.
- Komunikaty z serwera (błędy, wskazówki, etykiety) zostają po polsku; frontend tłumaczy je przez `tServer()`. Nowy komunikat serwera = wpis w `SERVER` albo wzorzec w `EN_PATTERNS` w `i18n.en.ts`.
- Daty i liczby formatujemy z `locale()`, nie na sztywno `'pl-PL'`.
- `cd web && npm run i18n:check` pokazuje teksty bez tłumaczenia.

## Wygląd: motyw „Zorza” oraz skille `ui-ux-pro-max`, `apple-design` i `improve-animations`

Przy nowych ekranach, podstronach i przeglądzie interfejsu korzystaj ze skilla `ui-ux-pro-max` (`.claude/skills/ui-ux-pro-max`). Skill doradza, a o wyglądzie decyduje „Zorza”. Gdy się różnią, wygrywa „Zorza”.

- Kolory, kroje pisma, promienie i gradient bierz ze zmiennych CSS: aplikacja `web/src/styles.css`, strona produktu `site/src/styles/global.css`. Nie wprowadzaj palet, krojów pisma ani stylów ze skilla, chyba że właściciel projektu poprosi o nowy wygląd.
- Używaj skilla głównie do dostępności, formularzy, układu na telefonie, nawigacji i doboru wykresów: `--domain ux`, `--domain chart`, `--stack react` (aplikacja), `--stack astro` (strona).
- Nie uruchamiaj `--design-system` dla istniejących ekranów i nie zapisuj wyników w repozytorium (`--persist`), choć `SKILL.md` każe to robić przy nowych stronach.
- Nie dodawaj bibliotek, które skill proponuje (np. GSAP, Tailwind, shadcn, Phosphor), bez zgody właściciela. Ikony aplikacji są w `web/src/components/Icon.tsx`.
- Źródło, wersja i sposób aktualizacji skilla: `.claude/skills/ui-ux-pro-max/ZRODLO.md`.

Skill `apple-design` (`.claude/skills/apple-design`) to drugi doradca: ocena ekranu według wytycznych Apple. Przydaje się do wyglądu na iPhonie i iPadzie, czytelności, nawigacji, okien dialogowych i treści komunikatów. Też wygrywa z nim „Zorza”, a gdy skille się różnią, wybierz rozwiązanie lepsze dla dostępności.

- Mileva jest aplikacją w przeglądarce: stosuj zasady ogólne (dostępność, kolor, typografia, układ, teksty), a nie wymagania dla natywnych aplikacji Apple.
- Nie przenoś kolorów, krojów pisma ani promieni z `references/tokens.md` i `web-build.md`. Szklane karty i ciemny motyw to celowa część „Zorzy”, więc nie zgłaszaj ich jako błędu; czytelność tekstu na nich sprawdzaj normalnie.
- Nie używaj logo Apple, SF Symbols ani plików krojów SF. Wskazówki o portugalskim (`pt-br-copy.md`) nas nie dotyczą.
- Źródło, wersja i sposób aktualizacji: `.claude/skills/apple-design/ZRODLO.md`.

Skill `improve-animations` (`.claude/skills/improve-animations`) doradza w sprawie ruchu. Tryb `find` (dawny skill `find-animation-opportunities`) wskazuje miejsca, w których animacja pomoże, i odrzuca pozostałe. Tu też wygrywa „Zorza”.

- Domyślnie używaj trybów, które tylko oceniają: `find` i `review`. Tryby zmieniające kod (`remove`, `interrupt`, `performance` z poprawkami) tylko wtedy, gdy zadanie obejmuje taką zmianę. Planów z trybu `audit` nie zapisuj w repozytorium.
- Animacje rób w CSS w `web/src/styles.css`. Bez nowych bibliotek (np. Motion, GSAP, Sonner, Vaul) bez zgody właściciela.
- Ograniczony ruch: aplikacja wyłącza wtedy wszystkie animacje (`web/src/motion.ts` i reguła `prefers-reduced-motion`). Zostaje tak, choć skill woli łagodniejszy ruch.
- Tło, poświata i inne stałe animacje „Zorzy” są celowe: nie usuwaj ich na podstawie skilla.
- Źródło, wersja i sposób aktualizacji: `.claude/skills/improve-animations/ZRODLO.md`.

## Wersje i historia zmian

- Każda zmiana to nowa wersja: druga cyfra dla funkcji (0.20.0), trzecia dla poprawek (0.20.1).
- Podbij `version` w `server/package.json` i `web/package.json` (oraz w lockfile'ach) i dopisz wpis po polsku na górze `CHANGELOG.md` (sekcje `### Nowe`, `### Poprawki`, `### Administrator`, `### Uwagi`).
- Są dwie historie zmian. `CHANGELOG.md` jest pełny i widzi go tylko administrator. `CHANGELOG.users.md` widzą użytkownicy w „Co nowego”.
- Jeśli zmiana jest widoczna dla zwykłego użytkownika, dopisz ją też do `CHANGELOG.users.md` (ta sama wersja i data): krótko, prostym językiem, z korzyścią dla użytkownika. Bez serwera, wdrożenia, migracji, zmiennych, kosztów Fleet API i funkcji administratora. Jeśli zmiana nic użytkownikowi nie daje, wersji tam nie dodawaj.
- Zmiana publicznego API: wpis w CHANGELOG wymienia nowe trasy i pola v1.

## Testy

- `cd server && npm test`. Testy z bazą wymagają `TEST_DATABASE_URL` (czyszczą tę bazę) oraz `DATABASE_URL` i `SESSION_SECRET`.
- `cd server && npm run typecheck`, `cd web && npx tsc --noEmit`, `cd web && npm run i18n:check`.

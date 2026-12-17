# Publiczne API (v1)

Pełna, zawsze aktualna dokumentacja jest w aplikacji: **`/api/docs`** (np. https://tesla.ddk-software.com/api/docs), a opis maszynowy OpenAPI 3.1 pod **`/api/v1/openapi.json`**. Obie strony generują się ze schematów tras, więc nie trzeba ich ręcznie uzupełniać.

W skrócie:
- Klucz tworzy każdy użytkownik w **Ustawienia → Klucze API** i wysyła go w nagłówku `Authorization: Bearer evk_…`.
- Zakresy: `vehicles:read` (auta i stan na żywo), `history:read` (jazdy, ładowania, statystyki), `location:read` (współrzędne i miejsca).
- Limit: 60 zapytań na minutę na klucz, 3 równoczesne strumienie na żywo.
- Trasy: `/me`, `/vehicles`, `/vehicles/{vin}`, `/vehicles/{vin}/battery`, `/vehicles/{vin}/details`, `/stream`, `/drives`, `/drives/{id}`, `/charges`, `/charges/{id}`, `/stats/summary`, `/stats/monthly`, `/places`.

Zasady dodawania nowych tras opisuje `CLAUDE.md` w katalogu głównym repozytorium.

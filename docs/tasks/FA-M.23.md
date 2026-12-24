---
id: FA-M.23
title: Zakładka Clients w aplikacji przewodnika — lista i karta klienta z kontaktem i kwotą
stage: M
status: done
difficulty: M
model: sonnet
model_approved:
effort: medium
agent: fa-web
branch: feat/fa-m.23-guide-clients
pr: 333
depends_on: [FA-A.34]
blocked_by_questions: []
touches_db: false
touches_prod: false
estimate_h: 6
owner: tj
---

# FA-M.23 — Zakładka Clients

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md` — konwencje kodu
- `docs/tasks/FA-A.34.md` — reguła widoczności, `clientsForGuide()` i `clientForGuide()`
- `docs/design/fa-m-guide-app/` — makiety aplikacji, baza 390 px
- `apps/web/src/app/dashboard/`, `apps/web/src/components/dashboard/sidenav.tsx` — układ, nawigacja, wzór listy i karty zlecenia
- `apps/web/src/lib/guide-panel/queries.ts` — `sessionGuide()`, jedyne źródło id przewodnika

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Przewodnik otwiera aplikację i widzi swoich opłaconych klientów z datami. Po wejściu w klienta ma kontakt i kwotę, którą dostanie. Widzi tylko swoich klientów i tylko potwierdzone dane.

## Jak to ma wyglądać
Nowa pozycja „Clients” w nawigacji aplikacji.

```
Clients

UPCOMING
John Smith                    6–9 May 2027
4 anglers · Iceland

Anna Berg                     20 Jun 2027
1 angler · Iceland

DATES NOT SET
Tom Hill                      Voucher

PAST (zwinięte)
```

Karta klienta:

```
‹ Clients
John Smith
6–9 May 2027 · 4 anglers

(Call)  (WhatsApp)  (Email)

YOU RECEIVE            EUR 2 000
Guiding, 4 days        EUR 1 600
Boat                   EUR   400
```

- Linie pod kwotą są tylko wtedy, gdy wpisano rozbicie. Bez niego jest sama suma.
- Nadchodzący od najbliższej daty, minieni od najnowszej. Wyjazd jest miniony od dnia po ostatnim dniu.
- Bez telefonu nie ma „Call” i „WhatsApp”, bez maila nie ma „Email”.
- Klient z wyjątkiem: „Dates not set · Voucher”.
- Pusta lista: „No clients yet. Confirmed trips will show up here.”
- Cudzy, odwołany albo nieistniejący klient: zwykła strona „nie znaleziono”, bez informacji, że istnieje.
- Przewodnik niczego tu nie edytuje.

Doprecyzowane w prompcie do zadania, 2026-12-23:
- „Clients” stoi w nawigacji między Assignments a Calendar, na telefonie i na komputerze. Aplikacja dalej otwiera się na Assignments.
- „Dates not set” alfabetycznie po nazwisku. Wyjazd w trakcie zostaje w „Upcoming” do ostatniego dnia włącznie.
- „Past” otwiera się kliknięciem; karta minionego klienta pokazuje ten sam kontakt i kwotę.
- Grupy bez klientów nie widać. Nieznany kraj albo liczba wędkarzy znika razem ze swoim separatorem.
- Telefon zapisany bez kierunkowego i tak daje wszystkie trzy przyciski.
- (i) przy tytule listy, dosłownie: “Your confirmed clients. Open one to see their contact details and what you'll receive. Something looks wrong? Message us on WhatsApp.” Karta klienta nie ma (i).
- Ładowanie i błąd wyglądają jak dziś na innych zakładkach; bez nowego ekranu błędu.

## Zakres
- [x] Odczyt bieżącego stanu: `/dashboard` (układ, nawigacja, lista i karta zlecenia), makiety, funkcje z FA-A.34.
- [x] Lista `/dashboard/clients` z trzema grupami i pustym stanem.
- [x] Karta `/dashboard/clients/[id]` z kontaktem, kwotą i opcjonalnymi liniami.
- [x] Pozycja w nawigacji na telefonie i na komputerze; ładowanie i błąd jak na innych ekranach.
- [x] Testy i zrzuty w 390 px oraz na szerokim ekranie.

## Gotowe, gdy
- [x] Red proof na dwóch kontach: przewodnik B nie ma klienta przewodnika A na liście, a jego adres daje „nie znaleziono”; bez logowania strona kieruje do logowania.
- [x] Red proof: klient z niepotwierdzonymi datami nie pojawia się nigdzie; po potwierdzeniu dat jest na liście, po przepisaniu do innego przewodnika znika.
- [x] Test: strona i dane przesłane do przeglądarki nie zawierają ceny klienta, prowizji ani zaliczki.
- [x] Test: kwota z rozbiciem pokazuje linie, bez rozbicia samą sumę.
- [x] Test: sortowanie i granica „miniony” liczone w `Europe/Warsaw`, jak na „Opiece”.
- [x] Komendy z „Weryfikacji” i CI zielone.

## Poza zakresem
- Sekcja „The offer”, oznaczenie „Offer” na liście i „Notify guide” → FA-M.24.
- Reguła widoczności i uzupełnianie danych → FA-A.34. Tu nie powstaje druga reguła.
- Kwota na zleceniach (Assignments); tam dalej jej nie ma.
- Wersja bez logowania, zaproszenia przewodników, edycja i czat z klientem.

Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- **STOP, podgląd:** przed prośbą o review działający ekran na lokalnym serwerze, tj ogląda go i akceptuje.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
pnpm knip
git diff origin/main | grep -nE '^\+.*(as any|eslint-disable)'   # pusto
```
Do raportu: wyjście każdej komendy, wklejony błąd z każdego red proof i zrzuty ekranu w szerokości 390 px (dane fikcyjne).

## Decyzje techniczne
- 2026-12-23 · Strony czytają wyłącznie `clientsForGuide()` i `clientForGuide()` z id z `sessionGuide()` · jedna reguła widoczności · odrzucone: osobne zapytanie w `apps/web`.
- 2026-12-23 · Przyciski kontaktu to zwykłe linki `tel:`, `wa.me` i `mailto:`, a FA niczego nie wysyła.
- 2026-12-23 · Grupy, kolejność, teksty i linki to czyste funkcje w `lib/guide-panel/clients.ts`, a „dziś” podaje strona z `warsawToday()` · da się je sprawdzić bez bazy · odrzucone: liczenie w komponentach.
- 2026-12-23 · „Past” to zwykłe `<details>` · działa bez JavaScriptu i nie wysyła klientów do komponentu przeglądarkowego · odrzucone: stan w Reakcie.
- 2026-12-23 · Numer dostaje linki, gdy ma 5–15 cyfr; „00” i „(0)” są czytane jak w zapisie międzynarodowym · do linku wchodzą same cyfry · odrzucone: `libphonenumber`, bo odrzuca numery bez kierunkowego.
- 2026-12-23 · Pełną odpowiedź serwera sprawdza test w `apps/admin/e2e`, na produkcyjnym buildzie strony · w trybie deweloperskim React dokleja do danych propsy komponentów serwera · odrzucone: test na `next dev`.
- 2026-12-23 · Limit testów w `guide-clients-pages.test.ts` to 30 s zamiast 5 s · jeden test przygotowuje kilku klientów, każdego kilkoma zapisami, a na zajętej maszynie trwało to ponad 5 s; asercje bez zmian · odrzucone: dłuższy limit dla całego pakietu.
- 2026-12-23 · Tytuł karty to „Client — Guide Dashboard”, bez nazwiska.
- 2026-12-24 · Kryterium „Komendy i CI zielone” spełnia zielone CI na ostatnim commicie razem z osobnymi przebiegami pakietów · pełna komenda lokalnie pada tylko przy wszystkich pakietach naraz, na testach opisanych w deferred · odrzucone: czekanie na jeden zielony przebieg lokalny.

## Notatki z realizacji
- 2026-12-23, tj: przewodnik widzi klienta, kontakt i kwotę, którą dostanie; musi mieć konto.
- 2026-12-23, tj: telefon bez kierunkowego i tak daje wszystkie trzy przyciski; ryzyko jest znane.
- 2026-12-23, tj: zakładka trafia do przewodników od razu po odbiorze, bez czekania na uzupełnienie danych klientów.
- 2026-12-23, tj: tekst (i) przy tytule listy jak w „Jak to ma wyglądać”.
- 2026-12-23, tj: na karcie klienta z voucherem liczba osób stoi na końcu linii: „Dates not set · Voucher · 2 anglers”; gdy jej nie znamy, zostaje „Dates not set · Voucher”.
- 2026-12-23, tj: serwer MCP `github` nie był zalogowany; zgoda na pracę przez `gh`.
- 2026-12-23, tj: ekrany obejrzane na żywym podglądzie (lista, karta Johna Smitha, otwarte „Past”, menu na telefonie) i przyjęte bez zmian.
- 2026-12-23, tj: nagłówek Clients zostaje sam: tytuł i (i), bez „Guide Dashboard” nad nim i bez szarego zdania pod nim.
- 2026-12-23, tj: strona „not found” zostaje jak dziś (biała, bez menu), taka sama jak na Assignments.
- 2026-12-24, odbiór tj: PR #333, 6 z 6 kryteriów udowodnione; CI zielone na cf827f97, ekrany przyjęte na żywym podglądzie 2026-12-23, migracja 20261223180000 na produkcji sprawdzona odczytem. Zadanie wykonał Opus 5.6 zamiast Sonneta.

---
id: FA-M.23
title: Zakładka Clients w aplikacji przewodnika — lista i karta klienta z kontaktem i kwotą
stage: M
status: todo
difficulty: M
model: sonnet
model_approved:
effort: medium
agent: fa-web
branch: feat/fa-m.23-guide-clients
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

## Zakres
- [ ] Odczyt bieżącego stanu: `/dashboard` (układ, nawigacja, lista i karta zlecenia), makiety, funkcje z FA-A.34.
- [ ] Lista `/dashboard/clients` z trzema grupami i pustym stanem.
- [ ] Karta `/dashboard/clients/[id]` z kontaktem, kwotą i opcjonalnymi liniami.
- [ ] Pozycja w nawigacji na telefonie i na komputerze; ładowanie i błąd jak na innych ekranach.
- [ ] Testy i zrzuty w 390 px oraz na szerokim ekranie.

## Gotowe, gdy
- [ ] Red proof na dwóch kontach: przewodnik B nie ma klienta przewodnika A na liście, a jego adres daje „nie znaleziono”; bez logowania strona kieruje do logowania.
- [ ] Red proof: klient z niepotwierdzonymi datami nie pojawia się nigdzie; po potwierdzeniu dat jest na liście, po przepisaniu do innego przewodnika znika.
- [ ] Test: strona i dane przesłane do przeglądarki nie zawierają ceny klienta, prowizji ani zaliczki.
- [ ] Test: kwota z rozbiciem pokazuje linie, bez rozbicia samą sumę.
- [ ] Test: sortowanie i granica „miniony” liczone w `Europe/Warsaw`, jak na „Opiece”.
- [ ] Komendy z „Weryfikacji” i CI zielone.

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

## Notatki z realizacji
- 2026-12-23, tj: przewodnik widzi klienta, kontakt i kwotę, którą dostanie; musi mieć konto.

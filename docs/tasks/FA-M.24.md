---
id: FA-M.24
title: Treść oferty u przewodnika i „Notify guide”
stage: M
status: done
difficulty: M
model: sonnet
model_approved:
effort: medium
agent: fa-web
branch: feat/fa-m.24-guide-offer
pr: 353
depends_on: [FA-A.36, FA-M.23]
blocked_by_questions: []
touches_db: false
touches_prod: false
estimate_h: 6
owner: tj
---

# FA-M.24 — Treść oferty i „Notify guide”

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md` — konwencje kodu
- `docs/tasks/FA-A.36.md` — opublikowana wersja oferty, `publishedOfferForInquiry()`
- `docs/tasks/FA-M.23.md` — lista i karta klienta
- `docs/tasks/FA-A.27.md`, `apps/web/src/app/api/guide-request-push/route.ts`, `apps/web/src/lib/push/` — push z panelu przez stronę, wzór trasy

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Przy wyjeździe z ofertą przewodnik czyta na karcie klienta jej potwierdzoną treść, jako zwykły tekst w aplikacji. Gdy oferta jest gotowa, my jednym kliknięciem wysyłamy mu powiadomienie. Samo nic nie wychodzi.

## Jak to ma wyglądać
**Aplikacja przewodnika, lista klientów.** Klient z opublikowaną ofertą ma „Offer” na końcu szarej linii: „4 anglers · Iceland · Offer”.

**Aplikacja przewodnika, karta klienta.** Pod kwotą:

```
THE OFFER
Plan           Day 1: Hólaá
               Day 2: Brúará
Fishing days   4
House          Farm house, 6 nights, you book it
Included       jedna rzecz w wierszu
Not included   jedna rzecz w wierszu
```

- Tylko opublikowane pola, w kolejności: Plan, Fishing days, Anglers, Guides, Waters, Fish and method, House, Pick-up, Included, Not included. Nazwy jak w panelu (`OFFER_FIELD_LABELS`). Tekst taki, jak potwierdzony, z podziałem na wiersze. Pustego pola nie ma, także jego nazwy.
- Dat z oferty przewodnik nie widzi nigdy. Jedyne daty to te, które potwierdziliśmy (już są na karcie).
- Klasyczny wyjazd, wyłączony znacznik, brak publikacji albo opublikowane same daty: nie ma sekcji ani „Offer” na liście, bez „coming soon”.
- Nie ma linku do pliku ani wzmianki, że plik istnieje.

**Panel, sekcja „Client offer”**, obok „Confirm”:

```
(Confirm)   (Notify guide)  (Copy link)      Last notified 23 Dec, 15:02 by Krzysztof
```

- „Notify guide” wysyła push z tytułem „Trip details are ready”, a pod nim potwierdzone daty wyjazdu, np. „6–9 May 2027”. Voucher bez dat: sam tytuł. Nigdy nazwisko klienta ani kwota. Dotknięcie otwiera kartę tego klienta.
- Wysyła od razu przy każdym kliknięciu, także gdy przewodnik był już powiadomiony o tej samej wersji.
- Działa też, gdy pole zmieniono po „Confirm” albo nowy plik jest dopiero czytany lub niepotwierdzony: przewodnik ma dalej poprzednią wersję i ją czyta.
- Nieaktywny, z pierwszym pasującym powodem obok: „Confirm the offer first”, „The guide can't see this client yet”, „Kari has no account”, „Kari has notifications off” (prawdziwe imię i nazwisko przewodnika). „Confirm the offer first” także wtedy, gdy opublikowane są same daty.
- „Copy link” kopiuje adres karty tego klienta w aplikacji przewodnika. Jest zawsze, gdy oferta jest opublikowana, przewodnik widzi klienta i ma konto, z powiadomieniami lub bez. Kopiowanie to nie powiadomienie: niczego nie zmienia w „Last notified”.
- Nieudana wysyłka: „The notification didn't go out. Try again.”, bez nowego „Last notified”.
- Gdy przewodnik ma kilka urządzeń, wystarczy dotrzeć do jednego.
- „Last notified” dotyczy przewodnika przypisanego teraz. Po zmianie przewodnika znika.

## Zakres
- [x] Odczyt bieżącego stanu: `publishedOfferForInquiry()`, karta z FA-M.23, trasa i nadawca pushy.
- [x] Sekcja „The offer” na karcie i dopisek „Offer” na liście.
- [x] Trasa strony do wysłania pusha: Bearer `PANEL_SITE_SECRET`, w żądaniu tylko id zapytania, adresata i treść ustala serwer.
- [x] Przycisk w panelu ze stanami, akcja z `requireStaff()`; zdarzenie po udanej wysyłce, dopisane do `types.ts` i `REBUILD_PLAN.md` Appendix C.
- [x] Testy i zrzuty obu ekranów.

## Gotowe, gdy
- [x] Red proof: pole niepotwierdzone albo zmienione po publikacji nie trafia na kartę ani do danych przesłanych do przeglądarki.
- [x] Test: klasyczny wyjazd i wyłączony znacznik → brak sekcji i brak dopisku na liście.
- [x] Red proof: trasa odrzuca brak lub zły sekret oraz klienta, którego przewodnik nie widzi; potwierdzenie oferty samo nie wysyła pusha.
- [x] Test: jedno kliknięcie to jeden push i jedno zdarzenie; błąd wysyłki nie zapisuje „Last notified”.
- [x] Test całej drogi na fikcyjnej ofercie z dwoma domami: plik → odczyt → wybór domu → „Confirm” → karta przewodnika → „Notify guide”.
- [x] Komendy z „Weryfikacji” i CI zielone.

## Poza zakresem
- Automatyczne powiadomienia, przypomnienia, mail i WhatsApp do przewodnika.
- Akceptowanie oferty w aplikacji i pytanie przewodnika o wyjazd wielodniowy (O-68).
- Zmiana pól oferty lub ich odczytu → FA-A.36.
- Udostępnienie przewodnikowi pliku (decyzja tj: tylko tekst).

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
- 2026-12-23 · Push bez nazwiska i kwoty · widać go na zablokowanym ekranie.
- 2026-12-23 · „Last notified” liczone ze zdarzenia · nie potrzeba kolumny ani migracji.
- 2026-12-25 · Jedna reguła „czy można powiadomić” (`readOfferNotice()` w `packages/core`) dla przycisku w panelu i dla trasy na stronie · nie rozjadą się · odrzucone: osobne sprawdzanie w panelu i na stronie.
- 2026-12-25 · Zdarzenie niesie numer przypisania przewodnika (`guide_assignment_no`) · dzięki temu powrót do wcześniejszego przewodnika zaczyna „Last notified” od zera · odrzucone: samo id przewodnika.
- 2026-12-25 · Push o ofercie nie ma znacznika `tag` · drugie kliknięcie znów daje znać na telefonie · odrzucone: znacznik jak przy prośbach, bo po cichu podmienia poprzednie powiadomienie.
- 2026-12-25 · Gdy karta klienta jest już otwarta, dotknięcie powiadomienia ładuje ją od nowa · inaczej przewodnik zobaczyłby ją bez oferty · odrzucone: samo pokazanie otwartej karty.
- 2026-12-25 · Atrapa pusha ma własny przełącznik `PUSH_DEV_FAKE`, a produkcja z nim nie wstaje · na podglądzie AI i maile są sztuczne, a push prawdziwy · odrzucone: wspólny przełącznik `PROVIDERS_DEV_FAKE`.
- 2026-12-25 · Gdy push wyszedł, a zapis zdarzenia się nie udał, zapis jest ponawiany raz, a panel mówi, że wysłano · odrzucone: „didn't go out”, bo prowokuje drugi push.
- 2026-12-25 · Lista klientów czyta oferty wszystkich jednym zapytaniem i oddaje tylko tak lub nie · odrzucone: zapytanie na klienta.

## Notatki z realizacji
- 2026-12-23, tj: powiadomienie do przewodnika tylko po kliknięciu.
- 2026-12-23, tj: przewodnik widzi ofertę tekstową, nie plik.
- 2026-12-25, tj (prompt zadania): „Copy link” jest zawsze, gdy przewodnik ma konto, także z wyłączonymi powiadomieniami.
- 2026-12-25, tj (prompt zadania): przewodnik widzi „Fishing days”.
- 2026-12-25, tj (prompt zadania): pod tytułem pusha stoją potwierdzone daty wyjazdu.
- 2026-12-25, tj (prompt zadania): wysyłka działa także wtedy, gdy nowsze zmiany nie są jeszcze potwierdzone.
- 2026-12-25, tj (prompt zadania): ponowne kliknięcie wysyła od razu, bez pytania.
- 2026-12-25, tj: powiadomienie czeka na telefon bez zasięgu 24 godziny, tak jak powiadomienia o prośbach.
- 2026-12-25, tj: każda zmiana przewodnika zaczyna „Last notified” od zera, także powrót do przewodnika, który był już powiadomiony; stare powiadomienie zostaje w History.
- 2026-12-25, tj: prawdziwego pusha pomijamy; nikt go nie dostał i nie był sprawdzony.
- 2026-12-25, tj: wygląd obu ekranów i wpis „Guide notified about the offer” w History zostają bez zmian.
- 2026-12-25, tj: dwa kliknięcia „Notify guide” dają dwa osobne powiadomienia; bez `tag`.
- 2026-12-26, tj: odebrane, PR #353. CI zielone na `f307c409` (typy, lint, build, testy); testy w przeglądarce lokalnie: 109 zielonych, czerwony tylko znany `hub-pages.spec.ts:115`. Lokalny `turbo` nie przeszedł w całości za jednym razem, za dowód uznane CI. Prawdziwy push na telefon niesprawdzony, wiersz w `docs/deferred-tasks.md`.

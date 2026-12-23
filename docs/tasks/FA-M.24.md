---
id: FA-M.24
title: Treść oferty u przewodnika i „Notify guide”
stage: M
status: todo
difficulty: M
model: sonnet
model_approved:
effort: medium
agent: fa-web
branch: feat/fa-m.24-guide-offer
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
Lista klientów: przy kliencie z opublikowaną ofertą dopisek „Offer”. Na karcie pod kwotą:

```
THE OFFER
Day 1   Hólaá
Day 2   Brúará
House   Farm house, 6 nights · you book it
Included / Not included
```

- Widać tylko opublikowane pola, w kolejności: plan na dni, grupa i liczba przewodników, rejon, ryby i metoda, nocleg i kto rezerwuje, dojazd lub odbiór, w cenie, poza ceną. Pustych pól nie ma, także ich nazw.
- Klasyczny wyjazd, wyłączony znacznik albo brak publikacji: sekcji nie ma w ogóle, bez „coming soon”.
- Nie ma linku do pliku ani wzmianki, że plik istnieje.

W panelu, w sekcji „Client offer”:

```
(Confirm)   (Notify guide)        Last notified 23 Dec, 15:02 by Krzysztof
```

- „Notify guide” wysyła push „Trip details are ready” i otwiera kartę klienta. W treści pusha nie ma nazwiska klienta ani kwoty.
- Przycisk jest nieaktywny z powodem obok: „Confirm the offer first”, „The guide can't see this client yet”, „<guide> has no account”, „<guide> has notifications off”.
- Nieudana wysyłka: „The notification didn't go out. Try again.”, bez wpisu „Last notified”.

## Zakres
- [ ] Odczyt bieżącego stanu: `publishedOfferForInquiry()`, karta z FA-M.23, trasa i nadawca pushy.
- [ ] Sekcja „The offer” na karcie i dopisek „Offer” na liście.
- [ ] Trasa strony do wysłania pusha: Bearer `PANEL_SITE_SECRET`, w żądaniu tylko id zapytania, adresata i treść ustala serwer.
- [ ] Przycisk w panelu ze stanami, akcja z `requireStaff()`; zdarzenie po udanej wysyłce, dopisane do `types.ts` i `REBUILD_PLAN.md` Appendix C.
- [ ] Testy i zrzuty obu ekranów.

## Gotowe, gdy
- [ ] Red proof: pole niepotwierdzone albo zmienione po publikacji nie trafia na kartę ani do danych przesłanych do przeglądarki.
- [ ] Test: klasyczny wyjazd i wyłączony znacznik → brak sekcji i brak dopisku na liście.
- [ ] Red proof: trasa odrzuca brak lub zły sekret oraz klienta, którego przewodnik nie widzi; potwierdzenie oferty samo nie wysyła pusha.
- [ ] Test: jedno kliknięcie to jeden push i jedno zdarzenie; błąd wysyłki nie zapisuje „Last notified”.
- [ ] Test całej drogi na fikcyjnej ofercie z dwoma domami: plik → odczyt → wybór domu → „Confirm” → karta przewodnika → „Notify guide”.
- [ ] Komendy z „Weryfikacji” i CI zielone.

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

## Notatki z realizacji
- 2026-12-23, tj: powiadomienie do przewodnika tylko po kliknięciu.
- 2026-12-23, tj: przewodnik widzi ofertę tekstową, nie plik.

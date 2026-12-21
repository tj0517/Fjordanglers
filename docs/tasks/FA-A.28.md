---
id: FA-A.28
title: Numbers — lejek z wyborem okresu
stage: A
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.28-numbers-funnel
pr: 300
depends_on: [FA-A.21, FA-A.26]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 8
owner: tj
---

# FA-A.28 — Numbers

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (strażnik przy każdej mutacji; zdarzenie przy każdej zmianie stanu; pieniądze w centach)
- `docs/01-architecture.md` §4 (maszyna stanów), `docs/03-conventions.md`, `docs/05-agent-operations.md`
- `docs/REBUILD_PLAN.md` §7 (katalog metryk), widoki `web_funnel_daily`, `inquiry_acquisition_channel`; stary `apps/web/src/app/admin/weekly`, `finances`
- zdarzenia z FA-A.21, dane ofert z FA-A.26

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Liczby do oceny kierunku wzrostu: lejek od zapytania do zapłaty, z wyborem okresu jak w Stripe i podziałem na lokalizacje. Tylko dla tj.

## Jak to ma wyglądać
Zatwierdzone przez tj 2026-12-21.

    Numbers                       ( Last 4 weeks ▾ )  1 XII – 28 XII   vs 3 XI – 30 XI
    ────────────────────────────────────────────────────────────────────────────
    Funnel                        count    vs prev.    conversion from previous stage
    New                              52      +8%           —
    Collecting info                  41      +5%          79%
    Waiting guide                    22      −4%          54%
    Offer presented                  18     +12%          82%
    Awaiting payment                 12      +9%          67%
    Paid                              7     +40%          58%
    ────────────────────────────────────────────────────────────────────────────
    Value (EUR, rate frozen at the event)   Offers: 18 400 €   Deposits: 4 100 €
    ────────────────────────────────────────────────────────────────────────────
    Per location       New  Coll. Wait. Offer Await. Paid  Offers €  Deposits €
    Iceland             20   16    9     8     5     3    8 200     1 900
    New Zealand         14   11    6     5     4     2    5 600     1 200
    Norway …
    Unknown              2    …
    ────────────────────────────────────────────────────────────────────────────
    Per trip length    Day trip · Multi-day · Unknown   (same columns)

- Who: owner only. Staff sees "No access" (the existing `SectionNoAccess`).
- Flow: pick a period → everything recomputes, with the comparison to the period of the same length right before it.
- Period presets, as in Stripe: Today, Last 7 days, Last 4 weeks, Last 3 months, Last 12 months, Month to date, Quarter to date, Year to date, All time, plus a custom date range.
- Location = the trip's country. Trip length: 1 day = Day trip, 2+ days = Multi-day; no data → Unknown.
- Amounts in EUR, converted with the rate frozen at the event; never today's rate.
- Offer value counts the inquiries that reached Offer presented; deposits count what was paid.
- Empty state: zeros, no charts. Locations with no inquiries in the period are not listed.
- Not on the screen: Lost / Cancelled / Postponed columns, lost reasons, ads budget, response-in-an-hour, guide counts, cash on account, bookings in the system, pre-trip contact, reviews, charts over time.

**Reguła kohorty (tj, 2026-12-21):** okres wybiera zapytania po dacie wpłynięcia. Każdy etap liczy, ile z tych zapytań do niego doszło, kiedykolwiek to się stało. Przykład: zapytanie z 25 XI zapłacone 3 XII liczy się jako Paid w listopadzie, nie w grudniu.

## Zakres
- [ ] Lejek: New → Zbieranie → Waiting guide → Offer presented → Awaiting payment → Paid, liczony ze zdarzeń; konwersja między etapami.
- [ ] Wybór okresu (presety + zakres), porównanie z poprzednim okresem.
- [ ] Podział per lokalizacja i per długość wyjazdu (day trip / wielodniowy).
- [ ] Wartość ofert i zaliczek w centach z walutą, przeliczona po zamrożonym kursie.
- [ ] Dostęp `requireOwner()`.

## Gotowe, gdy
- [ ] Test metryk na zasianych zdarzeniach: znane wejście → znane liczby lejka.
- [ ] Red proof: `staff` → „No access”, 0 zapytań do danych.
- [ ] Porównanie liczby Paid w okresie z Stripe (SELECT + eksport Stripe, wkleja tj).
- [ ] Typecheck/lint/test/build zielone.

## Poza zakresem
- Reklamy i finanse ze starego panelu.

## Bramki STOP
- Brak zatwierdzonego przez tj obrazu ekranu → nie startuj.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
supabase db reset && supabase db diff --local
```

## Decyzje techniczne
- 2026-12-21 · gdy zdarzenie nie ma `payload.facts` (wszystko przed FA-A.21, ~99% historii na prod), lokalizacja i długość wyjazdu pochodzą z kolumn zapytania (`trip_country`, `trip_length`) · inaczej historia byłaby cała „Unknown” · odrzucone: tylko fakty ze zdarzeń. (tj)
- 2026-12-21 · lejek jest monotoniczny: zapytanie liczy się do etapu, jeśli doszło do niego lub do dowolnego dalszego; Lost / Cancelled / Postponed liczą się do najdalszego etapu osiągniętego wcześniej · tak czyta się lejek · odrzucone: liczenie tylko etapów wprost odwiedzonych. (tj)
- 2026-12-21 · stare statusy mapują się na nowe fazy jak w migracji FA-A.20 (`handed_over` → Paid, przestarzałe sprzed FA-1.03 wg znaczenia) · jedna reguła dla całej historii · odrzucone: pomijanie starych zdarzeń. (tj)
- 2026-12-21 · bez migracji: wiersze (zapytania, ich `status.changed`, oferty) czytane przez `@fa/core/numbers/read` za `requireOwner()`, lejek liczony czystą funkcją `computeNumbers` (`packages/core/src/numbers/funnel.ts`) · ~220 zapytań na prod, reguły testowalne na dokładnym wejściu, brak zmiany schematu na prod · odrzucone: widok / funkcja SQL (osobny PR z migracją), widoki zmaterializowane z `01-architecture.md` §6 (jeszcze nie istnieją).
- 2026-12-21 · Paid = zapłacona zaliczka (`deposit_paid_at`, CLAUDE.md reguła 7); zmiana fazy na Paid / `handed_over` bez zaliczki liczy się do Awaiting payment (na prod 2 takie zapytania) · reguła 7 jest nienegocjowalna · odrzucone: zdarzenie jako dowód zapłaty.
- 2026-12-21 · obecna faza zapytania też jest „osiągniętym etapem”, obok `from_status` / `to_status` zmian fazy · 67 zapytań na prod nie ma żadnego `status.changed` · odrzucone: same zdarzenia (np. 1 zapytanie w Waiting guide liczyłoby się jako New).
- 2026-12-21 · fakty z najnowszego `status.changed`, który ma dany klucz, osobno dla lokalizacji, długości i wartości; brak klucza → kolumna zapytania · zgodne z decyzją tj o kolumnach · odrzucone: jeden „najnowszy” zestaw faktów dla wszystkich kluczy.
- 2026-12-21 · wartość oferty: fakty → tabela ofert (`valueFromOffers`, jak FA-A.21) → `offer_total_eur` (EUR); bez kursu własnego → kurs zaliczki w tej samej walucie (tj); `internal_deal_total_eur` nieużywane · to wewnętrzna kwota, a stary ekran czyta jej walutę z `deal_currency` · odrzucone: `internal_deal_total_eur`.
- 2026-12-21 · przeliczenie: każda kwota osobno `round(cents / kurs)` do centów EUR, potem suma liczb całkowitych; ekran zaokrągla do pełnych euro dopiero przy wyświetleniu · bez sum zmiennoprzecinkowych pieniędzy · odrzucone: suma w walucie i jedno przeliczenie.
- 2026-12-21 · poprzedni okres to tyle samo dni tuż przed, także dla Month / Quarter / Year to date; zakres niestandardowy wygrywa nad presetem; zły adres → Last 4 weeks · zgodnie z „okres tej samej długości tuż przed” · odrzucone: poprzedni miesiąc kalendarzowy.
- 2026-12-21 · baza pytana z marginesem ±1 dzień, dokładny dzień warszawski liczony w `funnel.ts` · bez arytmetyki stref w SQL · odrzucone: granice UTC (zapytanie z 23:30 czasu PL wpadłoby w zły dzień).
- 2026-12-21 · wybór okresu to zwykłe formularze GET · działa bez routera klienta, adres trzyma wybór · odrzucone: `router.push`.
- 2026-12-21 · per długość wyjazdu zawsze trzy wiersze (także zera); per lokalizacja tylko te z zapytaniami (obraz ekranu); rok przy dacie tylko, gdy to nie bieżący rok · obraz ekranu wymienia trzy kategorie · odrzucone: chowanie pustych kategorii długości.
- 2026-12-21 · `EmptySection` usunięte — Numbers było jego ostatnim użyciem (CLAUDE.md reguła 9).

## Notatki z realizacji
- 2026-12-16, tj: liczby mają oceniać kierunek wzrostu; lejek od etapu zapytania; AI zapisuje dane do lejka.
- 2026-12-21, tj (AskUserQuestion): historia etapów — liczą się tylko zmiany fazy w dzienniku (`status.changed`), nie wiadomości klienta, oferty czy linki płatności. Kurs ofert bez własnego kursu — kurs zamrożony przy ustawieniu zaliczki tego zapytania, gdy waluta ta sama. Zapytania w Offer presented bez żadnej ceny — po prostu poza sumą, bez dodatkowej notki.
- 2026-12-21, tj: odebrane (PR #300) — test metryk, red proof dostępu, CI zielone, Paid listopad 11/11 zgodne z eksportem Stripe, podgląd obejrzany; przyjęte jako MVP — wykresy w Numbers i nowy styl całego panelu później.

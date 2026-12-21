---
id: FA-A.28
title: Numbers — lejek z wyborem okresu
stage: A
status: in_progress
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.28-numbers-funnel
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

## Notatki z realizacji
- 2026-12-16, tj: liczby mają oceniać kierunek wzrostu; lejek od etapu zapytania; AI zapisuje dane do lejka.
- 2026-12-21, tj (AskUserQuestion): historia etapów — liczą się tylko zmiany fazy w dzienniku (`status.changed`), nie wiadomości klienta, oferty czy linki płatności. Kurs ofert bez własnego kursu — kurs zamrożony przy ustawieniu zaliczki tego zapytania, gdy waluta ta sama. Zapytania w Offer presented bez żadnej ceny — po prostu poza sumą, bez dodatkowej notki.

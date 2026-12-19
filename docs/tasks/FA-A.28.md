---
id: FA-A.28
title: Numbers — lejek z wyborem okresu
stage: A
status: todo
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
**Obraz ekranu do zatwierdzenia przez tj przed startem.** Ustalone 16.12: wszystko z wyborem okresu; rdzeń to lejek od etapu zapytania z podziałami; dane ofert ogółem i per lokalizacja. Wycięte: budżet reklam jako osobna liczba, odpowiedź w godzinę, powody utraty, liczby przewodników, gotówka na koncie, rezerwacje w systemie, kontakt przed wyjazdem i opinie.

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

## Notatki z realizacji
- 2026-12-16, tj: liczby mają oceniać kierunek wzrostu; lejek od etapu zapytania; AI zapisuje dane do lejka.

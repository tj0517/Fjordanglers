---
id: FA-A.23
title: Karta zapytania — wątek ze wszystkich kanałów, podsumowanie, ręczna poprawka fazy
stage: A
status: todo
difficulty: M
model: sonnet
model_approved:
effort: medium
agent: fa-core
branch: feat/fa-a.23-inquiry-card
depends_on: [FA-A.22]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 5
owner: tj
---

# FA-A.23 — Karta zapytania

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (strażnik przy każdej mutacji; zdarzenie przy każdej zmianie stanu; pieniądze w centach)
- `docs/01-architecture.md` §4 (maszyna stanów), `docs/03-conventions.md`, `docs/05-agent-operations.md`
- `@fa/core`: `messages/*`, `inquiries/history.ts`; `unmatched_messages`; FA-A.20, FA-A.21

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Cała rozmowa z klientem i z przewodnikiem o tym zapytaniu w jednym miejscu, z podsumowaniem AI i możliwością ręcznej poprawki fazy.

## Jak to ma wyglądać
**Propozycja do zatwierdzenia przez tj przed startem.**
```
John P. · NZ · 2 os. · 10–12.02     Faza: [Zbieranie informacji ▾]
Podsumowanie: …                      ☐ Przekazane
---------------------------------------------------------------
Wątek (mail, SMS, WhatsApp, Instagram — z ikoną kanału)
Historia zdarzeń ▸
[ Wiadomość — FA-A.24 ]
```

## Zakres
- [ ] Wątek ze wszystkich kanałów z `messages`, posortowany w czasie, z ikoną kanału; wiadomości z przewodnikiem o tym zapytaniu oznaczone.
- [ ] Podsumowanie z FA-A.21; historia zdarzeń.
- [ ] Ręczna zmiana fazy przez `transition()` (dozwolone tylko przejścia z tabeli); ptaszek „Przekazane”.
- [ ] Otwieranie karty z wiersza listy Inquiries (w FA-A.22 wiersze nie są klikalne).
- [ ] Kropka „nieprzeczytane” na liście: zapala ją nowe zapytanie albo wiadomość od klienta lub przewodnika, nasza nie; gaśnie po otwarciu zapytania, osobno dla każdej osoby; w dniu uruchomienia nic się nie świeci (tj, 2026-12-20). Tego, co kto widział, baza dziś nie zapisuje, stąd `touches_db: true`.
- [ ] Filtr Unread na liście, obok filtrów z FA-A.22.

## Gotowe, gdy
- [ ] Test e2e: ręczna zmiana fazy → zdarzenie z osobą; niedozwolone przejście niedostępne w wyborze.
- [ ] Zrzut w `docs/proofs/FA-A.23/`; typecheck/lint/test/build zielone.

## Poza zakresem
- Pisanie wiadomości → FA-A.24. Oferta → FA-A.26.

## Bramki STOP
- Brak zatwierdzonego przez tj obrazu ekranu → nie startuj.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
```

## Decyzje techniczne

## Notatki z realizacji

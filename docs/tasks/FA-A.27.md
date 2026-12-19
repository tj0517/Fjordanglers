---
id: FA-A.27
title: Prośba do przewodnika o day trip z karty zapytania
stage: A
status: todo
difficulty: M
model: sonnet
model_approved:
effort: medium
agent: fa-core
branch: feat/fa-a.27-guide-request-from-card
depends_on: [FA-A.23]
blocked_by_questions: []
touches_db: false
touches_prod: true
estimate_h: 4
owner: tj
---

# FA-A.27 — Prośba do przewodnika z karty

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (strażnik przy każdej mutacji; zdarzenie przy każdej zmianie stanu; pieniądze w centach)
- `docs/01-architecture.md` §4 (maszyna stanów), `docs/03-conventions.md`, `docs/05-agent-operations.md`
- `guide_requests`, `apps/web/src/lib/guide-requests/*` — dzisiejsze prośby przez aplikację przewodników (push, WhatsApp link)

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Z karty zapytania tj pyta przewodnika o wolny termin na day trip przez aplikację przewodników, bez wychodzenia z panelu. Odpowiedź przewodnika wraca do karty.

## Jak to ma wyglądać
Na karcie przycisk „Zapytaj przewodnika” → wybór przewodnika (pierwszy wybór na górze, z FA-A.10), daty z zapytania, notatka → wyślij. W wątku: „Prośba wysłana do Josha · czeka” → „Josh: wolny 10.02”. Domyślnie przez aplikację, obok ręczna opcja (link WhatsApp).

## Zakres
- [ ] Wysłanie prośby przez istniejącą logikę `guide_requests` (przez `@fa/core`).
- [ ] Faza → Waiting guide przez `transition()`; odpowiedź przewodnika jako zdarzenie w karcie.

## Gotowe, gdy
- [ ] Test e2e: wysłanie prośby z karty → wiersz `guide_requests`, faza Waiting guide, zdarzenie z osobą.
- [ ] Typecheck/lint/test/build zielone.

## Poza zakresem
- Wyjazdy wielodniowe z ofertą przewodnika → O-68, poza planem. Zmiany w aplikacji przewodników.

## Bramki STOP
- Brak.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
```

## Decyzje techniczne

## Notatki z realizacji
- 2026-12-16, tj: pytania do przewodników domyślnie przez aplikację, z ręczną opcją obok.

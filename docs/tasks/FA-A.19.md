---
id: FA-A.19
title: Bot i agent biorą fakty z potwierdzonych danych
stage: A
status: todo
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.19-agent-confirmed-facts
depends_on: [FA-A.15, FA-A.06]
blocked_by_questions: [O-67]
touches_db: false
touches_prod: true
estimate_h: 6
owner: tj
---

# FA-A.19 — Bot na potwierdzonych danych

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (każda mutacja ma strażnika; każda zmiana stanu emituje zdarzenie)
- `docs/03-conventions.md`, `docs/02-data-model.md` — konwencje kodu, migracji i model danych
- `docs/05-agent-operations.md` §3 — bramki STOP przy migracjach
- `@fa/core` po FA-A.06 — budowa kontekstu agenta (dziś `knowledge.ts`: `agent_knowledge` kind `guide` i `destination`)
- FA-A.10 (potwierdzone wartości, cennik, funkcja ceny), FA-A.14 (wyszukiwanie fragmentów), FA-A.17 (lokalizacje, jeśli gotowe)

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Agent mailowy i przyszły bot podają fakty (ceny, sezon, odbiór, co w cenie) wyłącznie z potwierdzonych danych. Archiwum rozmów daje szerszy kontekst, ale nigdy nie jest źródłem faktu. Koniec ręcznych wpisów wiedzy o przewodnikach.

## Jak to ma wyglądać
Bez nowego ekranu. W szkicu odpowiedzi cena klienta liczy się funkcją ceny z FA-A.10.

## Zakres
- [ ] Kontekst agenta: blok „Fakty potwierdzone” (pola i cennik przewodnika/lokalizacji ze stanem `confirmed`, z ceną klienta liczoną funkcją) i osobny blok „Kontekst z rozmów (niepotwierdzony)” z FA-A.14.
- [ ] Instrukcja w prompcie: fakt tylko z bloku potwierdzonego.
- [ ] Zachowanie, gdy faktu brak — **według odpowiedzi na O-67**.
- [ ] Wpisy `agent_knowledge` kind `guide` przestają być czytane dla przewodnika, który ma potwierdzone dane (przejście bez dziury w wiedzy).

## Gotowe, gdy
- [ ] Test: przewodnik z potwierdzoną ceną → w kontekście jest cena klienta równa wynikowi funkcji ceny.
- [ ] Red proof: propozycja (niepotwierdzona) nie pojawia się w bloku faktów.
- [ ] Test zachowania przy braku faktu zgodny z O-67.
- [ ] `pnpm turbo run typecheck lint test build` zielone.

## Poza zakresem
- Sprawdzanie obszaru na mapie przez bota → poza planem. Zmiana zasad wysyłki.

## Bramki STOP
- Bez odpowiedzi tj na O-67 → nie startuj.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
```

## Decyzje techniczne

## Notatki z realizacji
- 2026-12-16, tj: AI zawsze bierze fakty z potwierdzonych danych, baza wektorowa daje szerszy kontekst; agent nigdy nie zgaduje.

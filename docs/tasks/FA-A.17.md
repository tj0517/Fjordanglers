---
id: FA-A.17
title: Lokalizacje tym samym torem — pola, propozycje AI, potwierdzanie
stage: A
status: todo
difficulty: M
model: sonnet
model_approved:
effort: medium
agent: fa-core
branch: feat/fa-a.17-locations
depends_on: [FA-A.15]
blocked_by_questions: [O-63]
touches_db: true
touches_prod: true
estimate_h: 6
owner: tj
---

# FA-A.17 — Lokalizacje

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (każda mutacja ma strażnika; każda zmiana stanu emituje zdarzenie)
- `docs/03-conventions.md`, `docs/02-data-model.md` — konwencje kodu, migracji i model danych
- `docs/05-agent-operations.md` §3 — bramki STOP przy migracjach
- tabele `countries`, `regions`, `waters`, `map_waters`, `agent_knowledge` (kind `destination`)
- FA-A.10, FA-A.11, FA-A.15 — ten sam mechanizm dla przewodników

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Dane o lokalizacjach (gdzie łowimy, kiedy, co, za ile) tym samym torem co przewodnicy: AI proponuje z rozmów, Krzychu potwierdza. Lokalizacje to druga zakładka w Guides.

## Jak to ma wyglądać
**Zablokowane przez O-63 (lista pól lokalizacji).** Do rozmowy z tj proponuję start z tej listy:
| Grupa | Pola |
|---|---|
| Kto obsługuje | przewodnicy (pierwszy wybór, zapasowi) |
| Gdzie | kraj, region, wody, obszar na mapie, skąd dojazd |
| Kiedy | sezon, najlepsze miesiące, okresy zamknięte |
| Co | gatunki wg sezonu, techniki, brodzenie czy łódź, trudność |
| Ile | typowa cena day tripu i wyjazdu wielodniowego (z cennika przewodników) |
| Formalności | licencja: kto i gdzie kupuje, orientacyjna cena |
| Opis | dla kogo, plan B na pogodę, pułapki |

## Zakres
Do uzupełnienia po odpowiedzi na O-63. Szkielet: katalog pól lokalizacji w `@fa/core`, te same tabele wartości co FA-A.10 (uogólnione na „podmiot”: przewodnik albo lokalizacja) albo osobne — decyzja w raporcie FA-A.10; zakładka Lokalizacje; przebieg AI z FA-A.15 dla lokalizacji.

## Gotowe, gdy
Jak FA-A.11 i FA-A.15, dla lokalizacji.

## Poza zakresem
- Strony lokalizacji na stronie www (CMS) — bez zmian.

## Bramki STOP
- Bez odpowiedzi tj na O-63 → nie startuj.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
```

## Decyzje techniczne

## Notatki z realizacji
- 2026-12-16, tj: lokalizacje idą tym samym torem, jako druga zakładka w Guides.

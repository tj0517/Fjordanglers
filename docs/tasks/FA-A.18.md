---
id: FA-A.18
title: Strona instrukcji bota
stage: A
status: todo
difficulty: S
model: sonnet
model_approved:
effort: medium
agent: fa-core
branch: feat/fa-a.18-bot-instructions
depends_on: [FA-A.04]
blocked_by_questions: [O-64]
touches_db: true
touches_prod: true
estimate_h: 3
owner: tj
---

# FA-A.18 — Strona instrukcji bota

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (każda mutacja ma strażnika; każda zmiana stanu emituje zdarzenie)
- `docs/03-conventions.md`, `docs/02-data-model.md` — konwencje kodu, migracji i model danych
- `docs/05-agent-operations.md` §3 — bramki STOP przy migracjach
- `apps/web/src/lib/ai/knowledge.ts`, `draft-reply-prompt.ts` — skąd agent dziś bierze instrukcje (`agent_knowledge`, kind `instructions` i `tone`) i co jest zaszyte w kodzie
- `apps/web/src/actions/knowledge.ts` — dzisiejsza edycja wiedzy w starym panelu

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Jedna strona w nowym panelu z instrukcjami bota, edytowalna przez tj i Krzycha. Bez osobnego panelu do strojenia (tj 16.12).

## Jak to ma wyglądać
**Zablokowane przez O-64 (na czym polega praca Krzycha przy bocie).** Wersja minimalna, jeśli odpowiedź to „edycja tekstu”:
```
Bot · instrukcje                          ostatnia zmiana: Krzychu, 18.12
[ Instrukcje ]  [ Ton ]
┌──────────────────────────────────────────┐
│ (tekst instrukcji)                       │
└──────────────────────────────────────────┘
[Zapisz]       Historia zmian ▾
```

## Zakres
- [ ] Odczyt i edycja wpisów `instructions` i `tone` (te same dane, z których dziś czyta agent — bot zmienia się od razu).
- [ ] Historia zmian z osobą i możliwością przywrócenia wersji.
- [ ] Dostęp: `requireStaff()`.

## Gotowe, gdy
- [ ] Test: zapis przez `staff` zmienia tekst, który trafia do promptu agenta (test na funkcji budującej kontekst).
- [ ] Test: przywrócenie poprzedniej wersji.
- [ ] `pnpm turbo run typecheck lint test build` zielone.

## Poza zakresem
- Wiedza o przewodnikach i lokalizacjach → z potwierdzonych danych (FA-A.19), nie z tej strony.

## Bramki STOP
- Bez odpowiedzi tj na O-64 → nie startuj.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
```

## Decyzje techniczne

## Notatki z realizacji
- 2026-12-16, tj: jedna strona z instrukcjami bota, Krzychu ma do niej dostęp.

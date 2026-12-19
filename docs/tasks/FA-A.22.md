---
id: FA-A.22
title: Lista Inquiries — nowe na górze, faza, ostatnia wiadomość, podsumowanie, Odłożone schowane
stage: A
status: todo
difficulty: M
model: sonnet
model_approved:
effort: medium
agent: fa-core
branch: feat/fa-a.22-inquiries-list
depends_on: [FA-A.21, FA-A.03]
blocked_by_questions: [O-65]
touches_db: false
touches_prod: true
estimate_h: 5
owner: tj
---

# FA-A.22 — Lista Inquiries

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (strażnik przy każdej mutacji; zdarzenie przy każdej zmianie stanu; pieniądze w centach)
- `docs/01-architecture.md` §4 (maszyna stanów), `docs/03-conventions.md`, `docs/05-agent-operations.md`
- `apps/admin` po FA-A.03/A.04; stary `apps/web/src/app/admin/inquiries` jako punkt odniesienia (nie kopiować)

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Pierwsza rzecz po otwarciu panelu: nowe zapytania, każde z ostatnią wiadomością, fazą i jednym podsumowaniem.

## Jak to ma wyglądać
Zatwierdzone przez tj 16.12 (co widać); filtry → O-65.
```
Inquiries                                   [Szukaj]  (filtry: O-65)
-------------------------------------------------------------------
● John P.   NZ · 2 os. · 3 dni    New              2 h temu
  „Is February ok for Taupō?”     Podsumowanie: chce 2 dni z łodzi…
  Maria K.  IS · 4 os.            Waiting guide    wczoraj
-------------------------------------------------------------------
Odłożone (6) ▸
```
Nowe na górze, kropka = nieprzeczytane od ostatniej wizyty. Odłożone zwinięte na dole.

## Zakres
- [ ] Lista z fazą, ostatnią wiadomością (kanał, czas), podsumowaniem; sortowanie: New na górze, potem ostatnia aktywność.
- [ ] Sekcja Odłożone zwinięta, z datą powrotu.
- [ ] Filtry według odpowiedzi na O-65.
- [ ] Dostęp `requireStaff()`.

## Gotowe, gdy
- [ ] Test e2e: nowe zapytanie pojawia się na górze; Odłożone nie widać na liście głównej.
- [ ] Zrzuty (komputer + telefon) w `docs/proofs/FA-A.22/`.
- [ ] Typecheck/lint/test/build zielone.

## Poza zakresem
- Karta → FA-A.23.

## Bramki STOP
- Bez odpowiedzi tj na O-65 → filtry zostają puste; reszta może iść.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
```

## Decyzje techniczne

## Notatki z realizacji
- 2026-12-16, tj: po otwarciu panelu nowe zapytania, ostatnia wiadomość, faza, jedno podsumowanie.

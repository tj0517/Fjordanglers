---
id: FA-A.30
title: Przeniesienie Pages do nowego panelu
stage: A
status: todo
difficulty: M
model: sonnet
model_approved:
effort: medium
agent: fa-core
branch: feat/fa-a.30-pages-to-admin
depends_on: [FA-A.04]
blocked_by_questions: []
touches_db: false
touches_prod: true
estimate_h: 5
owner: tj
---

# FA-A.30 — Pages w nowym panelu

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (strażnik przy każdej mutacji; zdarzenie przy każdej zmianie stanu; pieniądze w centach)
- `docs/01-architecture.md` §4 (maszyna stanów), `docs/03-conventions.md`, `docs/05-agent-operations.md`
- `apps/web/src/app/admin/pages`, `hubs`, `experiences`, `blog`, `testimonials` i ich akcje; tabele `landing_*`, `destination_hubs`, `blog_posts`, `testimonials`

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
CMS (strony z sekcji, huby, doświadczenia, blog, opinie) działa w nowym panelu tak jak dziś w starym, dla tj i Krzycha.

## Jak to ma wyglądać
Jak dziś w starym panelu (tj 16.12: „Pages przenosimy tak, jak są”).

## Zakres
- [ ] Ekrany i akcje CMS przeniesione do `apps/admin` (logika przez `@fa/core`/`@fa/db`, bez kopiowania zapytań).
- [ ] Dostęp `requireStaff()`.
- [ ] Stare ekrany CMS w `apps/web` usunięte w tym samym PR (reguła 9), gdy tj potwierdzi pracę w nowym panelu.

## Gotowe, gdy
- [ ] Test e2e: edycja sekcji strony w nowym panelu → zmiana widoczna na stronie lokalnie.
- [ ] Lista tras `apps/web` po zadaniu bez ekranów CMS (diff wklejony).
- [ ] Typecheck/lint/test/build zielone.

## Poza zakresem
- Import opinii z Trustpilota (tj 16.12: nie teraz). Zmiany w CMS.

## Bramki STOP
- Usunięcie starych ekranów dopiero po potwierdzeniu tj.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
```

## Decyzje techniczne

## Notatki z realizacji
- 2026-12-16, tj: Pages CMS przenosimy do nowego panelu tak, jak jest; opinie dodawane ręcznie ze zdjęciem.

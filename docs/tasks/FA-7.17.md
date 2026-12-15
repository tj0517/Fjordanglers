---
id: FA-7.17
title: Koniec szablonów v1 i v2 — usunięcie starych stron experience'ów i starego edytora treści
stage: 7
status: todo
difficulty: M
model: sonnet
model_approved:
effort: high
agent: fa-web
branch: chore/fa-7.17-drop-v1-v2
depends_on: [FA-7.16]
blocked_by_questions: []
touches_db: false
touches_prod: true
estimate_h:
owner: tj
---

# FA-7.17 — Koniec szablonów v1 i v2

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (reguła 9: martwy kod znika)
- `docs/03-conventions.md` — konwencje kodu
- `docs/tasks/FA-7.13.md` — router i przełącznik
- `src/app/experiences/[slug]/**`, `src/components/experience-v2/*` — usuwane szablony; 4 pliki z `experience-v2` są używane przez strony CMS (`day-timeline`, `offer-box`, `offer-mobile-bar`, `whatsapp-line`)
- `src/components/admin/ExperiencePageForm.tsx`, `src/components/admin/experience-v2-editor/*` — edytor, w którym treść miesza się z danymi oferty
- `rendersAsV2` w `src/lib/supabase/queries.ts` — od niego zależy też liczenie ceny na hubach, nie tylko wygląd
- `src/proxy.ts` (krok 5, `?preview=v2`), `EXPERIENCE_V2_ENABLED` w `src/lib/env.ts`

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Strona experience'u ma jeden wygląd i jedno miejsce edycji treści — CMS. Edytor oferty zostaje tylko
z tym, co jest ofertą: cena, cennik, przewodnicy, kraj, adres, status. Znika ryzyko, że ktoś poprawi
tekst w miejscu, którego nikt już nie widzi.

## Zakres
- [ ] Odczyt bieżącego stanu z prod (do raportu): każda oferta `active` ma stronę CMS na żywo. Jeśli choć jedna nie ma — STOP, zadanie nie startuje.
- [ ] Usunąć szablony v1 i v2, podgląd `?preview=v2`, przełącznik „Page version” i przełącznik stara/nowa oraz ich testy. Komponenty używane przez CMS zostają.
- [ ] `/experiences/<slug>` bez strony CMS na żywo = 404. Panel nie pozwala aktywować oferty bez niej, więc szkic nie da pustej strony.
- [ ] Cena na hubach, `/trips`, stronie głównej i w profilach liczona z typu oferty (`offer_mode`), nie z wersji szablonu.
- [ ] Edytor oferty bez pól treści; przy każdym usuniętym bloku lista w raporcie „pole → gdzie się teraz edytuje”. Pola używane poza stroną (karta, zdjęcie główne, gatunki, lokalizacja na mapie) zostają.
- [ ] `docs/deferred-tasks.md`: lista kolumn `experience_pages`, których nikt już nie czyta — do usunięcia w etapie 4.

## Gotowe, gdy
- [ ] SQL z prod wklejony: liczba ofert `active` bez strony CMS na żywo = 0.
- [ ] `grep` po `_v1`, `_v2`, `rendersAsV2`, `EXPERIENCE_V2_ENABLED`, `preview=v2` w `src/` = 0; `pnpm knip` czysty.
- [ ] Red proof: aktywacja oferty bez strony CMS odrzucona z powodem.
- [ ] Ceny na hubach, `/trips` i stronie głównej przed i po zmianie identyczne (tabela dla wszystkich aktywnych ofert).
- [ ] `curl` wszystkich aktywnych ofert = 200, stare aliasy = 308, `/experiences/nie-ma` = 404. Stare zapytania otwierają się w panelu.
- [ ] CI na head PR zielone — lista wklejona.

## Poza zakresem
- Usuwanie wierszy `experience_pages` — wskazują na nie zapytania, opinie i ceny (`ON DELETE RESTRICT`).
- Usuwanie kolumn i tabel → etap 4 (CONTRACT).
- Usuwanie starych zdjęć z `guide-photos`.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Start dopiero, gdy tj potwierdzi, że wszystkie strony są przepięte i cofnięcie nie będzie już potrzebne. Po merge nie ma przełącznika, jest tylko revert.
- Usunięcie `EXPERIENCE_V2_ENABLED` w Vercelu robi tj, po wdrożeniu.

## Weryfikacja
```
pnpm typecheck && pnpm lint && pnpm knip && pnpm test && pnpm build
```

## Notatki z realizacji
- 2026-12-15, tj: stare strony usuwamy dopiero, gdy wszystkie nowe są gotowe; przepinamy jedną po drugiej.

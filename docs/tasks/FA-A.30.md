---
id: FA-A.30
title: Oferty w nowym panelu — drzewo hub → lokalizacja → strony, edytor sekcji bez zmian
stage: A
status: todo
difficulty: M
model: sonnet
model_approved:
effort: medium
agent: fa-admin
branch: feat/fa-a.30-oferty-tree
depends_on: [FA-A.04]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 6
owner: tj
---

# FA-A.30 — Oferty w nowym panelu

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (strażnik przy każdej mutacji, `.from()` tylko w warstwie danych)
- `docs/03-conventions.md`, `docs/05-agent-operations.md`
- `docs/tasks/_cms-tory.md` — kontrakt `landing_pages.kind` (page / hub / experience)
- `apps/web/src/app/admin/pages/**`, `apps/web/src/actions/landing.ts`, `apps/web/src/components/admin/landing/**` — dzisiejszy edytor sekcji
- `packages/db/src/landing-admin.ts` — lista i odczyt stron do edycji
- `apps/admin/src/app/(panel)/pages/page.tsx` — dziś pusta sekcja; `apps/admin/src/lib/panel-page.tsx`

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Krzychu i tj mają w nowym panelu jedną sekcję **Oferty**: istniejące huby (kraje), pod każdym strony
pogrupowane po lokalizacji, i ten sam edytor sekcji, który dziś działa w starym `/admin/pages`
(z wpinaniem przewodników, cennikiem, formularzem — jak na stronach Islandii).

## Jak to ma wyglądać
- Lewa kolumna / lista: hub (np. Patagonia) → lokalizacja (np. Torres del Paine) → strony (h1, adres, widoczna/ukryta).
  Strony bez lokalizacji w grupie „Bez lokalizacji”. Strona huba na górze swojego kraju.
- Wejście w stronę = dzisiejszy edytor sekcji, przeniesiony bez zmian w zachowaniu.
- Nowa kolumna `landing_pages.location` (text, null dozwolony), edytowalna w nagłówku strony:
  wybór z lokalizacji już użytych w tym hubie albo wpisanie nowej.
- Strony experience (dzisiejsze `/experiences/<slug>`) widać w drzewie pod swoim hubem; edytują się tak samo.

## Zakres
- [ ] Odczyt bieżącego stanu: `select kind, hub_slug, slug, visible from landing_pages` na prod i lokalnie; lista ekranów i akcji starego CMS.
- [ ] Migracja: `landing_pages.location text null` (+ ewentualnie indeks `(hub_slug, location)`).
- [ ] Ekran Oferty w `apps/admin` przez `staffPage()`; akcje przez `requireStaff()`; odczyty/zapisy w `@fa/db` (bez kopiowania zapytań do aplikacji).
- [ ] Edytor sekcji (w tym wspólne sekcje i kalendarz sezonu) działa w `apps/admin`.

## Gotowe, gdy
- [ ] Test e2e: Krzychu (`staff`) otwiera Patagonię, ustawia lokalizację strony, edytuje sekcję `guide_portraits` → zmiana widoczna na stronie lokalnie.
- [ ] Konto bez roli `staff` nie widzi sekcji ani nie wywoła akcji (pokazane na czerwono).
- [ ] Typecheck/lint/test/build zielone.

## Poza zakresem
- Tworzenie nowych hubów z panelu (tj 19.12: na razie niepotrzebne).
- Tworzenie nowych stron — FA-A.31.
- Blog, opinie (zostają w starym panelu). Zmiany w samym edytorze sekcji.
- Usunięcie starych ekranów CMS z `apps/web` — dopiero gdy tj potwierdzi pracę w nowym panelu (osobny krok w FA-A.31).
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- `db push` na prod wyłącznie przez `deploy-db.yml` (zatwierdza tj) — agent go nie uruchamia.
- Kolejność migracja → kod: decyzja tj (`docs/05-agent-operations.md` §3).

## Weryfikacja
```
pnpm turbo run typecheck lint test build
```

## Notatki z realizacji
- 2026-12-16, tj: Pages CMS przenosimy do nowego panelu tak, jak jest; opinie dodawane ręcznie ze zdjęciem.
- 2026-12-19, tj + Krzychu: dla Krzycha najważniejsze jest budowanie ofert w jednej sekcji: hub per kraj, pod nim strony ułożone po lokalizacji. Zadanie zawężone z „całe Pages” do tej sekcji.

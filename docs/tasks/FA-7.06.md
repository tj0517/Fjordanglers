---
id: FA-7.06
title: `/iceland/salmon-day` — rzeki, kalendarz tygodni łososia z ceną „from” (bez dostępności), formularz do oferty przewodnika, treść startowa migracją (strona ukryta)
stage: 7
status: done
difficulty: M
model: sonnet
model_approved:
effort: medium
agent: fa-web
branch: feat/fa-7.06-iceland-salmon-day
pr: 232
depends_on: [FA-7.04]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 6
owner: tj
---

# FA-7.06 — `/iceland/salmon-day`

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md` — konwencje kodu i migracji
- `docs/design/iceland-2026-12/PAGES.md` — „Zasady”, §3 `/iceland/salmon-day` (w tym uwaga: Ytri Rangá = West Rangá, druga rzeka = Eystri Rangá — do potwierdzenia), „Zaślepki”
- `docs/design/iceland-2026-12/mockups/iceland-salmon-day.html` — **źródło prawdy** treści i kolejności sekcji
- `docs/tasks/FA-7.04.md` — typy sekcji, formularz z wyborem oferty, migracja z danymi, skrypt zdjęć; reużywasz
- `docs/tasks/FA-7.05.md` — `WaterMap` (jeśli zmergowane; inaczej sekcja mapy ukryta)

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Druga strona Islandii jako strona ukryta, gotowa do włączenia przez tj: `/iceland/salmon-day` w kolejności z makiety, z tych samych typów sekcji co day-trips plus dwa nowe — karty rzek z mapą i kalendarz tygodni sezonu łososiowego z ceną „from” zależną od tygodnia. Kalendarz pokazuje sezon i cenę, **nigdy dostępność**.

## Zakres
- [ ] Odczyt stanu: makieta → lista sekcji → istniejący typ z FA-7.04 / nowy (w raporcie).
- [ ] Nowe typy sekcji: „Rivers” (karty rzek + mapa z FA-7.05, jeśli jest) i „Salmon weeks” (tydzień, cena „from”, notatka — edytowalne w panelu, ceny nigdy w kodzie).
- [ ] Jedna karta przewodnika („Your guide”), Included/Not included jako dwie jasne karty, „Check your dates” = formularz z FA-7.04 przypięty do oferty łososiowej.
- [ ] Migracja z danymi: strona `iceland/salmon-day` (`visible = false`) + sekcje z copy makiety; zaślepki (`[ROD LIMIT]`, `[WEEKS]`, `[GUIDE NAME]`…) jako puste pola. To samo w `supabase/seed.sql`. Zdjęcia startowe — dopisane do skryptu z FA-7.04.

## Gotowe, gdy
- [ ] Zrzuty (desktop 1440, mobile 390, podgląd admina) obok plansz makiety — wklejone.
- [ ] `curl` HTML: zaślepki = 0, brak słów „available”/„availability” w kalendarzu tygodni — wynik wklejony.
- [ ] Test: tydzień bez ceny nie renderuje „from €0” ani pustej ceny (red proof).
- [ ] Ukryta strona: `curl` bez podglądu = 404 (lokalnie, po migracji).
- [ ] CI na head PR zielone — lista wklejona.

## Poza zakresem
- Rezerwacja konkretnych rodów/terminów, dostępność beatów — nigdy na tej stronie.
- Potwierdzenie drugiej rzeki i uzupełnienie cen → tj z przewodnikiem, w panelu.
- Zmiany w `WaterMap` → FA-7.05.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Stan bazy ustalasz bieżącym odczytem, nigdy z pamięci, notatek ani pliku typów.
- Migracja z danymi na prod wyłącznie przez `deploy-db.yml` (zatwierdza tj); kolejność migracja → kod.
- Wgranie zdjęć do Storage na prod robi tj skryptem.
- Dowód formularza tylko lokalnie z flagami fake.

## Weryfikacja
```
pnpm typecheck && pnpm lint && pnpm test
```

## Notatki z realizacji
- **2026-12-06, tj (/wf-plan „strony Islandii”):** jak FA-7.04 — O-56 (c), treść migracją, strona ukryta do włączenia w panelu.
- **2026-12-08, tj (decyzje po odczycie stanu):** (1) „The salmon season” — B: jedna sekcja, na górze siatka miesięcy (wypełniona z makiety), pod nią lista tygodni. Dane siatki w tym samym kształcie i znaczeniu co `where_when.species` z FA-7.04 — per gatunek `name`, `best_months`, `good_months`; „Closed” = miesiące spoza obu list; te same nazwy i tytuły pól. `where_when` bez zmian, bez osobnego typu „season months”. W PR: dane sezonów żyją teraz w dwóch typach sekcji o tym samym kształcie (FA-7.08 użyje `where_when` dla „When are you coming?”) + wiersz deferred: jedno wspólne źródło sezonów gatunków. (2) Tydzień — A: etykieta tekstowa + cena „from” (centy) + waluta + notatka, kolejność jak w panelu. (3) Waluta startowa — B: EUR dla każdej pustej kwoty na tej stronie; day-trips bez zmian. Dodatkowo: FA-7.05 (PR #231) zaakceptowane, niezmergowane — jeśli będzie na `main` przy merge'u `origin/main` przed PR, nie dodawać mapy samemu, tylko zatrzymać się i zapytać.
- **2026-12-08, tj (po merge'u FA-7.05 do `main`):** merge `origin/main` do gałęzi, konflikty w dokumentach (`docs/deferred-tasks.md`, `docs/tasks/INDEX.md`) rozwiązane z zachowaniem obu stron; **bez mapy** w sekcji rzek — wiersz deferred: mapa FA-7.05 w sekcji rzek w osobnym zadaniu. `"waters": null` zostaje bez zmian (migracja nie edytowana, już zastosowana lokalnie) — wiersz deferred. Sprostowanie agenta: klucz jest tylko w UPDATE seeda (`supabase/seed.sql`, blok FA-7.06); migracja wstawia sekcję „Your guide” z `[]`, bez `waters` — wcześniejszy raport („migracja i seed”) był błędny. Wcześniej tego dnia: nowy tydzień w panelu domyślnie w EUR (decyzja 3 dotyczy strony, nie tylko migracji); folder `fa-7.06/photos/` z duplikatu sesji nie jest dowodem.
- 2026-12-08, tj (wf-review): accepted, PR #232 at 2d0e85b. Proven: CI green (check, db, knip, secrets); migration data-only, page hidden, offer/guide empty, empty amounts EUR; red proofs for the no-price week and the EUR default; screenshots with photos. Vercel preview failure is the Preview environment's missing Supabase key (`supabaseKey is required` at prerender of /), not this PR — main's production build is READY. Open for tj after merge: migrate-prod, photo upload, panel content (hero CTA "Check availability", "within 24 h" vs 48 h SLA, "licence included", salmon months vs day-trips), salmon offer for the form.

---
id: FA-7.11
title: Fundament CMS pod tory równoległe — cały schemat, adresy i odczyt w jednym PR, bez zmiany strony
stage: 7
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-db
branch: db/fa-7.11-cms-foundation
pr: https://github.com/tj0517/Fjordanglers/pull/254
depends_on: []
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h:
owner: tj
---

# FA-7.11 — Fundament CMS pod tory równoległe

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md` — konwencje kodu i migracji
- `docs/02-data-model.md` — model danych
- `docs/05-agent-operations.md` §3 — bramki STOP i kolejność migracja → kod
- `docs/tasks/_cms-tory.md` — kontrakt między torami, podział plików; to zadanie go realizuje
- `supabase/migrations/20261127000000_add_landing_pages.sql`, `20261213000400_hub_season_calendars.sql` — dzisiejszy schemat
- `src/lib/landing/{page,editor,section-types}.ts`, `src/components/landing/section-registry.tsx` — model strony i typy sekcji
- `src/lib/supabase/landing-queries.ts`, `landing-admin.ts`, `src/actions/landing.ts`, `src/app/sitemap.ts`, `src/lib/seo/landing-jsonld.ts` — miejsca, które zakładają adres `/<hub>/<slug>`

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Po tym PR trzy tory mogą budować wspólne sekcje, strony experience'ów i huby jednocześnie, bo żaden
nie musi już zmieniać schematu, typów bazy ani wspólnych plików. Dla odwiedzającego i dla admina nie
zmienia się nic: 4 strony Islandii działają dokładnie jak dziś.

## Zakres
- [ ] Odczyt bieżącego stanu (do raportu): kolumny, CHECK-i i RLS `landing_pages`, `landing_sections`, `hub_season_calendars`, `inquiries.page_version` na prod; lista wszystkich miejsc w `src/`, które składają adres strony lub folder zdjęć z `hub_slug` i `slug`.
- [ ] Migracja (tylko dodająca): `landing_pages.kind` (`page` / `hub` / `experience`) i powiązanie z ofertą; slug wymagany tylko dla `page`; tabela wspólnych sekcji i odwołanie z `landing_sections`; wiele nazwanych kalendarzy na hub z jednym domyślnym i wybór kalendarza na stronie; `inquiries.page_version` dopuszcza 3 (strona CMS). RLS i odebrane prawa zapisu w tej samej migracji. Typy regenerowane.
- [ ] Jedna funkcja na adres publiczny strony i jedna na folder zdjęć, zależne od rodzaju strony; używają ich sitemap, odświeżanie cache, JSON-LD, podgląd, karty i profile przewodników.
- [ ] Odczyt: treść wspólnej sekcji podstawiana w jednym miejscu, tak że każdy odczyt sekcji widzi ją jak własną. Kalendarz: wybrany na stronie, a bez wyboru domyślny huba.
- [ ] Odczyt strony po rodzaju: po ofercie i po hubie, publiczny i podgląd. Trasy ich jeszcze nie używają; strona `experience` ani `hub` nie trafia do sitemapy ani do `/<hub>/<slug>`.
- [ ] Miejsca pod tory: `src/lib/landing/types/{experience,hub}.ts` podpięte do rejestru typów, katalog `supabase/seeds/` podpięty w `config.toml`, lista w `/admin/pages` pogrupowana po rodzaju.

## Gotowe, gdy
- [ ] HTML 4 stron Islandii, sitemap i JSON-LD identyczne przed i po (diff wklejony); istniejące testy `landing-*` przechodzą bez zmiany asercji.
- [ ] Red proofs bazy: druga strona CMS dla tej samej oferty, `experience` bez oferty, `page` bez sluga, sekcja z własną treścią i odwołaniem naraz, drugi domyślny kalendarz, usunięcie używanej wspólnej sekcji — każde odrzucone, błędy wklejone.
- [ ] Red proof RLS: `anon` nie zapisuje do nowej tabeli i nie czyta wspólnej sekcji, której nie używa żadna widoczna strona.
- [ ] Test: ta sama wspólna sekcja na dwóch stronach daje tę samą treść w stronie, w gatunkach formularza i w FAQ JSON-LD.
- [ ] Dzisiejszy kod z `main` działa na bazie po migracji (strony, zapis w `/admin/pages`, zapis kalendarza) — pokazane lokalnie, bo migracja wchodzi na prod przed kodem.
- [ ] CI na head PR zielone — lista wklejona.

## Poza zakresem
- Panel wspólnych sekcji i kalendarzy → FA-7.12. Trasa i panel experience'ów → FA-7.13. Huby → FA-7.14.
- Przenoszenie treści. Usuwanie kolumn i tabel.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- **Przed napisaniem migracji:** cały model danych (tabele, klucze, CHECK-i, RLS, los `hub_season_calendars`) w jednym opisie → zgoda tj. Po tym zadaniu tory nie zmieniają schematu, więc braki trzeba wyłapać tutaj.
- Przed `supabase db reset`: w fali 0 to zadanie używa domyślnego stacku — sprawdź `docker ps` i zapytaj tj, czy nikt na nim nie pracuje.
- `db push` na prod wyłącznie przez `deploy-db.yml` (`workflow_dispatch`, zatwierdza tj) — agent go nie uruchamia. Kolejność: migracja → kod.

## Weryfikacja
```
pnpm typecheck && pnpm lint && pnpm knip && pnpm test run && supabase db diff --local
```

## Notatki z realizacji
- 2026-12-15, tj: CMS ma od razu uwzględniać sekcje współdzielone między niektórymi podstronami, nie wszystkimi; taski podzielić na tory, które mogą iść równolegle, po trzy naraz.
- 2026-12-15, tj: kryterium „HTML identyczny przed i po” zastąpione porównaniem treści: widoczny tekst, linki, źródła i alty obrazów, pola formularza, title, meta description, canonical, Open Graph, JSON-LD, wpisy sitemapy. Identyfikatory generowane przez framework mogą się różnić bez realnej zmiany.
- 2026-12-15, tj: kolejność wejścia na prod — jeden PR; tj merguje, a zaraz potem uruchamia i zatwierdza `deploy-db.yml` z `main`. Zastępuje „najpierw migracja, potem merge” z tego pliku i `_cms-tory.md`. Dlatego wymagany opis okna wdrożenia: nowy kod na bazie przed migracją (które trasy padają, które działają, czy `pnpm build` przechodzi).
- 2026-12-15, tj: worktree `~/fa-lane-a` i `.env.development.local` (z `.env.test` + port 3410, `RESEND_DEV_FAKE=1`, `EXPERIENCE_V2_ENABLED=true`) zakłada agent; sesja pracuje tam przez `cd` i ścieżki bezwzględne.
- 2026-12-15, tj (STOP model danych — zatwierdzony): 1A jedna strona `hub` na hub (unikat w bazie); 2A `hub_slug` strony `experience` = hub oferty, wymagany, ustawiany przy tworzeniu; 3A strona wybiera kalendarz tylko swojego huba (klucz złożony `(season_calendar_id, hub_slug)`); 4A `is_default` domyślnie `true`, najwyżej jeden domyślny na hub; 5A treść wspólnej sekcji podstawiana w widoku bazy; 6 kalendarze czytelne publicznie jak dziś. Typ wspólnej sekcji w obu tabelach, równość pilnowana kluczem `(shared_section_id, type)`; lista typów niewspółdzielonych w kodzie (FA-7.12).
- 2026-12-15, tj, dodatki do modelu: (1) widok z `security_invoker = true`, dla `anon`/`authenticated` tylko SELECT; red proof RLS także przez widok. (2) usunięcie kalendarza czyści tylko `season_calendar_id` (`ON DELETE SET NULL (season_calendar_id)`), nigdy `hub_slug`; test usunięcia wybranego kalendarza i zmiany nazwy huba ze stroną z wybranym kalendarzem. (3) `getHubSeasonCalendarForAdmin` i `saveHubSeasonCalendar` czytają i zapisują domyślny kalendarz huba; test z dwoma kalendarzami na jednym hubie.
- 2026-12-15, tj: domyślny stack `fjordanglers` wolny — zgoda na `supabase db reset` w tym zadaniu.
- 2026-12-15, tj (decyzja z FA-7.15, dołożona do tego PR): `guide_portraits` przyjmuje pustą listę przewodników. Na stronach `experience` przewodnik przychodzi z oferty przy renderze (FA-7.13), a wszystkie 19 plików treści ma `items: []` — pusta lista przechodzi walidację i renderuje się bez logu błędu (sekcja nic nie rysuje). Na stronach `page` dla odwiedzających bez zmian (pusta sekcja nadal nie jest rysowana, także gdy strona ma wody na mapie), a panel nadal wymaga co najmniej jednego przewodnika: `sectionSchema(type, kind)` daje na `page` ostrzejszy schemat (`pageSchema`) — zapis, formularz i znacznik „nie rysuje się” w liście sekcji. Testy: `src/components/landing/guide-portraits-empty.test.tsx`, `landing-cms-foundation.test.ts` (zapis w panelu wg rodzaju strony).
- 2026-12-15, tj: accepted PR #254 after wf-review — all criteria proven, CI green on f104be36.

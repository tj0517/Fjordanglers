---
id: FA-A.31
title: Nowa strona pod hubem — z experience, pusta albo duplikat; przekierowanie 301 ze starego adresu oferty
stage: A
status: in_progress
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-admin
branch: feat/fa-a.31-hub-page-from-experience
depends_on: [FA-A.30]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 10
owner: tj
---

# FA-A.31 — Nowa strona pod hubem z experience

## Kontekst — przeczytaj przed startem
- `CLAUDE.md`, `docs/03-conventions.md`, `docs/05-agent-operations.md`
- `docs/tasks/FA-A.30.md` — sekcja Oferty i kolumna `location`
- `docs/tasks/_cms-tory.md` — kontrakt stron (`kind`, `experience_id`, `offer_prices` czyta ceny z oferty, zdjęcia w buckecie `landing`)
- `apps/web/src/actions/experience-cms.ts` — dzisiejsze tworzenie strony experience z oferty
- `apps/web/src/app/(hub)/[destination]/[page]/page.tsx` — publiczna trasa `/<hub>/<slug>`
- `packages/db/src/shared/redirects/page-moves.ts` + `apps/web/src/proxy.ts` — jak działają dziś przekierowania na strony z sekcji (tylko gdy cel jest widoczny)
- `apps/web/src/app/sitemap.ts`

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
W sekcji Pages nowego panelu tj i Krzychu tworzą dowolną liczbę stron `/<hub>/<slug>` pod istniejącym hubem
i budują je jak strony Islandii: przewodnicy, cennik, formularz i reszta sekcji. Tym narzędziem ręcznie
przeniosą istniejące strony ofert — masowego przeniesienia nie ma (tj 19.12). Gdy strona zrobiona z oferty
jest opublikowana, stary adres oferty przekierowuje na nią.

## Jak to ma wyglądać (uzgodnione z tj 2026-12-19)
Kto: tj (admin) i Krzychu (staff), w każdym z 6 hubów. Nikt inny tego nie widzi i niczego nie wywoła.

**Nowa strona.** Przycisk „New page” w każdym kraju daje trzy sposoby. Adres wpisuje się przy tworzeniu i potem
nie da się go zmienić. Każda nowa strona jest ukryta, dopóki ktoś jej nie opublikuje.
1. **Z experience** — wybór oferty z tego kraju. Strona dostaje kopię sekcji strony CMS tej oferty (nowej wersji,
   także gdy klienci jej jeszcze nie widzą) albo zestaw domyślny, gdy oferta takiej strony nie ma. Oferta jest
   podpięta: ceny są czytane z oferty, nigdy kopiowane. Adres podpowiedziany ze sluga oferty, lokalizacja z jej
   regionu; oba można zmienić.
2. **Pusta** — podsumowanie, przewodnicy, cennik wypełniany ręcznie i formularz bez oferty, jak na stronach Islandii.
3. **Duplikat** — istniejącej strony z dowolnego kraju (Islandia może być wzorem dla Patagonii). Panel pyta, co
   podpiąć: tę samą ofertę, inną ofertę z kraju docelowego albo żadną. „Ta sama oferta” jest dostępna tylko, gdy
   oferta należy do kraju docelowego. Bez oferty ceny wpisuje się ręcznie, a zapytania przychodzą bez oferty.
   Z tą samą ofertą duplikatu nie da się opublikować, dopóki pierwsza strona jest publiczna.

**Przewodnicy.** Strona z oferty startuje z przewodnikami oferty. Potem obowiązują ci wybrani na stronie: Krzychu
dodaje i usuwa ich tam. Późniejsza zmiana przewodników w ofercie nie zmienia strony.

**Wspólne sekcje** zostają wspólne także w kopii: edycja jednej zmienia każdą stronę, która jej używa.

**Formularz.** Na stronie z podpiętą ofertą formularz wysyła zapytanie do tej oferty, jak dziś.

**Publikacja.** Strona z podpiętą ofertą dostaje odmowę, z tymi samymi powodami co dziś, gdy oferta nie jest
aktywna, strona nie ma H1 albo nie ma działającego formularza. Najwyżej jedna publiczna strona na ofertę; druga
dostaje odmowę z nazwą strony, która jest już publiczna. Gdy oferta zostanie potem zarchiwizowana, jej strona
znika dla klientów, jak dziś.

**Przekierowanie.** Dopóki strona jest publiczna, `/experiences/<slug oferty>` odpowiada 301 na `/<hub>/<slug>`
i zachowuje UTM-y oraz resztę parametrów. Ukrycie strony przywraca stary adres. Przekierowanie nigdy nie prowadzi
na ukrytą stronę. Karty i linki na stronie prowadzą od razu na nowy adres. W panelu stara strona oferty pokazuje,
dokąd teraz przekierowuje.

**Usuwanie.** Każdą ukrytą stronę `/<hub>/<slug>` i każdą wersję strony oferty, której klienci nie widzą, można
usunąć po potwierdzeniu mówiącym, że treść przepada na dobre. Publiczną trzeba najpierw ukryć. Stron hubów usunąć
się nie da. Po usunięciu wersji strony oferty klienci dalej widzą starą stronę oferty. Adres usuniętej strony
`/<hub>/<slug>`, która była kiedyś publiczna, wysyła odwiedzających na stronę kraju (`/<hub>`) z zachowanymi
parametrami reklam. Nowa strona może potem zająć ten sam adres; wtedy to przekierowanie znika.

**Stary panel.** Stare ekrany Pages i Hubs oraz ramka strony CMS w edytorze oferty znikają po potwierdzeniu tj.
Sam edytor oferty (`/admin/experiences`: ceny, przewodnicy, status, nowe oferty) zostaje.

## Zakres
- [ ] Odczyt bieżącego stanu: strony po `kind`, hubie i widoczności, typy sekcji, constrainty `landing_pages`; w kodzie każde miejsce budujące link do `/experiences/` i każda tabela wisząca na stronie.
- [ ] Reguła przewodników w `_cms-tory.md`.
- [ ] Migracja w osobnym PR (`-db`): strona `kind='page'` wskazuje ofertę (`source_experience_id`), najwyżej jedna widoczna na ofertę (baza), pamięć adresów usuniętych stron, które były publiczne; RLS na nowej tabeli; typy.
- [ ] Akcje z `requireStaff()` na początku: z oferty, pusta, duplikat, usuń, opublikuj i ukryj. Zapisy w `packages/db/src/cms/`, każdy z wierszem `audit_log`; nieudane tworzenie nie zostawia połowy strony.
- [ ] Adres sprawdzany na serwerze: format, unikalny w hubie, bez kolizji z trasami pod `/<hub>/` (np. `preview`).
- [ ] Kopia niesie wszystko, co strona rysuje, także wody na mapie; w innym hubie domyślny kalendarz tego huba. Usunięcie strony nie usuwa plików ze storage.
- [ ] Ceny oferty i jej formularz na podpiętej stronie, publicznie i w podglądzie; analityka i `page_slug` działają.
- [ ] 301 w `proxy.ts` z bazy, także dla wycofanych slugów oferty, bez trwałego cache w przeglądarce; nieudany odczyt = stara strona.
- [ ] Sitemap z nowym adresem zamiast starego; karty, linki i dane strukturalne przez jeden wspólny helper adresu oferty; publikacja, ukrycie i usunięcie odświeżają wszystkie dotknięte strony od razu.
- [ ] Ekrany w `apps/admin`: przycisk i trzy sposoby, publikacja i ukrycie z powodami odmowy, usuwanie z potwierdzeniem, informacja na starej stronie oferty.
- [ ] Po potwierdzeniu tj: usunięte `/admin/pages`, `/admin/hubs`, ramka CMS w `/admin/experiences` i kod tylko dla nich. Bez potwierdzenia — osobny PR tego zadania.

## Gotowe, gdy
- [ ] e2e: z oferty Patagonii powstaje strona, przewodnik dodany w `guide_portraits`, publikacja; `/patagonia/<slug>` pokazuje go i ceny oferty; `/experiences/<slug>?utm_source=x` odpowiada 301 z UTM; po ukryciu stary adres znów 200 (`curl -sI` obu stanów z nagłówkiem cache).
- [ ] e2e: pusta strona i duplikat strony Islandii w Patagonii dla każdego dostępnego wyboru oferty.
- [ ] Zmiana ceny oferty zmienia stronę; zmiana przewodników oferty nie (test).
- [ ] Zapytanie z podpiętej strony zapisane z id oferty, z niepodpiętej bez niego (test na lokalnej bazie).
- [ ] Na czerwono: druga publiczna strona tej samej oferty odrzucona przez bazę i przez akcję z czytelnym komunikatem.
- [ ] Na czerwono: odmowa publikacji (nieaktywna oferta, brak H1, brak formularza); zajęty i zarezerwowany adres; usunięcie publicznej strony i strony huba.
- [ ] Na czerwono: angler i niezalogowany odrzuceni przez każdą nową akcję, nic nie zapisane.
- [ ] Usuwanie: adres kiedyś publicznej strony prowadzi na `/<hub>` z UTM; nowa publiczna strona pod tym adresem wygrywa; po usunięciu wersji strony oferty `/experiences/<slug>` odpowiada 200.
- [ ] Nieudany odczyt bazy w przekierowaniu = stara strona (test).
- [ ] Sitemap przed publikacją i po (diff wklejony).
- [ ] Edycja oferty w `/admin/experiences` działa, także po ewentualnym usunięciu ekranów.
- [ ] CI na ostatnim commicie obu PR zielone (`check`, `knip`, `db`, `secrets`).

## Poza zakresem
- Tworzenie hubów z panelu; przenoszenie istniejących stron ofert (ręcznie, tj i Krzychu).
- Zmiana adresu po utworzeniu; zmiany w typach sekcji i w samym edytorze sekcji.
- Edytor oferty w nowym panelu; blog i opinie.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Przed merge PR z migracją: tj merguje i sam uruchamia `deploy-db.yml`. PR z kodem nie wchodzi przed migracją na produkcji.
- Podgląd na żywo, potem uwagi tj.
- Usunięcie starych ekranów CMS dopiero po potwierdzeniu tj.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
npx knip
pnpm --filter @fa/admin test:e2e
```

## Notatki z realizacji
- 2026-12-19, tj: strony ofert idą pod `/kraj/slug` z przekierowaniami ze starych adresów; nowy hub z panelu niepotrzebny; istniejące strony experience przenoszone ręcznie tym narzędziem zamiast osobnego zadania.
- 2026-12-19, tj: obraz z „Jak to ma wyglądać” uzgodniony w prompcie zadania; przewodnicy na stronie `/kraj/slug` należą do strony, nie do oferty.
- 2026-12-19, tj (pytania w trakcie): w duplikacie z podpiętą ofertą ręczny cennik znika, a w jego miejscu stoi tabela cen z oferty.
- 2026-12-19, tj: duplikat z inną ofertą startuje z przewodnikami tej oferty; z tą samą ofertą albo bez oferty przechodzą przewodnicy strony źródłowej.
- 2026-12-19, tj: tytuł pustej strony powstaje z adresu („trout-week” → „Trout week”).
- 2026-12-19, tj: przycisk Publish / Hide na każdej stronie pod krajem, także bez oferty; pole „widoczna” znika z formularza w nowym panelu.

## Decyzje techniczne

### Plan techniczny (2026-12-19, jeszcze nic z tego nie jest wdrożone)
- Migracja `20261219180000` (`…170000` zajmuje gałąź FA-A.21): `source_experience_id` (FK RESTRICT, tylko `kind='page'`); unikalny indeks częściowy `WHERE visible`; `first_published_at`; tabela adresów usuniętych stron (hub, slug) wypełniana przy usunięciu strony kiedyś publicznej, czyszczona przy publikacji pod tym adresem; RLS z odczytem samych adresów, bez zapisu.
- Polityka odczytu `landing_pages`: strona z ofertą publiczna tylko przy aktywnej ofercie. Uwaga: `proxy.ts` czyta sesją użytkownika, a admin widzi więcej, więc filtr także w zapytaniu.
- Tworzenie jedną funkcją w bazie (strona + sekcje + wody w jednej transakcji), EXECUTE tylko dla `service_role`.
- `saveLandingSection` / `saveLandingPage` odrzucają zdjęcia spoza folderu strony: kopia wskazuje cudze pliki, więc trzeba dopuścić zdjęcia już użyte na tej stronie.
- `pageWithOffer` nadpisuje `guide_portraits` przewodnikami oferty: na `kind='page'` ma tego nie robić.
- `visible` w `saveLandingPage`: brak pola = zostaje zapisana wartość; strona z ofertą zmienia widoczność tylko przez publikację. `liveOfferFormLoss` ma objąć też publiczną stronę z ofertą.
- Formularze `plan_form` i `suggestion` wysyłają zapytanie bez oferty: API ma dopisać ofertę strony z bazy po `page_slug`.
- Duplikat bez oferty: `offer_prices` → pusty `price_list`, wyczyszczone `offer_id`; w innym hubie `back_href` = `/<hub>`.
- 301 z `Cache-Control: no-store`; podgląd admina `?preview=v2` przed przekierowaniem; po usunięciu strony trasa `cms-refresh` nie znajdzie adresu po id, więc potrzebny osobny rodzaj zmiany.
- Linki do zamiany na wspólny helper: `trip-card.tsx`, `hub-jsonld.ts`, `offer-jsonld.ts`, `trips/page.tsx`, `exp-page-map-section.tsx`, `ExperienceV1.tsx`, `guides/[id]/page.tsx`.
- Odczyt produkcji 2026-12-19: 38 stron (29 ofert, 5 hubów, 4 Islandia). Domyślny kalendarz ma tylko Islandia, więc kopia do innego huba nie pokaże kalendarza, dopóki ktoś go tam nie ustawi.

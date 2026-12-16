---
id: FA-7.14
title: Huby krajów na CMS-ie — 5 hubów zmapowanych od razu na sekcje, stary widok i formularz huba usunięte w tym samym PR
stage: 7
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-web
branch: feat/fa-7.14-hubs-cms
pr: https://github.com/tj0517/Fjordanglers/pull/256
depends_on: [FA-7.11, FA-1.67]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h:
owner: tj
---

# FA-7.14 — Huby krajów na CMS-ie

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md` — konwencje kodu i migracji
- `docs/05-agent-operations.md` §3 — bramki STOP i kolejność migracja → kod
- `src/app/(hub)/[destination]/page.tsx`, `src/components/destination-hub/*` — dzisiejszy hub
- `getDestinationHub`, `getHubContents`, `getHubCrumbForCountry` w `src/lib/supabase/queries.ts` — dane huba; z tych samych funkcji korzystają strona główna i JSON-LD ofert
- `src/components/home/home-view.tsx`, `src/app/page.tsx` — co strona główna bierze z hubów (zdjęcie, sezon, gatunki, cena)
- `src/lib/destinations.ts`, `src/lib/redirects/page-moves.ts` — lista hubów, przekierowanie `/iceland` → `/iceland/trips`
- `src/lib/hubs/*`, `src/actions/hubs.ts`, `src/app/admin/hubs/**` — dzisiejszy edytor huba
- `src/lib/landing/section-types.ts` — istniejące typy sekcji
- `docs/tasks/_cms-tory.md` — twój tor, pliki, których jesteś właścicielem, i kontrakt z innymi torami
- `docs/tasks/FA-7.11.md` — schemat, strona pod adresem huba, odczyt wspólnych sekcji, już gotowe
- `docs/tasks/FA-7.12.md` — panel wspólnych sekcji i kalendarzy, powstaje równolegle w torze A

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Huby Norwegii, Szwecji, Finlandii, Nowej Zelandii i Patagonii są stronami z sekcji pod tymi samymi
adresami. Treść przechodzi od razu, bez wersji „obok” i bez przeglądu przed podmianą (tj: huby nie są
jeszcze mocno wpięte), a poprawki robi się już w panelu. Oferty, przewodnicy i artykuły na hubie nadal
pojawiają się same z bazy.

## Zakres
- [ ] Odczyt bieżącego stanu (do raportu): 6 wierszy `destination_hubs` na prod, kolejność bloków w `destination-hub-view.tsx`, tabela „blok huba → typ sekcji → skąd dane”.
- [ ] Trasa huba rysuje stronę z sekcji pod adresem samego huba (`/norway`, nie `/norway/<slug>`), edytowana w `/admin/pages`. Islandia bez zmian: `/iceland` dalej przekierowuje na `/iceland/trips`.
- [ ] Brakujące typy sekcji, każdy z danymi na żywo: lista ofert kraju (z filtrem gatunków jak dziś), przewodnicy kraju (automatycznie albo wybrani ręcznie), najnowsze artykuły kraju (automatycznie albo wybrane), inne kierunki, pasek sezonu. Mapowanie na istniejący typ ma pierwszeństwo przed nowym.
- [ ] Treść 5 hubów migracją z danymi: H1, intro, SEO, zdjęcie, sezon z notką, FAQ, cytat, kontakt — bez przepisywania. Ta sama treść w `supabase/seeds/`.
- [ ] „How it works” i „Plan your trip” wstawione migracją jako wspólne sekcje, nie 5 kopii.
- [ ] Pola, których używa strona główna i okruszki (zdjęcie, miesiące sezonu, gatunki, nazwa), mają jedno źródło. Jeśli zostają w `destination_hubs`, panel huba pokazuje tylko je. Stary widok i formularz treści huba usunięte w tym PR (reguła 9), razem z blokiem kalendarza, który FA-7.12 ma już w `/admin/pages/shared`.
- [ ] JSON-LD (ItemList, Breadcrumb, FAQ), canonical, `page_view` i zdarzenia lejka huba bez zmian.

## Gotowe, gdy
- [ ] Zrzuty 5 hubów przed i po (desktop + mobile) oraz tabela „blok → sekcja” bez pozycji „zgubione”.
- [ ] `curl` 5 adresów: 200, ten sam canonical, title i opis co przed zmianą; liczba pytań FAQ i linków do ofert zgodna z bazą (wklejone).
- [ ] Test: nowa aktywna oferta w kraju pojawia się na jego hubie bez edycji strony; zarchiwizowana znika (red proof).
- [ ] `/iceland` → `/iceland/trips` i strona główna działają jak przed zmianą (testy + zrzut kafelków hubów).
- [ ] Okno między migracją a kodem sprawdzone lokalnie w obu kolejnościach: żaden hub nie daje 404 ani 500.
- [ ] CI na head PR zielone (w tym `knip` po usunięciu starego widoku) — lista wklejona.

## Poza zakresem
- Przepisywanie tekstów i nowe zdjęcia → tj i Krzychu w panelu po wdrożeniu.
- Kalendarze gatunków dla krajów bez danych o gatunkach i zdjęć — hub dostaje pasek sezonu, nie zmyślony kalendarz.
- Scalanie `/iceland` ze stronami Islandii, nowe kraje, zmiana adresów.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Tor nie zmienia schematu. Jeśli brakuje kolumny, tabeli albo zmiany w pliku innego toru — STOP i pytanie do tj.
- Przed otwarciem PR i po każdym merge innego toru: `git merge origin/main`, `supabase db reset` u siebie, testy od nowa.
- Przed migracją z danymi: tabela „blok → sekcja → skąd dane” i lista pól, które zostają w `destination_hubs` → zgoda tj. Kolumn nie usuwać.
- Merge dopiero po FA-7.12: to zadanie usuwa z `/admin/hubs` kalendarz, który FA-7.12 przenosi.
- `db push` na prod wyłącznie przez `deploy-db.yml` (`workflow_dispatch`, zatwierdza tj) — agent go nie uruchamia; kolejność migracja → kod decyduje tj.

## Do poprawy w panelu po wdrożeniu (Krzychu)
- Intro i FAQ hubów podają nazwiska przewodników; obowiązuje zasada samych imion (tj 2026-11-29).
- Patagonia opisuje Alexa z Coyhaique, którego oferta wypada (FA-7.16).

## Weryfikacja
```
pnpm typecheck && pnpm lint && pnpm knip && pnpm test && pnpm build
```

## Notatki z realizacji
- 2026-12-15, tj: huby wchodzą do projektu i można je od razu przerzucić na zmapowany CMS, a poprawiać dopiero z niego, bo nie są jeszcze mocno wpięte.
- 2026-12-15, odczyt prod: `page_view` z 30 dni — Norwegia 52, Patagonia 53, Szwecja 36, Nowa Zelandia 28, Finlandia 16.
- 2026-12-16, tj (STOP mapowanie — zatwierdzone z poprawkami): D1 = A, ale zdjęcie przechodzi do CMS — w `destination_hubs` i w `/admin/hubs` zostają tylko `h1` („Name in breadcrumbs and links”), `season_months`, `peak_months`, `species`; hero huba rysuje pierwsze zdjęcie `hero_gallery` z punktem kadru, dalej jak dziś (zdjęcie pierwszej oferty, domyślne); martwy fallback `heroImageUrl` na stronie głównej usunięty, kolumna zostaje. Wiersz w deferred: co jeszcze czyta `destination_hubs` po tym PR. D2 = B: `{place}` rozwiązywany w rendererze sekcji z huba strony (Patagonia = „Patagonia”), test na hubie jednokrajowym, Patagonii i stronie Islandii; podpowiedź w opisie typu; nowy typ „Plan your trip” w dzisiejszym wyglądzie. D3 = B: `hub_reviews` (najnowsza publiczna recenzja, potem testimonial), wygląd jak dziś. D4 = A: przyciski kontaktu nie przechodzą (zastępuje „kontakt” w zakresie), wpis w deferred.
- 2026-12-16, tj, poprawki mapowania: tła zdjęciowe hubów (FAQ, sezon, przewodnicy, plan) zostają jak dziś, każda pozostała różnica wizualna w raporcie; `data-section` (season, trips, faq, reviews) i kotwice `#trips #season #faq #reviews` zostają, z testem; nowa trasa `/<hub>/preview` (tylko admin, noindex, bez pomiaru); lista pól formularza `/admin/pages` bez działania na hubie — do raportu, formularz toru A bez zmian; migracja kopiuje treść `INSERT … SELECT` z `destination_hubs` i głośno pada, gdy brak któregoś z 5 wierszy.
- 2026-12-16, tj: zrzuty „przed” także z produkcji (5 hubów, desktop + mobile, tylko podgląd); seed `supabase/seeds/c-*.sql` tak, by każdy z 10 bloków był widoczny lokalnie na co najmniej jednym hubie, a Norwegia miała ofertę i przewodnika.
- 2026-12-16, tj: kolejność wdrożenia — wyłącznie migracja → kod (zastępuje kryterium „w obu kolejnościach”); bez awaryjnego huba. Dowód lokalny: kod `origin/main` na bazie po migracji serwuje 5 hubów, `/iceland/trips`, stronę główną i sitemapę bez zmian. Na górze opisu PR: „run the migration before merging” i „no edits in /admin/hubs between the migration and the merge”, plus notka o wycofaniu (kod sprzed FA-7.11 wymaga najpierw ukrycia stron hubów).
- 2026-12-16, tj (PR #256 przyjęty z uzupełnieniami, status zostaje `review`): **kolejność wdrożenia zmieniona** — `migrate-prod` w `deploy-db.yml` działa tylko z `main`, więc „migracja przed merge'em” jest niewykonalna w tym PR. Jeden PR: tj merguje, zaraz potem uruchamia i zatwierdza `deploy-db.yml` z `main` (jak FA-7.11); zastępuje „wyłącznie migracja → kod”. Ostrzeżenia na górze PR: „Right after the merge, dispatch `deploy-db.yml` and approve migrate-prod; until it finishes, hubs may return 404” i „No edits in /admin/hubs or to hub pages from the merge until both the migration and the deploy are live”. Ta sama poprawka w komentarzu nagłówka migracji (plik nie był uruchomiony na żadnej wspólnej bazie — tylko komentarze). Dowód okna lokalnie: nowy kod na bazie bez migracji (5 hubów, `/iceland/trips`, strona główna, sitemapa, `/admin/pages`, czy prerender huba w buildzie przeżywa brak strony); jak długo hub zostaje 404 po migracji (cache `getHubLandingPage` 300 s) i najkrótszy bezpieczny sposób odświeżenia bez zmiany kodu, z dowodem; notka o wycofaniu: czy powrót do `0d523de6` z migracją serwuje stare huby bez zmian.
- 2026-12-16, tj: wygląd FAQ na hubach jak dziś — nagłówek 38, kolumna nagłówka maks. 360 px — w kodzie huba; wspólny renderer `faq` i strony Islandii bez zmian; zrzuty przed/po desktop + mobile; wiersz w deferred usunięty.
- 2026-12-16, tj: po zmergowaniu FA-7.12 (PR #255) do `main` (tj da znać): `git merge origin/main` (konflikt w `docs/deferred-tasks.md` — obie strony), `supabase db reset`, pełne testy; usunięcie bloku kalendarza z `/admin/hubs` z martwym kodem i dowód, że kalendarz Islandii dalej edytowalny w `/admin/pages/shared` z niezmienioną treścią; dowód w panelu, że obie wspólne sekcje z migracji otwierają się, zapisują i odświeżają 5 hubów; reguła współdzielenia z `src/lib/landing/shared-section-types.ts` na typach `hub_*` — raport, które trzymają tekst jednego huba (np. notka sezonu), z rekomendacją; decyduje tj.
- 2026-12-16, tj: dowody — podglądu Vercela nie ma (build anulowany, commit tylko z docs); zamiast tego lokalny build produkcyjny i sprawdzenie surowego `{place}` w HTML, a jeśli build nie ruszy w torze — powiedzieć, tj sprawdzi produkcję po wdrożeniu. Lista CI dla końcowego commita. W opisie PR wklejone porównanie przed/po (tytuł, opis, canonical, liczba FAQ, linki ofert dla 5 hubów) i ścieżki zrzutów.
- 2026-12-16, tj (PR #256 przyjęty, zadanie zamknięte): przyjęte na `92469488` (FA-7.12 i FA-7.13 wmergowane), CI zielone (check, db, knip, secrets).
- 2026-12-16, tj: reguła współdzielenia zatwierdzona — `hub_season`, `hub_guides` i `hub_articles` nie są współdzielone; pozostałe typy `hub_*` zostają współdzielone.
- 2026-12-16, tj: zmiana w `pagesDrawing` z FA-7.12 zatwierdzona — kalendarz „rysują” tylko strony z formularzem albo sekcją „Where and when”.
- 2026-12-16, tj: wdrożenie — tj merguje, potem od razu uruchamia i zatwierdza `deploy-db.yml` z `main`. Dopóki migracja nie wejdzie i nie wygaśnie zapamiętane „brak strony”, huby mogą zwracać 404.
- 2026-12-16, tj: cel rollbacku to `00012dc3` (main z FA-7.12 i FA-7.13), nie `0d523de6`, który cofnąłby też te dwa zadania. Poprawione w notce rollbacku w PR; plik migracji bez zmian.

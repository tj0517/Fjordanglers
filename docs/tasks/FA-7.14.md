---
id: FA-7.14
title: Huby krajów na CMS-ie — 5 hubów zmapowanych od razu na sekcje, stary widok i formularz huba usunięte w tym samym PR
stage: 7
status: in_progress
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-web
branch: feat/fa-7.14-hubs-cms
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

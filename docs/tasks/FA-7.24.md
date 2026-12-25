---
id: FA-7.24
title: Patagonia i Nowa Zelandia jako regiony na /trips — karta, obszar na mapie, przełącznik w panelu
stage: 7
status: done
difficulty: M
model: sonnet
model_approved:
effort: medium
agent: fa-web
branch: feat/fa-7.24-trips-regions (code) · db/fa-7.24-trips-regions (migration)
pr: "#336, #337"
depends_on: [FA-7.09, FA-7.14, FA-7.16]
blocked_by_questions: []
touches_db: true
touches_prod: true
pipe: A
conflicts_with: []
estimate_h: 5
owner: tj
---

# FA-7.24 — Patagonia i Nowa Zelandia jako regiony na /trips

## Kontekst — przeczytaj przed startem

- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md`, `docs/02-data-model.md`, `docs/05-agent-operations.md` §3 — konwencje, schemat, bramki przy migracjach
- `packages/db/src/shared/trips/country-pages.ts` i `country-pages.test.ts` — jak dziś zapisana jest Islandia: karta, obszar, pinezka
- `packages/db/src/shared/redirects/page-moves.ts` — przekierowania, w tym `/trips?country=Iceland`; test w `apps/web/src/lib/redirects/__tests__/page-moves.test.ts`
- `packages/db/src/trips-queries.ts` — `getTripsCountryCards()`, `slugsCoveredBy()`, lista i pinezki
- `packages/db/src/landing-queries.ts` — `getLandingPageCard()`; dziś czyta tylko strony `kind = 'page'`, a huby mają `kind = 'hub'` i `slug = null`
- `apps/web/src/app/trips/` — strona, mapa, `trip-card-data.ts`, akcja z pinezkami, testy
- `packages/ui/src/cms/page-form.tsx`, `packages/ui/src/cms/screens/page-screen.tsx`, `packages/db/src/cms/landing-write.ts`, `packages/db/src/shared/landing/editor.ts`, `packages/db/src/landing-admin.ts` — edycja strony w panelu i jej zapis
- `packages/db/data/map/iceland-outline.json` — wzór pliku z konturem i opisem źródła

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel

Na `/trips` Patagonia i Nowa Zelandia działają jak Islandia: jedna karta i jeden obszar na mapie zamiast
osobnych wyjazdów. Karta prowadzi na istniejącą stronę regionu (`/patagonia`, `/new-zealand`). O tym, czy
region jest pokazany, decyduje przełącznik w panelu, także dla Islandii, a nie kod.

## Jak to ma wyglądać

Zatwierdzone przez tj 2026-12-24.

1. Wędkarz wchodzi na `/trips` i na początku listy widzi karty Islandii, Nowej Zelandii i Patagonii. Każda ma zdjęcie, gatunki i cenę „from” ze swojej strony oraz znacznik „All of Iceland”, „All of New Zealand”, „All of Patagonia”. Wygląd karty jak dziś u Islandii.
2. Na mapie każdy z tych regionów ma obszar i pinezkę. Patagonia to teren Argentyny i Chile na południe od ok. 38°S. Nowa Zelandia to dwie osobne wyspy.
3. Klik w kartę albo obszar prowadzi na `/iceland/trips`, `/new-zealand` albo `/patagonia`.
4. Gdy karta regionu jest pokazana, jego osobne wyjazdy znikają z listy i z mapy: Argentyna i Chile przy Patagonii, Nowa Zelandia przy Nowej Zelandii. Gdy karty nie ma, wyjazdy są widoczne jak dziś.
5. W panelu, w edycji strony regionu, jest pole „Show as region on /trips”. Odznaczenie chowa kartę i obszar, a wyjazdy wracają.
6. Strona regionu ukryta: nie ma karty ani obszaru, wyjazdy są widoczne.
7. `/trips?country=Argentina`, `Chile` i `New Zealand` od wdrożenia przekierowują na stronę regionu, niezależnie od przełącznika, dopóki ta strona jest publiczna.

Islandia zostaje włączona bez przerwy. Patagonia i Nowa Zelandia startują wyłączone, włącza je tj.
Pole w panelu mają tylko te trzy strony. Kart Norwegii, Szwecji i Finlandii nie ma.

## Zakres

- [ ] Odczyt bieżącego stanu: pliki z kontekstu; na prod (tylko SELECT) strony `iceland/trips`, hub `patagonia` i hub `new-zealand` (widoczność, zdjęcia, karty wyjazdów) oraz liczba aktywnych ofert z Argentyny, Chile i Nowej Zelandii.
- [ ] Migracja (osobny PR): `landing_pages.show_on_trips_map boolean NOT NULL DEFAULT false`, ustawione na `true` tylko dla `iceland/trips`. Data w nazwie późniejsza niż ostatnia migracja na `main`. Typy bazy.
- [ ] Jedna lista regionów w kodzie: strona docelowa, nazwa na karcie, kraje, kontur. Z niej korzystają karta, obszar, ukrywanie wyjazdów i pole w panelu. Stare `countryPages()` znika, jeśli nic go nie używa.
- [ ] Karta czyta też stronę huba, nie tylko podstronę; link karty i obszaru zgodny z rodzajem strony.
- [ ] Ukrywanie wyjazdów regionu na liście i na mapie tylko wtedy, gdy jego karta jest pokazana. Islandia bez zmiany zachowania.
- [ ] Przekierowania `/trips?country=` dla Argentyny, Chile i Nowej Zelandii.
- [ ] Kontury Patagonii i Nowej Zelandii wycięte z danych Natural Earth (skrypt lub komenda w raporcie), ze źródłem w pliku jak przy Islandii. Mapa i pinezka obsługują region z kilku części.
- [ ] Pole w panelu tylko na trzech stronach; serwer odrzuca je dla innych. Zmiana trafia do dziennika zmian strony i jest widoczna na `/trips` tak szybko jak inne zmiany strony.
- [ ] Dane lokalne: huby Patagonii i Nowej Zelandii na lokalnej bazie mają zdjęcie i karty wyjazdów, żeby podgląd pokazał prawdziwy efekt.
- [ ] `docs/02-data-model.md`: nowa kolumna.

## Gotowe, gdy

- [ ] Test: włączony przełącznik i publiczna strona dają kartę z właściwym linkiem, znacznikiem, obszarem i pinezką — dla wszystkich trzech regionów.
- [ ] Test: przy pokazanej karcie Patagonii na liście i mapie nie ma wyjazdów z Argentyny i Chile; to samo dla Nowej Zelandii. Wyjazdy z innych krajów zostają.
- [ ] Red proof: przełącznik wyłączony → brak karty i obszaru, wyjazdy wracają. To samo, gdy strona jest ukryta.
- [ ] Red proof: zapis pola na stronie spoza listy (np. hub Norwegii) jest odrzucony; konto bez uprawnień nie zapisze pola.
- [ ] `curl -sI` na `/trips?country=Argentina`, `Chile`, `New%20Zealand` = 301 na stronę regionu z zachowanymi UTM-ami; `/trips?country=Norway` = 200; przy ukrytej stronie regionu 200.
- [ ] Kontury: plik podaje źródło; test sprawdza zamknięte linie, zasięg i to, że Nowa Zelandia ma co najmniej dwie części.
- [ ] Po migracji na prod SELECT pokazuje `true` tylko dla `iceland/trips` — wynik wklejony.
- [ ] tj obejrzał na żywym podglądzie `/trips` na komputerze i telefonie oraz przełącznik w panelu.
- [ ] CI na head obu PR-ów zielone (`check`, `knip`, `db`, `secrets`) — lista wklejona.

## Poza zakresem

- Treść stron `/patagonia` i `/new-zealand`, w tym dodawanie kart wyjazdów → tj w panelu.
- Podstrony `/patagonia/trips` i `/new-zealand/trips`.
- Karty Norwegii, Szwecji i Finlandii.
- Usuwanie starych szablonów ofert → FA-7.17.
- Włączenie Patagonii i Nowej Zelandii na produkcji → tj w panelu po wdrożeniu.

Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP

- Przed scaleniem PR z migracją: opis zmiany prostymi słowami i zgoda tj. `db push` na prod wyłącznie przez `deploy-db.yml` (`workflow_dispatch`, uruchamia tj); agent go nie uruchamia.
- Kolejność: migracja na prod i jej odczyt, dopiero potem PR z kodem (`docs/05-agent-operations.md` §3).
- **STOP, podgląd:** przed prośbą o review działający ekran na lokalnym serwerze, tj ogląda go i akceptuje.

## Weryfikacja

```
pnpm typecheck && pnpm lint && pnpm knip && pnpm test run && pnpm build
```

## Decyzje techniczne

- 2026-12-24 · Dwa PR-y, baza przed kodem · merge kodu od razu wdraża stronę, która czyta nową kolumnę · odrzucony jeden PR
- 2026-12-24 · Islandia włączona w migracji · bez tego znikłaby z `/trips` między wdrożeniem a ręcznym włączeniem · odrzucone ręczne włączanie
- 2026-12-24 · Commit `5231008d` (gałąź `feat/fa-7.19-trips-map-patagonia-nz`, tylko lokalnie) jako materiał, nie baza · szuka podstron, których nie ma, i nie ukrywa wyjazdów regionu · odrzucone dokończenie tamtej gałęzi

## Notatki z realizacji

- 2026-12-22, tj: Patagonia to region od ok. 38°S w dół, nie całe Argentyna i Chile. Islandia też przechodzi na przełącznik w panelu.
- 2026-12-24, tj: karta prowadzi na obecną stronę regionu; wyjazdy regionu znikają z listy i mapy, zostaje karta; obraz w „Jak to ma wyglądać” zatwierdzony.
- 2026-12-24, odczyt prod: 29 aktywnych ofert, w tym 8 z Argentyny i Chile oraz 9 z Nowej Zelandii. `/patagonia` ma 4 karty wyjazdów, `/new-zealand` 2. Podstron `/patagonia/trips` i `/new-zealand/trips` nie ma.
- 2026-12-24: wyjazdy Islandii są ukrywane po kolumnie `country`, nie po liście slugów — `NOT (country IN ('Iceland'))`, tak samo jak NZ i Patagonia. Stare `slugsCoveredBy` zastąpione przez `coveredCountries(cards)` z `TRIP_REGIONS`.
- 2026-12-25, tj: podgląd `/trips` i przełącznika w panelu zaakceptowany.
- Zadanie było wcześniej szkicem pod numerem FA-7.19; ten numer ma na `main` branding maili.

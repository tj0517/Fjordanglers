---
id: FA-7.05
title: Mapa wód — komponent `WaterMap` (MapLibre GL + MapTiler), GeoJSON z OSM, kolory i przewodnicy per woda, atrybucja; na day-trips i salmon-day
stage: 7
status: todo
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-web
branch: feat/fa-7.05-water-map
depends_on: [FA-7.04]
blocked_by_questions: []
touches_db: true
touches_prod: false
estimate_h: 8
owner: tj
---

# FA-7.05 — Mapa wód

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md` — konwencje kodu
- `docs/design/iceland-2026-12/PAGES.md` §„Mapa wód” + tabela „Wody / mapa” w „Edytowalności”
- `docs/design/iceland-2026-12/STYLE.md` §5 „Mapa wód”; `assets/map-daytrips.jpg`, `map-salmon.jpg` — podgląd docelowy (nie na produkcję)
- `docs/tasks/FA-7.01.md`, `FA-7.04.md` — model sekcji i miejsce mapy
- `src/components/offer/LocationMap.tsx`, `src/app/trips/exp-page-map-view.tsx` — obecne mapy (Leaflet); nie ruszasz ich
- tabela `waters` na prod — istnieje (wyprawy, `internal_notes`); **nie jest** tabelą wód z mapy
- `docs/04-open-questions.md` O-57 (rozstrzygnięte: MapLibre + MapTiler)

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Strony day-trips i salmon-day pokazują jasną mapę wód, na których łowią przewodnicy: każda rzeka i jezioro w swoim kolorze, litery przewodników przy nazwach, atrybucja OSM i podkładu. Dane wód (nazwa, typ, kolor, przewodnicy, na których stronach) są edytowalne w panelu; geometria pochodzi z OSM. Na start bez interakcji poza zoomem.

## Zakres
- [ ] Odczyt stanu: obecne mapy i zależności (`package.json`), tabela `waters` (`information_schema.columns` — wklej), czy klucz MapTiler istnieje w env (pytasz tj, nie czytasz `.env*`).
- [ ] **Decyzja przed kodem (pokaż tj):** gdzie żyje geometria — plik w repo (`data/iceland-waters.geojson`, PAGES §Mapa) czy upload w panelu (PAGES §Edytowalność); spec przeczy sobie, propozycja z kosztem obu dróg.
- [ ] Pobranie geometrii z OSM (Overpass) skryptem w repo, wynik zapisany; małe wody (Villingavatn, Hólaá) jako punkty. Kolory z PAGES.
- [ ] Model danych wód mapy (osobna tabela albo typ sekcji — wg decyzji wyżej; **nie** tabela `waters` wypraw) + edycja w panelu z FA-7.02.
- [ ] `WaterMap`: MapLibre GL, podkład MapTiler (styl jasny), ładowany tylko po stronie klienta, bez wpływu na LCP (lazy, poza pierwszym ekranem); atrybucja w rogu; zoom.
- [ ] Sekcja mapy na `/iceland/day-trips` (w „Your guides”) i dane dla salmon-day (FA-7.06 tylko ją wstawia).
- [ ] Brak klucza / błąd podkładu → sekcja pokazuje statyczny podgląd albo znika, strona działa.

## Gotowe, gdy
- [ ] Zrzut mapy na day-trips (desktop + mobile) obok `map-daytrips.jpg` — wklejony.
- [ ] Test/dowód: brak klucza MapTiler → strona 200, sekcja mapy nie wywala renderu (red proof).
- [ ] Atrybucja „© OpenStreetMap contributors” + podkład widoczna na zrzucie.
- [ ] Lighthouse/pomiar LCP day-trips przed i po — mapa nie pogarsza LCP o więcej niż 10% (wynik wklejony).
- [ ] Zmiana koloru/przewodników wody w panelu widoczna na mapie po rewalidacji — zrzut.
- [ ] CI na head PR zielone — lista wklejona.

## Poza zakresem
- Klik w wodę → karta przewodnika (później).
- Zamiana obecnych map Leaflet na MapLibre.
- Mapa na innych krajach.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Klucz MapTiler w env Vercel dodaje tj — agent nie zmienia zmiennych środowiskowych ani sekretów.
- Stan bazy ustalasz bieżącym odczytem, nigdy z pamięci, notatek ani pliku typów.
- Jeśli jest migracja: `db push` na prod wyłącznie przez `deploy-db.yml` (zatwierdza tj); kolejność migracja → kod.
- Nowa zależność (`maplibre-gl`): pokaż wersję i rozmiar paczki przed dodaniem.

## Weryfikacja
```
pnpm typecheck && pnpm lint && pnpm test
```

## Notatki z realizacji
- **2026-12-06, tj (/wf-plan „strony Islandii”):** O-57 → MapLibre GL + MapTiler (jak spec).

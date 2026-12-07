---
id: FA-7.05
title: Mapa wód — komponent `WaterMap` (MapLibre GL + MapTiler), GeoJSON z OSM, kolory i przewodnicy per woda, atrybucja; na day-trips i salmon-day
stage: 7
status: in_progress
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
- **2026-12-07, tj (prompt startowy FA-7.05):** podkład zmieniony — **samodzielnie hostowany plik Protomaps PMTiles zamiast MapTiler**; silnik zostaje MapLibre GL. Bez klucza API, bez zewnętrznego serwisu mapowego (płatni i kluczowani dostawcy poza zakresem). Podkład Esri z makiet (`map-daytrips.jpg`, `map-salmon.jpg`) **nie jest** stylem docelowym — makiety są wzorem tylko dla warstwy wód (kolory, litery przewodników, kropki, etykiety, podziałka). Styl podkładu wybiera tj z 2–3 jasnych motywów Protomaps (bramka STOP).
- **2026-12-07, tj — kryteria „Gotowe, gdy” zmienione:**
  - „brak klucza MapTiler” → **„podkład niedostępny”**: strona publiczna odpowiada 200, sekcja mapy nie psuje renderu; dowód na lokalnym publicznym URL (strona widoczna tylko w lokalnej bazie) + test renderu, z red proof. Klucza już nie ma, a ukryta strona daje 404.
  - „LCP ±10%” → **dowód strukturalny**: log sieci pierwszego wczytania bez przewijania nie zawiera kodu mapy ani pliku podkładu, a największy element pierwszego ekranu jest ten sam przed i po (oba wyniki wklejone). Progu czasowego nie da się tu wiarygodnie zmierzyć.
  - **nowe:** brak zewnętrznego hosta map — log sieci pełnego wczytania mapy pokazuje podkład, fonty i sprite’y wyłącznie z naszego originu lub storage.
  - **nowe (w zakresie):** „Your guides” bierze wody przewodnika z listy wód mapy; pole przejściowe `waters` znika ze schematu, panelu i renderera; `grep` w `src/` nic nie zwraca. Usunięcie wartości z zapisanych danych sekcji na prod — po bramce STOP z mapowaniem.
  - jeśli powstaje tabela: RLS w tej samej migracji + wklejona odmowa zapisu anonimowego i odczytu niepublicznej wody.
  - CI na head PR (`check`, `knip`, `db`, `secrets`) — lista wklejona.
- **2026-12-07, tj — zależności (bramka STOP):**
  1. MapLibre: **A — `maplibre-gl` 6.21.0**, pod warunkiem: zanim cokolwiek zostanie na nim zbudowane, dowód, że osobny plik workera przeżywa produkcyjny bundler — minimalna strona z pustą mapą (bez podkładu), `pnpm build` przy zatrzymanym stacku, `next start`, zrzut z narysowanym canvasem + konsola bez błędów workera (oba wklejone). Porażka → STOP i błąd dla tj; **bez samodzielnego przejścia na 5.x**. Strona testowa usunięta przed PR.
  2. Styl podkładu: **A — `@protomaps/basemaps` tylko jako devDependency**, używany przez skrypt w repo, który zapisuje commitowany plik stylu; odwiedzający nigdy nie pobierają tej paczki. Wersje przypięte dokładnie (`maplibre-gl`, `pmtiles`, `@protomaps/basemaps`), lockfile w commicie.
  - `pmtiles` 4.5.0 zatwierdzony (potrzebny, chyba że bramka hostingu to zmieni).
- **2026-12-07 — dowód workera (warunek decyzji 1): zaliczony.** `pnpm build` przy zatrzymanym stacku (exit 0, osobny plik `.next/static/media/maplibre-gl-worker.8c0a2951.mjs`), `next start`, strona testowa z GeoJSON: status „idle, source loaded (maplibre 6.21.0)”, canvas 800×450, bez błędów workera w konsoli. Zrzut `.playwright-mcp/fa-7.05-worker-probe.png`. Strona testowa poza gitem, usuwana przed PR.
- **2026-12-07, tj — hosting podkładu:** najpierw jedno żądanie Range na istniejący plik statyczny prod (jedyne dozwolone): `curl -s -D - -o /dev/null -H "Range: bytes=0-127" https://fjordanglers.com/favicon.ico` → **`HTTP/2 307`**, `location: https://www.fjordanglers.com/favicon.ico`, brak `Content-Range` i `Content-Length` (domena główna przekierowuje na www; przekierowania nie śledzono — zgoda obejmowała jedno żądanie). Wg reguły tj „cokolwiek poza 206 → C”: **opcja C — nowy publiczny bucket `basemap`** z własną listą MIME i limitem rozmiaru, **max zoom 12**; migracja bucketu przez `deploy-db.yml` (uruchamia tj); agent pisze skrypt uploadu, który tj uruchamia na prod — agent nigdy nie wgrywa na prod. Przed restartem lokalnego stacku z `storage-api` do dowodów — STOP i pytanie do tj. Przed ponownym zatrzymaniem kontenerów innych projektów — sprawdzić, czy żadna inna sesja agenta na nich nie pracuje; jeśli tak, STOP.
- **2026-12-07 — wycinek podkładu (dane do bucketu):** CLI go-pmtiles v1.31.2 (sha256 `3ed7dbf4ec2e6dfe5e25b6f70d1ffc932729f93c86db353bf514dd71010a312f`, zgodne z digestem wydania); źródło `https://build.protomaps.com/20261207.pmtiles` (tiles 4.15.2, md5 `pBanmcOBbMYq9JMacLbong==`, b3sum `199a94e929e1c6dd9c9471094094a19dc77a2118d3d8469b9cf40f35551901ca` — planety nie da się przeliczyć, extract czyta tylko zakresy); `pmtiles extract … --bbox=-22.4,63.55,-19.2,64.55 --maxzoom=12` → 10 847 265 B, sha256 `651ec6884439d91f04f30d8385c8adc4efda97a2bbbc6a0e941d3d271ebaa5dd`, `pmtiles verify` OK. Fonty (Noto Sans Regular/Medium/Italic, zakresy 0-255, 256-511, 8192-8447; 805 565 B) i sprite’y z `protomaps/basemaps-assets` @ `028c18f713baecad011301ff7a69acc39bcc2ae7`; sumy sha256 w `.fa-proofs/FA-7.05/basemap/assets.sha256`.
- **2026-12-07, tj — bramka hostingu: wynik 307 był NIEROZSTRZYGAJĄCY, bramka ponownie otwarta przez tj.** `HTTP/2 307` z `location: https://www.fjordanglers.com/favicon.ico` to przekierowanie domeny głównej na www — żądanie nie dotarło do pliku i nic nie mówi o obsłudze Range. Reguła „cokolwiek poza 206 → C” nie przewidywała przekierowania; C zostało wybrane na pustym wyniku i **nie obowiązuje**. `public/map-probe/` służy wyłącznie lokalnym zrzutom i niczego nie przesądza.
- **2026-12-07, tj — kontenery przy krokach przeglądarki:** wariant **A z kontrolą dysku** — na czas kroku przeglądarki zatrzymany tylko stack Seaclouds (bez sesji agenta), potem od razu uruchomiony ponownie; hydra-arms (otwarta sesja) zostaje. Przed krokiem przeglądarki `df -h` na root WSL i na montowaniu Windows C: (wklejone). Wcześniejsze padnięcia WSL to pełny dysk C: (EROFS), nie RAM. C: poniżej ~5 GB wolnego → STOP i zgłoszenie, bez samodzielnego sprzątania.
- **2026-12-07, tj — awaryjne źródło geometrii:** jeśli Overpass nadal leży po ostatniej próbie — **bez Nominatim i bez głównego API OSM**; zamiast tego wycinek Geofabrik Iceland: `iceland-latest.osm.pbf` z download.geofabrik.de, sprawdzony z opublikowanym md5, data i suma zapisane; wody wyciągane lokalnie osmium (przypięta wersja) **po id OSM** (po ich ustaleniu), nie po samej nazwie; `.pbf` i osmium poza repo; commit tylko skryptu i wynikowego GeoJSON, z datą źródła i sumą w nagłówku skryptu. Zmiana źródła Overpass → Geofabrik zapisywana tu z powodem. W raporcie lista id OSM dla każdej wody (kontrola, czy to nie imiennik).
- **2026-12-07 — źródło geometrii zmienione: Overpass → Geofabrik** (reguła tj z tego dnia). Overpass (`overpass-api.de`) był przeciążony przez cały dzień (`502 … at capacity`); mirrory `overpass.kumi.systems` i `overpass.private.coffee` zwracały `runtime error: open64 … osm3s_osm_base`. Overpass odpowiedział tylko na zapytanie identyfikujące (osm_base `2026-12-07T13:22:01Z` i `13:24:09Z`); zapytanie o geometrię po id padło 4× po backoffie. Geometria z `https://download.geofabrik.de/europe/iceland/iceland-261206.osm.pbf` (`latest` przekierowuje na ten plik), md5 `10b58da3c1009b525068f1fc00d1fcb9` = opublikowane, sha256 `6e8aec499a444cedefa2cbe4e12b70b676917f63b95bad1752d5ebcd6691f146`, 65 023 568 B, replikacja `2026-12-06T21:21:20Z`; odczyt pyosmium 4.3.2 (libosmium 2.23.1) z koła PyPI sprawdzonego sha256 `97e6f185…be06d3` (brak pip/venv na maszynie — koło rozpakowane do scratchpada). Skrypt `scripts/map/extract-iceland-waters.py` wybiera wody **po id OSM** i sprawdza nazwę + wikidata: Þingvallavatn relation 37637 (Q335432), Villingavatn way 28694529 (kropka), Sog relation 9540496 (Q1066192), Hólaá way 193810798 (kropka), Minnivallalækur way 140114735, Ytri-Rangá relation 10221487 (Q1790505), Eystri-Rangá relation 13302742. Wszystkie w bbox podkładu.
- **2026-12-07 — druga próba Range (jedyne dozwolone żądanie, zgoda tj):** `curl -s -D - -o /dev/null -H "Range: bytes=0-127" https://www.fjordanglers.com/favicon.ico` → **`HTTP/2 404`**, `content-type: text/html; charset=utf-8`, `x-vercel-cache: STALE`, brak `Content-Range`, brak `Content-Length` (plik `/favicon.ico` nie istnieje pod www). Wg reguły tj („cokolwiek innego → STOP, nie decydować”) **hosting nierozstrzygnięty — decyzja u tj**. Kontenery przy krokach przeglądarki (tj): **A — nic nie zatrzymywać**, oba inne stacki działają; padnięcie `next dev`/Chromium → STOP, bez zatrzymywania stacków. Incydent Seaclouds odnotowany przez tj, bez dalszych działań; reguła: najpierw sesje (osobno), działanie dopiero na wyniku.

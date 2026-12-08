---
id: FA-7.05
title: Mapa wód — `WaterMap` (MapLibre GL + własny podkład Protomaps), katalog wód Islandii z OSM wybierany w panelu, jeden kolor (pomarańcz), znaczniki i karty wód; atrybucja; na day-trips i salmon-day + wybór zdjęć z Storage w panelu („Choose from storage”)
stage: 7
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-web
branch: feat/fa-7.05-water-map
pr: https://github.com/tj0517/Fjordanglers/pull/231
depends_on: [FA-7.04]
blocked_by_questions: []
touches_db: true
touches_prod: false
estimate_h: 16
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
Strony day-trips i salmon-day pokazują jasną mapę wód, na których łowią przewodnicy: każde jezioro i rzeka jako cała woda (obszar), wszystkie w jednym pomarańczu marki, ze znacznikiem; klik w znacznik przewija do karty wody pod mapą (nazwa, krótki opis, zdjęcia, przewodnicy). Wody wybiera admin w panelu z katalogu nazwanych jezior i rzek Islandii (geometria z OSM); opis i zdjęcia edytowalne w panelu. Podkład samodzielnie hostowany (Protomaps), bez klucza i zewnętrznego serwisu. Każde pole zdjęcia w panelu stron dostaje „Choose from storage” obok uploadu.

## Zakres
- [x] Odczyt stanu: zależności map (`package.json`), tabela `waters` wypraw (`information_schema.columns`), bucket `landing`, przejściowe pole `waters` w `guide_portraits` (wartości z prod).
- [x] Zależności (STOP): `maplibre-gl` 6.21.0 + dowód workera w buildzie produkcyjnym, `pmtiles` 4.5.0, `@protomaps/basemaps` 5.7.2 (dev).
- [x] Wycinek podkładu PMTiles przypiętym CLI z sumą kontrolną.
- [x] Hosting podkładu (STOP): **A — pliki statyczne `public/map/`, z10** (Range 206 na pliku statycznym www).
- [ ] Styl podkładu (STOP): Protomaps `light`, bez etykiet poza nazwami Reykjavíku i większych miejscowości (próg do pokazania); bez etykiet dróg, wód, POI; bez etykiety Reykjavíku pod naszym znacznikiem — zrzut przed budową.
- [ ] Katalog wód Islandii z wycinka Geofabrik (po id OSM, nazwa, geometria): najpierw pomiar (liczba i rozmiar jezior, rzek, strumieni); strumienie tylko przy rozsądnym rozmiarze — Minnivallalækur (strumień) musi być wybieralny. Geometria: jezioro = obszar; rzeka = obszar wody/riverbank z OSM, jeśli jest, inaczej linia rysowana szerokim półprzezroczystym pasem.
- [ ] **STOP — decyzja przed kodem:** model danych katalogu i wybranych wód (tabele, RLS, jak wybór startowy trafia na prod), gdzie żyje katalog (baza czy plik) z pomiarami, odpowiedzi do wyboru zdjęć (niżej).
- [ ] Panel: wyszukiwanie wody w katalogu po nazwie, dodawanie/usuwanie wód per strona; opis i zdjęcia wody; zapis z `requireAdmin()` i audytem jak w FA-7.02.
- [ ] `WaterMap`: MapLibre GL, wybrany styl, tylko po stronie klienta i leniwie, poza pierwszym ekranem; wszystkie wody w jednym pomarańczu (CTA z STYLE.md); znacznik przy każdej wodzie, klik → karta wody w widoku; atrybucja w rogu; zoom.
- [ ] Karty wód pod mapą: nazwa, krótki opis, zdjęcia, przewodnicy, którzy na niej łowią.
- [ ] Sekcja mapy na `/iceland/day-trips` (w „Your guides”) i dane dla salmon-day (FA-7.06 tylko ją wstawia).
- [ ] „Your guides” bierze wody przewodnika z listy wód; przejściowe pole `waters` usunięte ze schematu, panelu i renderera (STOP przed usunięciem wartości z prod — mapowanie).
- [ ] Podkład niedostępny → strona działa (wariant po STOP).
- [ ] **Wybór zdjęć z Storage:** każde pole zdjęcia w panelu stron (wszystkie strony) dostaje „Choose from storage” obok uploadu — przeglądanie i wybór zdjęć już w Supabase Storage, bez uploadu z komputera. **STOP przed kodem:** lista bucketów na prod (publiczny/prywatny, liczba plików, co zawierają — same liczby), które buckety pokazuje wybór, co się dzieje przy zdjęciu z prywatnego bucketu (kopia do `landing`? odmowa?), jak listowanie jest ograniczone do adminów po stronie serwera.

## Gotowe, gdy
- [ ] Zrzut mapy na day-trips (desktop + mobile) obok `map-daytrips.jpg` — porównanie tylko warstwy wód (znaczniki, etykiety, podziałka); podkład i kolory różnią się z decyzji tj.
- [ ] Podkład niedostępny → strona publiczna 200, sekcja mapy nie psuje renderu; dowód na lokalnym publicznym URL + test renderu, z red proof.
- [ ] Atrybucja „© OpenStreetMap contributors” (+ Protomaps) widoczna na zrzucie.
- [ ] Mapa nie dotyka pierwszego ekranu: log sieci pierwszego wczytania bez przewijania bez kodu mapy i pliku podkładu; największy element pierwszego ekranu ten sam przed i po (oba wyniki wklejone).
- [ ] Brak zewnętrznego hosta map: log sieci pełnego wczytania mapy — podkład, fonty, sprite’y tylko z naszego originu.
- [ ] Admin dodaje wodę z katalogu do day-trips i usuwa inną w panelu; mapa i karty zmieniają się po zapisie — zrzuty przed/po.
- [ ] Każda woda w jednym pomarańczu; jezioro jako obszar, rzeka tylko-linia jako szeroki pas — zrzut.
- [ ] Klik w znacznik wody przenosi jej kartę do widoku — zrzut albo krótkie nagranie.
- [ ] Wybór zdjęć: admin wybiera istniejące zdjęcie i pokazuje się ono na stronie; żądanie listowania Storage od nie-admina odrzucone (red proof wklejony); zdjęcie z prywatnego bucketu zachowuje się wg decyzji tj ze STOP.
- [ ] Portrety przewodników pokazują wody z listy wód; `grep` przejściowego pola w `src/` nic nie zwraca.
- [ ] Jeśli powstaje tabela: RLS w tej samej migracji + wklejona odmowa zapisu anonimowego i odczytu niepublicznej wody.
- [ ] Po wdrożeniu: Range na prawdziwym pliku `.pmtiles` na prod (follow-up dla tj).
- [ ] CI na head PR zielone (`check`, `knip`, `db`, `secrets`) — lista wklejona.

## Poza zakresem
- Zamiana obecnych map Leaflet na MapLibre.
- Mapa na innych krajach.
- Budowa `/iceland/salmon-day` (FA-7.06).
- Włączanie stron na prod, wgrywanie zdjęć, ceny i oferty w panelu (tj).
- Płatni lub kluczowani dostawcy map.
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
- **2026-12-07 — hosting rozstrzygnięty:** `curl -s -D - -o /dev/null -H "Range: bytes=0-127" https://www.fjordanglers.com/brand/og-default.png` → **`HTTP/2 206`**, `content-range: bytes 0-127/28957`, `content-length: 128`, `x-matched-path: /brand/og-default.png` → wg reguły tj **opcja A: pliki statyczne `public/map/`, max zoom 10**. Fallback „podkład niedostępny” obowiązkowy; po wdrożeniu sprawdzić Range na prawdziwym `.pmtiles` (follow-up tj). Bucket `basemap` (opcja C) nie powstaje.
- **2026-12-07, tj — zmiana zakresu:**
  1. Hosting jak wyżej.
  2. Motyw: Protomaps **`light`** (kolorowy), etykiety podkładu usunięte poza nazwami Reykjavíku i większych miejscowości (np. Selfoss, Hveragerði, Hella — próg wybiera agent i pokazuje); bez etykiet dróg, wód i POI; bez etykiety Reykjavíku pod naszym znacznikiem. Zrzut przed budową.
  3. Wody wybiera admin w panelu — **bez zaszytych siedmiu wód**. Katalog nazwanych jezior i rzek Islandii z wycinka Geofabrik (po id OSM, z nazwą i geometrią); panel: wyszukiwanie po nazwie, dodawanie/usuwanie wód per strona. Najpierw pomiar katalogu (liczba i rozmiar: jeziora, rzeki, strumienie); strumienie tylko przy rozsądnym rozmiarze — Minnivallalækur (strumień) musi być wybieralny.
  4. **Jeden kolor:** każda woda w pomarańczu marki (CTA z STYLE.md). Kolor per woda znika z modelu i panelu; kolory z PAGES nie obowiązują.
  5. **Cała woda, nie linia:** jeziora jako wypełnione obszary; rzeki jako obszar wody/riverbank z OSM, gdzie istnieje; gdzie jest tylko linia — szeroki półprzezroczysty pomarańczowy pas. Każda woda ma ikonę/znacznik; klik przewija do karty wody (albo ją otwiera).
  6. **Karty wód pod mapą (w tym zadaniu):** nazwa, krótki opis, zdjęcia, przewodnicy łowiący na wodzie. Opis i zdjęcia edytowane w panelu.
  7. **Wybór zdjęć (w tym zadaniu):** każde pole zdjęcia w panelu stron (wszystkie strony) dostaje „Choose from storage” obok uploadu — przeglądanie i wybór zdjęć już w Supabase Storage, bez uploadu z komputera. STOP przed kodem (buckety, zakres, prywatne zdjęcia, autoryzacja listowania).
  - Następna bramka (zastępuje bramkę geometrii/modelu): model katalogu i wybranych wód (tabele, RLS, droga wyboru startowego na prod), miejsce katalogu (baza czy plik) z pomiarami, odpowiedzi do wyboru zdjęć.
  - Nowe kryteria dopisane do „Gotowe, gdy”; „zmiana koloru wody w panelu” zastąpiona dodaniem/usunięciem wody; „Klik w wodę → karta przewodnika” usunięte z „Poza zakresem”.
- **2026-12-07, tj — decyzje bramki modelu:**
  - **D1: B** — katalog jako plik w repo, uproszczenie ~30 m, czytany wyłącznie przez akcje serwerowe admina po `requireAdmin()`; dodanie wody kopiuje jej geometrię do bazy. Strumienie w katalogu. Wyniki wyszukiwania pokazują najbliższą miejscowość i mały podgląd (183 powtórzone nazwy jezior). Pomiar (cała Islandia, nazwane): jeziora 1 636 (1,16 MB), rzeki 1 480 (1,65 MB), strumienie 1 422 (0,85 MB), obszary rzek 7 nazwanych + 415 bez nazwy (0,99 MB); razem ~4,7 MB, gzip ~1,25 MB. Minnivallalækur w OSM to `waterway=river` (way 140114735).
  - **D2: A** — dwie tabele `map_waters`, `map_water_pages`; RLS i `audit_log` jak zaproponowano (publiczny odczyt tylko wód przypiętych do widocznej strony; zapis wyłącznie service role po `requireAdmin()`).
  - **D3: A** — migracja danych z 7 wodami i geometrią, przypiętymi do day-trips, opisy puste, nazwa wyświetlana „West Rangá” dla Ytri-Rangá na day-trips. **Przypisania przewodników bez zgadywania:** tylko to, co mówi prod — przejściowa linia wód przewodnika `0d9721e8…` wymienia pięć wód, więc ten przewodnik dostaje te pięć; pozostałe przypisania puste (ustawia tj w panelu); Hólaá bez przewodnika. To rozstrzyga też bramkę pola przejściowego: przeniesienie pokazane w raporcie, potem pole usunięte.
  - **D4:** jak zaproponowano — allowlista w kodzie (`landing`, `landscapes`, `guide-photos`, `Blog`); wybór = kopia do `landing` sprawdzona jego limitami; buckety niepubliczne odrzucane nawet z allowlisty; `requireAdmin()` przed service role; red proof jako `angler@seed.test`.
  - **Polityki odczytu Storage: (b)** — usunięcie pięciu polityk „public read” SELECT na `storage.objects` w migracji tego zadania. Warunek (w Supabase usunięcie/nadpisanie obiektu przez zalogowanego użytkownika wymaga też SELECT, a prod ma polityki owner update/delete dla `guide-photos` i „guides delete offer photos”): (1) grep całego repo (src/, kod aplikacji przewodnika, skrypty) po klienckich `.remove/.update/.move/.copy/upload z upsert:true` na `guide-photos`, `offer-photos`, `videos` — wynik wklejony; (2) lokalnie po migracji: jako przewodnik z seeda upload do `guide-photos` i `offer-photos`, potem usunięcie i (dla `guide-photos`) nadpisanie przez klienta przeglądarki jak w aplikacji; wyniki + sprawdzenie w `storage.objects`, że plik naprawdę zniknął („sukces” bez usunięcia = porażka); (3) jeśli coś się psuje — STOP, bez samodzielnego dodawania polityk zastępczych; (4) listowanie jako anon i `angler@seed.test` odrzucone (red proof), plik publiczny nadal ładuje się z URL.
  - **Kolor:** `#E67E50` (akcent) dla każdej wody. Pas rzeki dostrojony (krycie albo cienka pełna linia pod spodem), żeby nie brązowiał na podkładzie — pokazany na następnym zrzucie.
  - **STYLE.md:** linia o kolorach map zaktualizowana w tym PR (jeden pomarańcz dla wszystkich wód).
  - **estimate_h: 16** (w INDEX nie ma kolumny szacunku — zmienione tylko w pliku zadania).
  - Dalej: bramka STOP wariantu „podkład niedostępny”, potem budowa.
- **2026-12-07, tj — podkład niedostępny: B.** Awaria podkładu (Range, fonty, sprite’y, styl) → zostają nasze wody, znaczniki, etykiety i znacznik Reykjavíku na jednolitym jasnym tle z atrybucją OSM; mapa nie może działać w ogóle (brak WebGL, błąd ładowania chunka) → obszar mapy ukryty, karty zostają (A). **Dodatkowo:** każda awaria raportowana raz na wyświetlenie strony do Sentry przez istniejącą konfigurację klienta (`sentry.client.config.ts`), z rodzajem awarii (`basemap` / `webgl` / `chunk`), bez danych osobowych; dowód lokalnie na zablokowanym `.pmtiles` — wklejony przechwycony payload zdarzenia (Sentry w trybie debug / testowy transport, bez prawdziwego DSN). Plan dowodu jak zaproponowano + to zdarzenie. Wynik warunku 1 (grep Storage) przyjęty. Budowa w kolejności: migracja → kontrole polityk Storage (STOP przy awarii) → katalog i panel → `WaterMap` i karty → wybór zdjęć.
- **2026-12-07, tj — trzy decyzje po kroku 1 (migracja):**
  1. **Eystri-Rangá:** wiersz zostaje w `map_waters`, ale **nie** jest przypięty do day-trips (makieta day-trips ma sześć wód; Eystri należy do mapy łososiowej). FA-7.06 przypina go do salmon-day. Migracja `20261207010000` poprawiona przed PR (sześć powiązań, pozycje 0–5); seed nie zależy od tego powiązania.
  2. **Storage lokalnie: A** — stos FA uruchomiony ponownie **z** `storage-api` na resztę tego zadania (tymczasowa lista `-x studio,imgproxy,mailpit,logflare,vector,edge-runtime,realtime,postgres-meta` — opisana w raporcie, **nie** w `05-agent-operations.md`); na koniec powrót do listy lean i wklejony `docker ps`.
  3. **Kolejność bez zmian:** najpierw kontrole polityk Storage (krok 2) — wklejone; STOP tylko gdy coś się zepsuje; jeśli wszystko przejdzie, kroki 3–5 bez czekania na tj.
- **2026-12-07 — krok 2 (polityki Storage), wynik i decyzja tj: A.** Lokalnie, po migracji, przez `supabase-js` storage jak komponenty panelu (konto `guide-proof@seed.test` z rolą `guide` powiązane z Jon Seed; lokalny bucket `offer-photos` publiczny jak na prod — oba usunięte przez `db reset`):
  - **Po usunięciu polityk** (`.fa-proofs/FA-7.05/storage-policy-proof.txt`): upload `upsert:false` jako przewodnik i admin (ścieżka `ImageUpload`) — ok, publiczny URL 200, ten sam sha; **nadpisanie** w `guide-photos` (`upload upsert:true` i `update()`) — `ERROR new row violates row-level security policy`; **usunięcie** w `guide-photos` i `offer-photos` — `ok, deleted 0`, obiekt dalej w `storage.objects`; listowanie anon i `angler@seed.test` — 0 wpisów we wszystkich czterech miejscach, service role (kontrola) — 1/2/1/1.
  - **Kontrola z przywróconymi pięcioma oryginałami** (tylko lokalnie, potem `db reset`; `storage-policy-control-with-old-policies.txt`): wszystko przechodzi — nadpisanie podaje nowe bajty, `deleted 1`, obiektu nie ma; anon i angler listują 3 + 1 pliki (czerwony dowód dla listowania). Przyczyną jest więc usunięcie polityk.
  - Service role po usunięciu: upload, `move` (jak `migrateGuidePhotos`), `remove` — ok, 0 obiektów zostało (`storage-service-role-after.txt`). Grep (`src/`, `scripts/`, `supabase/functions/`, z łamaniem linii): jedyny `move`/`remove` to service-role `move` w `src/actions/guide-photos.ts:79` po `requireAdmin()`.
  - **Decyzja tj: A** — usunięcie zostaje. Bez publicznych polityk SELECT polityki owner update/delete na `guide-photos` i `offer-photos` nie działają dla zalogowanych: nadpisanie kończy się błędem RLS, usunięcie zwraca sukces i nic nie usuwa. Każde przyszłe nadpisanie lub usunięcie — przez server action po sprawdzeniu roli, service role. Zapisane w komentarzu migracji i w `deferred-tasks.md`; trafia do raportu PR. Dalej kroki 3–5.
- **2026-12-08, tj — dwie decyzje przed PR:**
  1. **Sentry: B — poza tym PR.** Odkrycie z dowodów: przeglądarkowy Sentry nie startuje na całej stronie (Next 16 buduje Turbopackiem, który nie ładuje `sentry.client.config.ts`; w buildzie produkcyjnym 0 chunków z inicjalizacją, w przeglądarce brak klienta). Raportowanie awarii mapy jest poprawne — pod `next dev --webpack` zablokowany `.pmtiles` wysłał dokładnie jedno zdarzenie `Water map failure: basemap` z tagami `feature: water-map`, `failure: basemap` — ale na produkcji nic nie wysyła, dopóki poprawka nie wejdzie. Wiersz w `deferred-tasks.md` (przeniesienie do `instrumentation-client.ts`, sprawdzenie `tracesSampleRate` / limitu). Raport PR mówi to wprost.
  2. **Migracje przejrzane i przyjęte bez zmian:** `20261207000000_add_map_waters.sql`, `20261207010000_fa_705_day_trips_waters.sql`.
  - Dalej: PR do `main`, `status: review`. Przed merge tj uruchamia `deploy-db.yml` (PR ma migracje — bez tego nie mergować); po wdrożeniu sprawdzić Range na prawdziwym `.pmtiles`; przewodników do wód przypisuje tj w panelu.
- **2026-12-08, tj — przyjęte i zamknięte:** accepted by tj 2026-12-08 after review of PR #231 — CI green on `8cde7b2` (check, knip, db, secrets); UI screenshots viewed by tj. Open follow-ups for tj: run `deploy-db.yml` (both migrations) before merge; verify Range on the real `.pmtiles` after deploy; assign guides to waters in the panel. Deferred: browser Sentry (site-wide), owner storage policies inert, split rivers in catalog, unused MapLibre dev worker.

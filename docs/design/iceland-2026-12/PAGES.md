# Strony Islandii — specyfikacja do wdrożenia (6.12.2026)

Cztery strony. Dokładne teksty, układ i style są w makietach `mockups/*.html` — traktuj je jako źródło prawdy dla copy i kolejności sekcji, a styl buduj z komponentów opisanych w `STYLE.md` (nie kopiuj inline-styli 1:1).

## Zasady, których nie wolno złamać

1. **FA nie jest organizatorem.** Każda gotowa oferta i przykładowy plan jest pokazany jako oferta konkretnego przewodnika („Planned by …”, „Each trip is offered and run by the guide who plans it…”). Nocleg = część planu przewodnika, cena widoczna w jego ofercie. Żadnego „pakietu FA” z usługami różnych dostawców.
2. **Nie pokazujemy dostępności.** FA nie zna wolnych terminów ani rodów na beatach — kalendarz pokazuje sezon, cena jest „from”.
3. **Same imiona przewodników**, bez nazwisk.
4. **Bez budżetu w formularzu multi-day.**
5. Depozyt dopiero po potwierdzeniu terminu przez przewodnika — tak też w copy („Deposit once confirmed”).

## Edytowalność w panelu admina (wymóg)

**Nic z treści nie jest na sztywno w kodzie.** Teksty, zdjęcia, ceny, listy, kolejność elementów i dane sezonów edytuje się w panelu admina. W kodzie zostają tylko: układ komponentów, style, formularze (pola i logika wysyłki), routing.

Model danych (propozycja — dopasuj do obecnego schematu Supabase):

| Dane | Gdzie | Pola (edytowalne) |
|---|---|---|
| **Strona** (`landing_pages`) | 1 rekord na URL | slug, SEO title/description, H1, opis hero, galeria hero (lista zdjęć + kolejność), CTA (tekst, link), widoczność |
| **Sekcje strony** (`landing_sections`) | lista na stronę | typ sekcji (z listy komponentów), kolejność, włącz/wyłącz, eyebrow, H2, podtytuł, treść (rich text), zdjęcie(a), lista elementów (JSON: tytuł, opis, ikona, tag, link, cena) |
| **Przewodnicy** | istniejąca tabela `guides` + `guide_photos` | strony tylko **wskazują** przewodników (lista id + kolejność); imię, zdjęcie, baza, wody pobierane z profilu przewodnika |
| **Wody / mapa** (`waters`) | lista | nazwa, typ (rzeka/jezioro), kolor, przypisani przewodnicy, krótki opis, zdjęcie, GeoJSON (upload pliku), na których stronach widoczna |
| **Gatunki i sezony** (`species_seasons`) | lista | gatunek, zdjęcie, status per miesiąc (best/good/off), krótki opis per miesiąc |
| **Tygodnie łososia** | lista | tydzień, cena „from”, notatka |
| **Przykładowe plany** (`sample_plans`) | lista | przewodnik (relacja), typ (Lodge/Mixed/Salmon), tytuł, zdjęcie, dni, noce, wiersze planu (Base/Food/Fishing…), cena from, widoczność, kolejność |
| **Typy noclegu** | elementy sekcji „Where you stay” | tytuł, opis, zdjęcie sekcji, treść pływającej karty |
| **FAQ** | lista per strona | pytanie, odpowiedź, kolejność |
| **Opinie** | lista (lub import z Trustpilot) | treść, imię, kraj, ocena, na których stronach |
| **Artykuły („From the journal”)** | istniejący blog | wybór: automatycznie po tagu „Iceland” albo ręcznie wskazane artykuły |
| **Ceny** | pola w sekcjach / planach | zawsze edytowalne, nigdy w kodzie |

Zasady:
- **Zdjęcia: każde zdjęcie na tych stronach (galeria hero, karty tripów, gatunki, rzeki, plany, noclegi, tła sekcji, mapa statyczna) ma swoje pole w `/admin` z przyciskiem „Podmień”** — upload do Supabase Storage (np. bucket `landing`), pole `alt` i punkt kadrowania (object-position). Żadne zdjęcie nie jest importowane w kodzie ani trzymane w `public/`.
- Pliki z `assets/` służą wyłącznie jako dane startowe (seed) wgrane do Storage przy pierwszym wdrożeniu; zdjęcia `PLACEHOLDER-*` wymienia się potem w `/admin`.
- Każda sekcja ma przełącznik „pokaż/ukryj” i da się zmienić kolejność sekcji na stronie.
- Wariant ramki 3D / tło sekcji (krem / ziarno / pomarańczowy pasek) to **wybór z listy** w panelu, nie dowolny CSS.
- Zaślepki z makiety (`[PRICE]` itp.) to po prostu puste pola w panelu — strona nie renderuje pustego elementu zamiast pokazywać zaślepkę.
- Te same komponenty sekcji mają być reużywalne na innych krajach (Norwegia, NZ, Patagonia) — strona = lista sekcji z panelu.

## Routing

| URL | Strona | Ruch |
|---|---|---|
| `/iceland/trips` | strona zbiorcza „Fly fishing in Iceland with local guides” | ogólne frazy, SEO |
| `/iceland/day-trips` | Day trips from Reykjavík | frazy „day trip / Reykjavík” |
| `/iceland/salmon-day` | A Day on Iceland's Best Salmon Rivers | frazy łososiowe, Ytri Rangá |
| `/iceland/multi-day` | Multi-day fishing trips in Iceland | frazy „week / lodge / multi-day” |

Szablon „islandzki” (day-trips, salmon-day) = szablon strony oferty V2 (galeria na górze, sidebar z ceną i CTA) + sekcja przewodników + mapa wód.

## 1. `/iceland/trips` — strona zbiorcza

1. Hero (zdjęcie, H1, CTA).
2. **Choose your trip** — 3 karty tripów (Day trips / Salmon day / Multi-day), styl kart tripów, pełna szerokość.
3. **Not sure which trip?** — blok z ziarnem: „Let a local guide pick the trip for you”, przycisk „Get my suggestion” (`.b3d-cr`), 3 korzyści z ikonami → otwiera krótki formularz (4 pytania).
4. **When are you coming?** — wybór miesiąca + 4 kafelki gatunków (dane sezonów w JSON/CMS, nie w kodzie komponentu).
5. **Independent local guides** — blok z ziarnem, 4 portrety.
6. **What anglers said** — opinia (Trustpilot).
7. **From inquiry to the water** — 3 karty kroków `.b3d` z etykietami czasu.
8. **FAQ** (ziarno, każde pytanie osobno).
9. Pasek CTA „Still not sure which trip fits?” (`.b3d`).
10. **From the journal** — karty bloga (na razie 1 prawdziwy artykuł o Islandii, reszta po publikacji).

## 2. `/iceland/day-trips`

Hero V2 (← Iceland, breadcrumb, H1, opis, galeria 1+4, „Show all photos”) → sidebar z ceną/CTA. Sekcje w kolejności z makiety:
What kind of day? (3 karty: Classic, Big fish, Premium salmon → link do salmon-day) · At a glance · About this trip · **Your guides** (ziarno, portrety 2×2) + **mapa wód** · The day · What to bring · Included / Not included · How booking works (karty `.b3d` 2×2) · Price · Reviews · Where it is, and when (3 karty info + wybór miesiąca) · FAQ · Send your inquiry · Want more than one day? (karty tripów).

„What you fish for” — 4 jasne karty gatunków ze zdjęciem, `.b3d`, siatka 2×2.

## 3. `/iceland/salmon-day`

Hero V2 (galeria: łosoś, troć, potokowiec, rzeka, Brynjar z łososiem) → Rivers and where they are (3 karty rzek w rzędzie + mapa: Ytri Rangá, Eystri Rangá, trzecia rzeka) · The salmon season (kalendarz tygodni z ceną „from” zależną od tygodnia — bez dostępności) · At a glance · Your guide (jedna karta) · The day · What to bring · Included / Not included (dwie jasne karty) · Price · How booking works (2×2) · Reviews · FAQ · Check your dates · More than one day? (2 karty tripów).

**Uwaga merytoryczna:** Ytri Rangá = West Rangá (ta sama rzeka). Druga rzeka to Eystri Rangá (East Rangá) — potwierdzić z przewodnikiem.

## 4. `/iceland/multi-day`

Hero V2 (CTA „Plan your trip” `.b3d` + „Book a call”) → One guide, start to finish (3 karty z ikonami) · **Trips from this season** — slider przykładowych planów: slajd = [zdjęcie | plan] (planned by, tytuł, dni/noce, wiersze Base/Food/Fishing, cena from, „A plan like this”), filtry All/Lodge/Mixed/Salmon, talia 2 kolejnych kart pod spodem, kropki + strzałki · When are you coming? · **Where you stay** — sekcja split ze zdjęciem (3 typy noclegu, pływająca karta „In an offer”, bez konkretnych nazw obiektów) · Your guides (ziarno, 4 portrety) · How we plan your trip (4 karty `.b3d`) · What a trip costs · Reviews (klasyczny testimonial) · FAQ · Plan your trip (formularz bez budżetu).

## Mapa wód

- Komponent `WaterMap` (MapLibre GL, kafelki MapTiler lub Esri Light Gray, styl jasny).
- Dane wód: GeoJSON z OpenStreetMap (Overpass), pobrany raz i trzymany w repo (`data/iceland-waters.geojson`); każda woda: `name`, `color`, `guides` (inicjały), `kind` (river/lake).
- Kolory (makieta): Þingvallavatn `#2F6FA8`, Villingavatn `#8E5BB5`, Sog `#E67E50`, Hólaá `#2E9E6B`, Minnivallalækur `#D9A21B`, Ytri/West Rangá `#C0392B`, Eystri Rangá `#E67E50` (na mapie łososiowej).
- Małe wody (Villingavatn, Hólaá — w OSM szczątkowe) jako kropki.
- Na start bez interakcji poza zoomem; później klik w wodę → karta z przewodnikiem.
- Atrybucja w rogu („© OpenStreetMap contributors” + podkład).
- Statyczne podglądy: `assets/map-daytrips.jpg`, `assets/map-salmon.jpg` (tylko 800px — do makiety, nie na produkcję).

## Zdjęcia (`assets/`)

Wszystkie poniższe trafiają do Supabase Storage jako dane startowe i są wymienne w `/admin`.

| Plik | Skąd | Status |
|---|---|---|
| `guide-brynjar/jan/andri.jpg` | Supabase `guide-photos` (avatary) | na produkcji brać z bazy w pełnej rozdzielczości |
| `fish-brown-trout.jpg`, `fish-arctic-char.jpg`, `photo-holaa-river.jpg` | PDF oferty Gregga (Hólaá) | zdjęcia od przewodnika — potwierdzić zgodę |
| `fish-salmon-net.jpg`, `fish-sea-trout.jpg`, `fish-big-brown-trout.jpg` | PDF Reel in Iceland (Sean) | od operatora — **potwierdzić zgodę na marketing** |
| `stay-*.jpg` | PDF noclegów (Jim, maj 2027) | zdjęcia obiektów — zgoda właścicieli albo zdjęcia od przewodnika |
| `photo-canyon-river-iceland.jpg`, `PLACEHOLDER-lake-waterfall.jpg` | stara makieta | Islandia, OK jako tymczasowe |
| `PLACEHOLDER-not-iceland-*.jpg`, `PLACEHOLDER-patagonia-sea-trout.jpg` | stara makieta | **nie z Islandii — wymienić przed publikacją** (m.in. galeria na day-trips, karty tripów, slider planów) |
| `bg-grain-*.jpg`, `grain-noise.png`, `logo-*.png` | system wizualny FA | gotowe |

## Zaślepki do uzupełnienia przed publikacją

- **Ceny:** `[PRICE]`, `[RANGE]`, `[TOTAL]`, `[CLIENT PRICE WITH FEE]`, `[CASH / CARD]` — ceny klienta z prowizją, zaokrąglone.
- **Przewodnicy:** Tryggvi (zdjęcie, baza), Magnús na day-trips (zdjęcie jest w bazie), przewodnik salmon-day (`[GUIDE NAME]`, `[GUIDE PHOTO]`, `[YEARS]`), Ján/Andri `[WATERS]`, Hólaá `[?]`.
- **Łosoś:** `[ROD LIMIT]`, `[WEEKS]`, `[PER RIVER]`, `[OTHER RIVER]`, `[DESCRIPTION FROM THE GUIDE]`.
- **Multi-day:** `[X] fishing days`, `[Y] nights` w planach, `[GUIDE]` w 4. planie.
- **Opinie:** `[REVIEW …]`, `[NAME, COUNTRY]` — z Trustpilot.
- **Inne:** `[CONFIRM]` (fakty do potwierdzenia z przewodnikami), `[RADIUS]` pickupu, `[TIME]`, `[EXCERPT]`/`[DATE]` artykułów.

## Czego makieta nie rozstrzyga (decyzje przy wdrożeniu)

- Formularz „Get my suggestion” — 4 pytania, gdzie trafia zgłoszenie (inquiry z flagą `suggestion`).
- Filtry w sliderze planów i przełączanie miesięcy — w makiecie statyczne.
- Talia w sliderze ma znikać na ostatniej opcji.
- Wersja mobilna: wszystkie siatki → 1 kolumna, slider planów: zdjęcie nad planem.

# Przegląd stron experience w CMS (FA-7.15)

Lista dla Krzycha: co z dzisiejszych ofert weszło na nowe strony, co nie weszło i dlaczego, co zostało skrócone.
Plik generuje `cd apps/web && node scripts/cms-content/generate.mjs` — ręcznie wypełniamy tylko linie „Podgląd:” i „Zaakceptowane:”
(generator ich nie nadpisuje). Poprawki tekstów idą do `data/cms/corrections.json`, nie tutaj.

Zasady: puste pole = nic na stronie (bez zaślepek); cena i przewodnik nie są kopiowane do sekcji — czyta je strona z oferty;
teksty za długie nie są ucinane, tylko skracane ręcznie (stara i nowa wersja poniżej).

## Wspólna sekcja „How booking works” (wszystkie 19 stron)

Tekst stron Islandii (decyzja tj C, 2026-12-15) — eyebrow „Booking”, nagłówek „How booking works”:

1. **Tell us the basics** — Your dates, group size, what you want to catch and your experience. _(Today)_
2. **A short call** — A quick call or message to get the plan right. _(Within 24 h)_
3. **Your guide's plan** — Within few days you get an offer with the guide, the waters and the total price. _(Few days)_
4. **Deposit once confirmed** — Only after your guide confirms the dates. _(After confirmation)_

Względem dzisiejszej strony v2 ten tekst **nie mówi**:
- ile wynosi depozyt (v2: „The deposit is N% of the guide's price” z `fee_pct` oferty),
- kiedy przyjdzie oferta wg oferty (v2: `offer_eta_text`; dziś wypełnione w 3 ofertach NZ),
- że oferta jest ważna 72 h (v2: „the offer is valid for 72 h”),
- że resztę płaci się bezpośrednio przewodnikowi (v2: „The balance is paid directly to your guide.”).

## Kalendarze sezonu

- `sweden--berra-mardh-stockholm-boat-fishing` — The Archipelago Legend: Premium Fishing Expeditions in Stockholm: jedna strona
- `norway--brown-trout-fishing-mistra-norway-inge` — Trophy Brown Trout Fishing in Norway: Mistra River: jedna strona
- `norway--fishing-alta-norway-toni` — Fishing in Alta, Norway: Sea Trout, Char & Salmon: jedna strona
- `finland--fishing-finnish-lapland-janne` — Fishing in Finnish Lapland: Salmon, Grayling & Trout: jedna strona
- `finland--fishing-gulf-of-finland-tomi` — Fishing in Finland: Sea Trout & Pike, Gulf of Finland: jedna strona
- `norway--fishing-kristiansand-norway-marcin` — Fishing in Southern Norway: Pike, Cod & Belly Boat: jedna strona
- `sweden--fishing-stockholm-lake-malaren-dan` — Fishing in Stockholm & Lake Mälaren: Pike & Zander: jedna strona
- `sweden--fishing-swedish-lapland-kalix` — Fishing in Swedish Lapland: Char, Trout & Salmon: jedna strona
- `new-zealand--fly-fishing--southland-south-island-new-zealand` — Fishing Guide in New Zealand: Guided Fly Fishing in Southland: jedna strona
- `patagonia--fly-fishing-across-punta-arenas-tierra-del-fuego--torres-del-paine` — Fly Fishing Across Punta Arenas, Tierra del Fuego & Torres del Paine: jedna strona
- `patagonia--fly-fishing-in-chilean-tierra-del-fuego--magallanes` — Fly Fishing in Chilean Tierra del Fuego & Magallanes: jedna strona
- `patagonia--fly-fishing-in-southern-patagonia--torres-del-paine` — Fly Fishing in Southern Patagonia & Torres del Paine: jedna strona
- `sweden--fly-fishing-southern-sweden-peter` — Fly Fishing in Southern Sweden: Sea Trout & Pike: jedna strona
- `sweden--joakim-aberg-alingsas-fishing` — Precision Predator Fishing: Guided Lake Expeditions near Gothenburg: jedna strona
- `new-zealand--new-zealand-taupo-tongariro-fly-fishing-guide` — Guided Fly Fishing on the Tongariro River and Lake Taupō: jedna strona
- `patagonia--private-guided-fly-fishing-in-bariloche-northern-patagonia` — Private Guided Fly Fishing in Bariloche, Northern Patagonia: jedna strona
- `finland--southeast-fishing-finland` — Fishing in Finland: Pike, Perch & Zander on Saimaa: jedna strona
- `norway--url-fishing-egersund-norway-oystein` — Shore Fishing in Egersund, Norway: Pollack & Sea Bass: jedna strona

## The Archipelago Legend: Premium Fishing Expeditions in Stockholm (`berra-mardh-stockholm-boat-fishing`)

- Podgląd: https://www.fjordanglers.com/experiences/berra-mardh-stockholm-boat-fishing/preview (tylko zalogowany admin; działa po migracji FA-7.16 na prod. Przełącznik stara/nowa: panel oferty w /admin/experiences)
- Zaakceptowane: nie
- Dziś: v1 · hub `/sweden` · sekcji: 12 · kalendarz: sweden--berra-mardh-stockholm-boat-fishing

**Uwagi i decyzje**

- Ceny opcji nie są na nowej stronie (tj A) — „ceny opcji czytane z oferty w chwili renderu” odłożone dla FA-7.13.

**Skrócone / poprawione teksty** (stara → nowa)

| Pole | Powód | Stara | Nowa |
|---|---|---|---|
| `meta_description` | SEO, limit | Guided boat fishing with Sweden's famous Berra Mårdh — pike, perch, salmon and sea trout on Stockholm Archipelago, Lake Mälaren, Vänern and Vättern. Sweden fishing guide experience with full equipment and cooked lunch. From €460/pp. (232) | Guided boat fishing with Berra: pike, perch, salmon and sea trout in the Stockholm Archipelago, Lake Mälaren, Vänern and Vättern. Gear and cooked lunch. (152) |
| `meta_title` | SEO, limit | Sweden Fishing Guide — Berra Mårdh \| Stockholm Archipelago \| FjordAnglers (73) | Sweden Fishing Guide in Stockholm Archipelago \| FjordAnglers (60) |
| `intro_text` | same imiona | Berra Mårdh is one of Sweden's most recognisable fishing guides, and his home waters — the Stockholm Archipelago and the great lakes of Mälaren, Vänern and Vättern — are as diverse as any freshwater fishing destination in Scandinavia. From guided boat fishing trips targeting trophy pike to chasing salmon and sea trout in the archipelago, a day on the water with Berra is a Sweden fishing guide experience that has earned its reputation. (438) | Berra is one of Sweden's most recognisable fishing guides, and his home waters — the Stockholm Archipelago and the great lakes of Mälaren, Vänern and Vättern — are as diverse as any freshwater fishing destination in Scandinavia. From guided boat fishing trips targeting trophy pike to chasing salmon and sea trout in the archipelago, a day on the water with Berra is a Sweden fishing guide experience that has earned its reputation. (432) |
| `options.0.description` | limit pola | A full guided fishing day on the Stockholm Archipelago, Lake Mälaren, Vänern or Vättern with Sweden's famous Berra Mårdh. Everything is included - rods, reels, baits, overalls, life jackets, coffee, cookies, cold drinks and a cooked Muurika pan lunch (stew, hamburgers or pork loin). SOF Certified Fishing Guide 2025/2026. Minimum 3 persons per booking. (353) | A full guided fishing day on the Stockholm Archipelago, Lake Mälaren, Vänern or Vättern with Berra. Everything is included: rods, reels, baits, overalls, life jackets, drinks and a cooked Muurika pan lunch. SOF Certified Fishing Guide 2025/2026. Minimum 3 persons per booking. (276) |

**Braki — co nie weszło na stronę**

- `options.0.includes.0` — za długie: opcja „Private Guided Fishing (Full or Half Day)”, „What's included”: 376 > 300, brak poprawki
- `options.0.includes.1` — za długie: opcja „Private Guided Fishing (Full or Half Day)”, „What's included”: 376 > 300, brak poprawki
- `options.0.includes.2` — za długie: opcja „Private Guided Fishing (Full or Half Day)”, „What's included”: 376 > 300, brak poprawki
- `options.0.includes.3` — za długie: opcja „Private Guided Fishing (Full or Half Day)”, „What's included”: 376 > 300, brak poprawki
- `options.0.includes.4` — za długie: opcja „Private Guided Fishing (Full or Half Day)”, „What's included”: 376 > 300, brak poprawki
- `options.0.includes.5` — za długie: opcja „Private Guided Fishing (Full or Half Day)”, „What's included”: 376 > 300, brak poprawki
- `options.0.boats.0.description` — za długie: opcja „Private Guided Fishing (Full or Half Day)”, „The boat”: 381 > 300, brak poprawki
- `options.0.content_blocks.0.text` — za długie: opcja „Private Guided Fishing (Full or Half Day)”, „Premium Boat and Electronics”: 509 > 300, brak poprawki
- `options.0.content_blocks.0.headline` — za długie: opcja „Private Guided Fishing (Full or Half Day)”, „Premium Boat and Electronics”: 509 > 300, brak poprawki
- `options.0.content_blocks.1.text` — za długie: etykieta punktu „Guided Boat Fishing in Sweden — Stockholm to Vättern” > 40
- `options.0.content_blocks.1.headline` — za długie: etykieta punktu „Guided Boat Fishing in Sweden — Stockholm to Vättern” > 40
- `options.1.includes.0` — za długie: opcja „Corporate Events & Large Group Expeditions”, „What's included”: 376 > 300, brak poprawki
- `options.1.includes.1` — za długie: opcja „Corporate Events & Large Group Expeditions”, „What's included”: 376 > 300, brak poprawki
- `options.1.includes.2` — za długie: opcja „Corporate Events & Large Group Expeditions”, „What's included”: 376 > 300, brak poprawki
- `options.1.includes.3` — za długie: opcja „Corporate Events & Large Group Expeditions”, „What's included”: 376 > 300, brak poprawki
- `options.1.includes.4` — za długie: opcja „Corporate Events & Large Group Expeditions”, „What's included”: 376 > 300, brak poprawki
- `options.1.includes.5` — za długie: opcja „Corporate Events & Large Group Expeditions”, „What's included”: 376 > 300, brak poprawki
- `options.1.content_blocks.0.text` — za długie: opcja „Corporate Events & Large Group Expeditions”, „Team Building on the Water”: 404 > 300, brak poprawki
- `options.1.content_blocks.0.headline` — za długie: opcja „Corporate Events & Large Group Expeditions”, „Team Building on the Water”: 404 > 300, brak poprawki
- `species_details.5.season_months` — bez miesięcy — poza kalendarzem: gatunek „Brown Trout” bez własnych miesięcy — poza kalendarzem (sezon całej oferty byłby zgadywaniem); karta gatunku zostaje
- `species_details.6.season_months` — bez miesięcy — poza kalendarzem: gatunek „Arctic Char” bez własnych miesięcy — poza kalendarzem (sezon całej oferty byłby zgadywaniem); karta gatunku zostaje
- `season_start` — brak pola w CMS: początek/koniec sezonu (v1) — kalendarz pokazuje miesiące
- `season_end` — brak pola w CMS: początek/koniec sezonu (v1) — kalendarz pokazuje miesiące
- `location_lat` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `location_lng` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `faq` — puste: brak FAQ — nie wymyślamy pytań (sekcja pominięta)
- `season_months` — kalendarz: własny kalendarz — miesiące lub gatunki różnią się od: fishing-stockholm-lake-malaren-dan, fishing-swedish-lapland-kalix, fly-fishing-southern-sweden-peter, joakim-aberg-alingsas-fishing

**Kwoty w tekście** (zostają bez zmian — sprawdzić z ofertą)

- `options.1.content_blocks.1.text`: **8,500 SEK** — „…standard target price is approximately 8,500 SEK (excluding VAT) per boat, accommodating…”
- `options.1.content_blocks.1.text`: **500 SEK** — „…The hot Muurikka lunch can be added for 500 SEK per person.…”

**Tracone przy przełączeniu** (dane przewodnika — nie kopiujemy; FA-7.13)

- pełne imię i nazwisko (nowa strona: tylko imię), ocena i liczba opinii, miasto i kraj (flaga), lata doświadczenia, języki, tagline / bio, specjalizacje (gatunki)

**Zdjęcia:** 12 w galerii hero, 11 w sekcjach, 4 w kalendarzu, 0 do wyboru, 0 za duże (> 10 MiB).

## Trophy Brown Trout Fishing in Norway: Mistra River (`brown-trout-fishing-mistra-norway-inge`)

- Podgląd: https://www.fjordanglers.com/experiences/brown-trout-fishing-mistra-norway-inge/preview (tylko zalogowany admin; działa po migracji FA-7.16 na prod. Przełącznik stara/nowa: panel oferty w /admin/experiences)
- Zaakceptowane: nie
- Dziś: v2, custom · hub `/norway` · sekcji: 16 · kalendarz: norway--brown-trout-fishing-mistra-norway-inge

**Uwagi i decyzje**

- Plan dnia (`day_schedule`) jest w ofercie, ale v2 nie pokazuje go dla ofert `custom` — nie weszło.

**Skrócone / poprawione teksty** (stara → nowa)

| Pole | Powód | Stara | Nowa |
|---|---|---|---|
| `meta_description` | SEO, limit | Guided fishing trip in Norway with Inge Rønning — Rapala Proguide chasing trophy brown trout on the legendary Mistra River near Lake Storsjøen. World-class Norway fishing guide experience. From €700/pp. (202) | Guided fishing in Norway with Inge, Rapala Proguide, for trophy brown trout on the legendary Mistra River near Lake Storsjøen. World-class Norway fishing guide. (160) |
| `meta_title` | SEO, limit | Norway Fishing Guide — Trophy Trout on the Mistra River \| Inge Rønning \| FjordAnglers (85) | Norway Fishing Guide — Trophy Trout on the Mistra River (55) |

**Braki — co nie weszło na stronę**

- `location_lat` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `location_lng` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `season_months` — kalendarz: własny kalendarz — miesiące lub gatunki różnią się od: fishing-alta-norway-toni, fishing-kristiansand-norway-marcin, url-fishing-egersund-norway-oystein

**Tracone przy przełączeniu** (dane przewodnika — nie kopiujemy; FA-7.13)

- bio przewodnika, lata doświadczenia, języki („Guide speaks” w „At a glance”), ocena i liczba opinii Google, link do profilu Google, stowarzyszenie (association), czas odpowiedzi przewodnika

**Zdjęcia:** 12 w galerii hero, 21 w sekcjach, 1 w kalendarzu, 13 do wyboru, 0 za duże (> 10 MiB).

## Fishing in Alta, Norway: Sea Trout, Char & Salmon (`fishing-alta-norway-toni`)

- Podgląd: https://www.fjordanglers.com/experiences/fishing-alta-norway-toni/preview (tylko zalogowany admin; działa po migracji FA-7.16 na prod. Przełącznik stara/nowa: panel oferty w /admin/experiences)
- Zaakceptowane: nie
- Dziś: v2, custom · hub `/norway` · sekcji: 15 · kalendarz: norway--fishing-alta-norway-toni

**Uwagi i decyzje**

- Cena „od” w ofercie = 1 EUR (`price_from_cents` 100, odczyt 2026-12-15) — prawdziwą wpisuje tj lub Krzychu w ofercie przed przełączeniem.

**Skrócone / poprawione teksty** (stara → nowa)

| Pole | Powód | Stara | Nowa |
|---|---|---|---|
| `meta_description` | SEO, limit | 20+ years guiding fly fishing trips in Finnmark, Northern Norway. Sea trout, Arctic salmon, tundra expeditions, overnight camping. Expert Norway fishing guide and fly casting instructor. Price on request. (204) | 20+ years guiding fly fishing in Finnmark, Northern Norway: sea trout, Arctic salmon, tundra expeditions and overnight camping, with a fly casting instructor. (158) |
| `meta_title` | SEO, limit | Norway Fly Fishing Guide in Finnmark \| Toni Corenius \| FjordAnglers (67) | Norway Fly Fishing Guide in Finnmark — Toni \| FjordAnglers (58) |

**Braki — co nie weszło na stronę**

- `location_lat` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `location_lng` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `season_months` — kalendarz: własny kalendarz — miesiące lub gatunki różnią się od: brown-trout-fishing-mistra-norway-inge, fishing-kristiansand-norway-marcin, url-fishing-egersund-norway-oystein

**Tracone przy przełączeniu** (dane przewodnika — nie kopiujemy; FA-7.13)

- bio przewodnika, lata doświadczenia, języki („Guide speaks” w „At a glance”), ocena i liczba opinii Google, link do profilu Google, stowarzyszenie (association), czas odpowiedzi przewodnika

**Zdjęcia:** 12 w galerii hero, 25 w sekcjach, 4 w kalendarzu, 20 do wyboru, 0 za duże (> 10 MiB).

## Fishing in Finnish Lapland: Salmon, Grayling & Trout (`fishing-finnish-lapland-janne`)

- Podgląd: https://www.fjordanglers.com/experiences/fishing-finnish-lapland-janne/preview (tylko zalogowany admin; działa po migracji FA-7.16 na prod. Przełącznik stara/nowa: panel oferty w /admin/experiences)
- Zaakceptowane: nie
- Dziś: v2, custom · hub `/finland` · sekcji: 16 · kalendarz: finland--fishing-finnish-lapland-janne

**Uwagi i decyzje**

- Plan dnia (`day_schedule`) jest w ofercie, ale v2 nie pokazuje go dla ofert `custom` — nie weszło.

**Skrócone / poprawione teksty** (stara → nowa)

| Pole | Powód | Stara | Nowa |
|---|---|---|---|
| `meta_description` | SEO, limit | All-inclusive guided fishing trips in Finnish Lapland — Atlantic salmon over 20kg, trophy pike, grayling and ice fishing with Lapland Fishing LTD. Pickup from Rovaniemi. Expert Finland fishing guide. (199) | All-inclusive guided fishing in Finnish Lapland with Lapland Fishing LTD: Atlantic salmon over 20 kg, trophy pike, grayling, ice fishing. Pickup from Rovaniemi. (160) |
| `meta_title` | SEO, limit | Finland Fishing Guide in Lapland \| Lapland Fishing LTD \| FjordAnglers (69) | Finland Fishing Guide in Lapland \| FjordAnglers (47) |
| `includes.5` | limit pola | Food: salmon lunch at the Pello base (Suomi fishing day), snack pack and coffee (4-hour pike trip), open-fire cooking (8-hour pike trip), coffee, tea and a fire for grilling the catch (ice fishing), meals (3-day and 7-day trips), a meal or snack pack (one-day tour) (265) | Food: salmon lunch in Pello, snack pack and coffee (4-hour pike trip), open-fire cooking (8-hour pike trip), grilling the catch (ice fishing), meals (3/7-day trips), meal or snack pack (one-day tour) (199) |
| `includes.8` | limit pola | Accommodation (3-day and 7-day trips, and the bases): the Pello base, a cosy house with running water, electricity, fridge, freezer, oven, kitchen tools and a wooden sauna for up to 4 people, ideal for 2, or the Ounas base, an off-grid island cabin with solar lights, a charging station, gas stove, oven and fridge, best for 2 (326) | Accommodation on 3- and 7-day trips: the Pello base (a house with a wooden sauna, up to 4 people) or the Ounas base (an off-grid island cabin with solar power, best for 2) (171) |

**Braki — co nie weszło na stronę**

- `location_lat` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `location_lng` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `season_months` — kalendarz: własny kalendarz — miesiące lub gatunki różnią się od: fishing-gulf-of-finland-tomi, southeast-fishing-finland

**Tracone przy przełączeniu** (dane przewodnika — nie kopiujemy; FA-7.13)

- bio przewodnika, lata doświadczenia, języki („Guide speaks” w „At a glance”), ocena i liczba opinii Google, link do profilu Google, stowarzyszenie (association), czas odpowiedzi przewodnika

**Zdjęcia:** 12 w galerii hero, 24 w sekcjach, 4 w kalendarzu, 18 do wyboru, 0 za duże (> 10 MiB).

## Fishing in Finland: Sea Trout & Pike, Gulf of Finland (`fishing-gulf-of-finland-tomi`)

- Podgląd: https://www.fjordanglers.com/experiences/fishing-gulf-of-finland-tomi/preview (tylko zalogowany admin; działa po migracji FA-7.16 na prod. Przełącznik stara/nowa: panel oferty w /admin/experiences)
- Zaakceptowane: nie
- Dziś: v1 · hub `/finland` · sekcji: 15 · kalendarz: finland--fishing-gulf-of-finland-tomi

**Uwagi i decyzje**

- Oferta nie ma przypiętego przewodnika (`experience_guides` puste) — sekcja przewodników nic nie pokaże, dopóki ktoś go nie przypnie.

**Skrócone / poprawione teksty** (stara → nowa)

| Pole | Powód | Stara | Nowa |
|---|---|---|---|
| `meta_description` | SEO, limit | Guided pike, zander and perch fishing in the Helsinki archipelago and surrounding lakes. Sea trout and whitefish options available. Finland fishing guide experience year-round. (176) | Guided pike, zander and perch fishing in the Helsinki archipelago and nearby lakes, with sea trout and whitefish options. Finland fishing guide, year-round. (156) |

**Braki — co nie weszło na stronę**

- `location_lat` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `location_lng` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `season_months` — kalendarz: własny kalendarz — miesiące lub gatunki różnią się od: fishing-finnish-lapland-janne, southeast-fishing-finland

**Tracone przy przełączeniu** (dane przewodnika — nie kopiujemy; FA-7.13)

- pełne imię i nazwisko (nowa strona: tylko imię), ocena i liczba opinii, miasto i kraj (flaga), lata doświadczenia, języki, tagline / bio, specjalizacje (gatunki)

**Zdjęcia:** 12 w galerii hero, 13 w sekcjach, 7 w kalendarzu, 1 do wyboru, 0 za duże (> 10 MiB).

## Fishing in Southern Norway: Pike, Cod & Belly Boat (`fishing-kristiansand-norway-marcin`)

- Podgląd: https://www.fjordanglers.com/experiences/fishing-kristiansand-norway-marcin/preview (tylko zalogowany admin; działa po migracji FA-7.16 na prod. Przełącznik stara/nowa: panel oferty w /admin/experiences)
- Zaakceptowane: nie
- Dziś: v2, custom · hub `/norway` · sekcji: 15 · kalendarz: norway--fishing-kristiansand-norway-marcin

**Skrócone / poprawione teksty** (stara → nowa)

| Pole | Powód | Stara | Nowa |
|---|---|---|---|
| `meta_description` | SEO, limit | Guided fishing trip in Norway near Kristiansand with Marcin (Go Fishing Norway) — belly boat pike, sea fjord fishing, multi-day wilderness adventures. Expert Norway fishing guide, family-friendly, all gear included. From €150/pp. (229) | Guided fishing near Kristiansand, Norway, with Marcin (Go Fishing Norway): belly boat pike, sea fjord fishing, multi-day wilderness trips. Gear included. (153) |
| `meta_title` | SEO, limit | Norway Fishing Guide near Kristiansand \| Go Fishing Norway \| FjordAnglers (73) | Norway Fishing Guide near Kristiansand \| FjordAnglers (53) |

**Braki — co nie weszło na stronę**

- `species_details.2.season_months` — bez miesięcy — poza kalendarzem: gatunek „Saithe” bez własnych miesięcy — poza kalendarzem (sezon całej oferty byłby zgadywaniem); karta gatunku zostaje
- `species_details.3.season_months` — bez miesięcy — poza kalendarzem: gatunek „Wolffish” bez własnych miesięcy — poza kalendarzem (sezon całej oferty byłby zgadywaniem); karta gatunku zostaje
- `species_details.4.season_months` — bez miesięcy — poza kalendarzem: gatunek „Flounder” bez własnych miesięcy — poza kalendarzem (sezon całej oferty byłby zgadywaniem); karta gatunku zostaje
- `location_lat` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `location_lng` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `season_months` — kalendarz: własny kalendarz — miesiące lub gatunki różnią się od: brown-trout-fishing-mistra-norway-inge, fishing-alta-norway-toni, url-fishing-egersund-norway-oystein

**Tracone przy przełączeniu** (dane przewodnika — nie kopiujemy; FA-7.13)

- bio przewodnika, lata doświadczenia, języki („Guide speaks” w „At a glance”), ocena i liczba opinii Google, link do profilu Google, stowarzyszenie (association), czas odpowiedzi przewodnika

**Zdjęcia:** 12 w galerii hero, 10 w sekcjach, 4 w kalendarzu, 1 do wyboru, 0 za duże (> 10 MiB).

## Fishing in Stockholm & Lake Mälaren: Pike & Zander (`fishing-stockholm-lake-malaren-dan`)

- Podgląd: https://www.fjordanglers.com/experiences/fishing-stockholm-lake-malaren-dan/preview (tylko zalogowany admin; działa po migracji FA-7.16 na prod. Przełącznik stara/nowa: panel oferty w /admin/experiences)
- Zaakceptowane: nie
- Dziś: v2, fixed · hub `/sweden` · sekcji: 14 · kalendarz: sweden--fishing-stockholm-lake-malaren-dan

**Skrócone / poprawione teksty** (stara → nowa)

| Pole | Powód | Stara | Nowa |
|---|---|---|---|
| `meta_description` | SEO, limit | Guided pike and perch fishing in Stockholm with FiskeDan (Dan Bjurshammar) since 2011. Lake Mälaren, Stockholm Archipelago, Vänern, Vättern and Swedish Lapland options. Expert Sweden fishing guide. From €950/pp. (211) | Guided pike and perch fishing in Stockholm with Dan (FiskeDan) since 2011: Lake Mälaren, the Stockholm Archipelago, Vänern, Vättern and Swedish Lapland. (152) |
| `meta_title` | SEO, limit | Sweden Fishing Guide — FiskeDan \| Stockholm & Beyond \| FjordAnglers (67) | Sweden Fishing Guide — FiskeDan, Stockholm \| FjordAnglers (57) |
| `region` | limit pola | Stockholm - Lake Mälaren, Archipelago, Vänern, Vättern, Kalmarsund, Lapland (75) | Stockholm – Lake Mälaren, Archipelago, Vänern, Vättern (54) |

**Braki — co nie weszło na stronę**

- `location_lat` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `location_lng` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `season_months` — kalendarz: własny kalendarz — miesiące lub gatunki różnią się od: berra-mardh-stockholm-boat-fishing, fishing-swedish-lapland-kalix, fly-fishing-southern-sweden-peter, joakim-aberg-alingsas-fishing

**Tracone przy przełączeniu** (dane przewodnika — nie kopiujemy; FA-7.13)

- bio przewodnika, lata doświadczenia, języki („Guide speaks” w „At a glance”), ocena i liczba opinii Google, link do profilu Google, stowarzyszenie (association), czas odpowiedzi przewodnika

**Zdjęcia:** 12 w galerii hero, 10 w sekcjach, 3 w kalendarzu, 1 do wyboru, 0 za duże (> 10 MiB).

## Fishing in Swedish Lapland: Char, Trout & Salmon (`fishing-swedish-lapland-kalix`)

- Podgląd: https://www.fjordanglers.com/experiences/fishing-swedish-lapland-kalix/preview (tylko zalogowany admin; działa po migracji FA-7.16 na prod. Przełącznik stara/nowa: panel oferty w /admin/experiences)
- Zaakceptowane: nie
- Dziś: v2, fixed · hub `/sweden` · sekcji: 17 · kalendarz: sweden--fishing-swedish-lapland-kalix

**Uwagi i decyzje**

- Cena „od” w ofercie = 1 EUR (`price_from_cents` 100, odczyt 2026-12-15) — prawdziwą wpisuje tj lub Krzychu w ofercie przed przełączeniem.
- Jedno zdjęcie galerii (poz. 14 z 26, PNG 11,84 MiB) przekracza limit 10 MiB bucketu `landing` — jest „do wyboru”, skrypt kopiowania je pomija; przed użyciem przekonwertować (tj D).

**Skrócone / poprawione teksty** (stara → nowa)

| Pole | Powód | Stara | Nowa |
|---|---|---|---|
| `meta_description` | SEO, limit | Guided fishing trips in Northern Sweden and Lapland with KJOFT Kalix — Atlantic salmon river packages, helicopter mountain fishing for arctic char, day trips in Kalix, and winter ice fishing. Sweden fishing guide experience in true wilderness. (243) | Guided fishing in Northern Sweden and Lapland with KJOFT Kalix: Atlantic salmon river packages, helicopter trips for arctic char, day trips, ice fishing. (153) |

**Braki — co nie weszło na stronę**

- `gallery_image_urls.13` — zdjęcie za duże: zdjęcie ponad 10 MiB — nie trafia na stronę; przekonwertować przed użyciem (tj D)
- `content_blocks.4.image_url` — zdjęcie za duże: zdjęcie ponad 10 MiB — nie trafia na stronę; przekonwertować przed użyciem (tj D)
- `content_blocks.4.image_urls.2` — zdjęcie za duże: zdjęcie ponad 10 MiB — nie trafia na stronę; przekonwertować przed użyciem (tj D)
- `content_blocks.4.image_urls.3` — zdjęcie za duże: zdjęcie ponad 10 MiB — nie trafia na stronę; przekonwertować przed użyciem (tj D)
- `content_blocks.4.image_urls.4` — zdjęcie za duże: zdjęcie ponad 10 MiB — nie trafia na stronę; przekonwertować przed użyciem (tj D)
- `content_blocks.5.image_urls.1` — zdjęcie za duże: zdjęcie ponad 10 MiB — nie trafia na stronę; przekonwertować przed użyciem (tj D)
- `content_blocks.5.image_urls.5` — zdjęcie za duże: zdjęcie ponad 10 MiB — nie trafia na stronę; przekonwertować przed użyciem (tj D)
- `content_blocks.5.image_urls.6` — zdjęcie za duże: zdjęcie ponad 10 MiB — nie trafia na stronę; przekonwertować przed użyciem (tj D)
- `content_blocks.5.image_urls.10` — zdjęcie za duże: zdjęcie ponad 10 MiB — nie trafia na stronę; przekonwertować przed użyciem (tj D)
- `content_blocks.5.image_urls.11` — zdjęcie za duże: zdjęcie ponad 10 MiB — nie trafia na stronę; przekonwertować przed użyciem (tj D)
- `species_details.0.image_urls.2` — zdjęcie za duże: zdjęcie ponad 10 MiB — nie trafia na stronę; przekonwertować przed użyciem (tj D)
- `location_lat` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `location_lng` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `season_months` — kalendarz: własny kalendarz — miesiące lub gatunki różnią się od: berra-mardh-stockholm-boat-fishing, fishing-stockholm-lake-malaren-dan, fly-fishing-southern-sweden-peter, joakim-aberg-alingsas-fishing

**Tracone przy przełączeniu** (dane przewodnika — nie kopiujemy; FA-7.13)

- bio przewodnika, lata doświadczenia, języki („Guide speaks” w „At a glance”), ocena i liczba opinii Google, link do profilu Google, stowarzyszenie (association), czas odpowiedzi przewodnika

**Zdjęcia:** 12 w galerii hero, 24 w sekcjach, 5 w kalendarzu, 42 do wyboru, 11 za duże (> 10 MiB).

## Fishing Guide in New Zealand: Guided Fly Fishing in Southland (`fly-fishing--southland-south-island-new-zealand`)

- Podgląd: https://www.fjordanglers.com/experiences/fly-fishing--southland-south-island-new-zealand/preview (tylko zalogowany admin; działa po migracji FA-7.16 na prod. Przełącznik stara/nowa: panel oferty w /admin/experiences)
- Zaakceptowane: nie
- Dziś: v2, fixed · hub `/new-zealand` · sekcji: 17 · kalendarz: new-zealand--fly-fishing--southland-south-island-new-zealand

**Skrócone / poprawione teksty** (stara → nowa)

| Pole | Powód | Stara | Nowa |
|---|---|---|---|
| `meta_description` | SEO, limit | Fish Southland's clear rivers and spring creeks with Kristina Placko & Daryl Paskell — guides with 30 years of local knowledge. New Zealand's highest wild trout density. NZD 1,200/day. (184) | Fish Southland's clear rivers and spring creeks with Kristina and Daryl, guides with 30 years of local knowledge. New Zealand's highest wild trout density. (155) |

**Braki — co nie weszło na stronę**

- `region` — brak pola w CMS: region („Southland”) — dziś w linii lokalizacji i okruszkach; chip pokazuje hero_facts.location, hero CMS nie ma linii lokalizacji
- `license_links.0.url` — brak pola w CMS: link do licencji — lista „Included” nie ma pola na link
- `offer_eta_text` — brak pola w CMS: czas na ofertę („24–48 h”) — wspólna sekcja nie ma pola per oferta
- `peak_months` — bez miesięcy — poza kalendarzem: szczyt oferty nie trafia do kalendarza: każdy gatunek w kalendarzu ma własny szczyt albo nie ma swoich miesięcy
- `suggested_lodging.0.url` — brak pola w CMS: link noclegu „Lumsden / Mossburn area (within 20 min of your guide)” — karta nie ma pola na link
- `suggested_lodging.0.note` — brak pola w CMS: notatka noclegu „Lumsden / Mossburn area (within 20 min of your guide)” — karta nie ma pola
- `location_lat` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `location_lng` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `season_months` — kalendarz: własny kalendarz — miesiące lub gatunki różnią się od: new-zealand-taupo-tongariro-fly-fishing-guide

**Kwoty w tekście** (zostają bez zmian — sprawdzić z ofertą)

- `faq.0.answer`: **$60** — „…d all terminal tackle for an additional $60 NZD per person. Just bring weather-appr…”
- `faq.9.answer`: **NZD 1,440** — „…Guided days in Southland start from NZD 1,440 per day for a group up to two anglers. T…”
- `license_price_text`: **NZD 39** — „…resident day licence available online (~NZD 39), even on the morning; designated backc…”
- `license_price_text`: **NZD 273** — „…waters require a full-season licence (~NZD 273)…”
- `nearest_airport`: **NZD 800** — „…h - return airport transfer available (NZD 800)…”

**Tracone przy przełączeniu** (dane przewodnika — nie kopiujemy; FA-7.13)

- bio przewodnika, lata doświadczenia, języki („Guide speaks” w „At a glance”), ocena i liczba opinii Google, link do profilu Google, stowarzyszenie (association), czas odpowiedzi przewodnika

**Zdjęcia:** 12 w galerii hero, 5 w sekcjach, 2 w kalendarzu, 4 do wyboru, 0 za duże (> 10 MiB).

## Fly Fishing Across Punta Arenas, Tierra del Fuego & Torres del Paine (`fly-fishing-across-punta-arenas-tierra-del-fuego--torres-del-paine`)

- Podgląd: https://www.fjordanglers.com/experiences/fly-fishing-across-punta-arenas-tierra-del-fuego--torres-del-paine/preview (tylko zalogowany admin; działa po migracji FA-7.16 na prod. Przełącznik stara/nowa: panel oferty w /admin/experiences)
- Zaakceptowane: nie
- Dziś: v2, fixed · hub `/patagonia` · sekcji: 14 · kalendarz: patagonia--fly-fishing-across-punta-arenas-tierra-del-fuego--torres-del-paine

**Uwagi i decyzje**

- Przewodnik oferty jest ukryty (`guides.is_hidden`) — portret się nie pokaże.
- 2 opcje `variant` dziś niewidoczne na stronie v2 — nie weszły (tj B).

**Skrócone / poprawione teksty** (stara → nowa)

| Pole | Powód | Stara | Nowa |
|---|---|---|---|
| `meta_title` | SEO, limit | Walk & Wade Fly Fishing in Magallanes — Punta Arenas, Chile \| FjordAnglers (74) | Walk & Wade Fly Fishing, Punta Arenas, Chile \| FjordAnglers (59) |
| `meta_description` | same imiona | Punta Arenas, Torres del Paine and Tierra del Fuego with Sebastián Fernández — walk-and-wade guiding across three Magallanes regions, 16 October to 14 April. (157) | Punta Arenas, Torres del Paine and Tierra del Fuego with Sebastián — walk-and-wade guiding across three Magallanes regions, 16 October to 14 April. (147) |
| `story_text` | same imiona | Explore the far south of Chilean Patagonia with Sebastián Fernández, guide with over 20 years of experience - this operation is built on flexibility, technical fly fishing, and reading the water. Rather than sticking to a rigid formula, every day is tailored to the angler’s skill level, the wind, and the rhythm of the river. ⏎ Whether you are delicately casting dry flies on small, technical waters near Punta Arenas, swinging a two-handed Spey rod for powerful Chinook salmon on the Río Serrano, or targeting resident brown trout in the unpredictable but rewarding landscape of Tierra del Fuego, the focus is on a highly personalized, close-up experience. With a strict limit of two anglers per guide, Sebastián caters to everyone - from complete beginners wanting to learn, to seasoned experts looking to fine-tune their presentation. (837) | Explore the far south of Chilean Patagonia with Sebastián, guide with over 20 years of experience - this operation is built on flexibility, technical fly fishing, and reading the water. Rather than sticking to a rigid formula, every day is tailored to the angler’s skill level, the wind, and the rhythm of the river. ⏎ Whether you are delicately casting dry flies on small, technical waters near Punta Arenas, swinging a two-handed Spey rod for powerful Chinook salmon on the Río Serrano, or targeting resident brown trout in the unpredictable but rewarding landscape of Tierra del Fuego, the focus is on a highly personalized, close-up experience. With a strict limit of two anglers per guide, Sebastián caters to everyone - from complete beginners wanting to learn, to seasoned experts looking to fine-tune their presentation. (827) |

**Braki — co nie weszło na stronę**

- `species_details.4.avg_size_text` — brak pola w CMS: średni rozmiar („10 - 15 kg”) — karta gatunku nie ma tego pola
- `species_details.3.season_months` — bez miesięcy — poza kalendarzem: gatunek „Coho Salmon” bez własnych miesięcy — poza kalendarzem (sezon całej oferty byłby zgadywaniem); karta gatunku zostaje
- `peak_months` — bez miesięcy — poza kalendarzem: szczyt oferty nie trafia do kalendarza: każdy gatunek w kalendarzu ma własny szczyt albo nie ma swoich miesięcy
- `location_lat` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `location_lng` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `faq` — puste: brak FAQ — nie wymyślamy pytań (sekcja pominięta)
- `season_months` — kalendarz: własny kalendarz — miesiące lub gatunki różnią się od: fly-fishing-in-chilean-tierra-del-fuego--magallanes, fly-fishing-in-southern-patagonia--torres-del-paine, private-guided-fly-fishing-in-bariloche-northern-patagonia

**Tracone przy przełączeniu** (dane przewodnika — nie kopiujemy; FA-7.13)

- bio przewodnika, lata doświadczenia, języki („Guide speaks” w „At a glance”), ocena i liczba opinii Google, link do profilu Google, stowarzyszenie (association), czas odpowiedzi przewodnika

**Zdjęcia:** 12 w galerii hero, 17 w sekcjach, 4 w kalendarzu, 17 do wyboru, 0 za duże (> 10 MiB).

## Fly Fishing in Chilean Tierra del Fuego & Magallanes (`fly-fishing-in-chilean-tierra-del-fuego--magallanes`)

- Podgląd: https://www.fjordanglers.com/experiences/fly-fishing-in-chilean-tierra-del-fuego--magallanes/preview (tylko zalogowany admin; działa po migracji FA-7.16 na prod. Przełącznik stara/nowa: panel oferty w /admin/experiences)
- Zaakceptowane: nie
- Dziś: v2, fixed · hub `/patagonia` · sekcji: 14 · kalendarz: patagonia--fly-fishing-in-chilean-tierra-del-fuego--magallanes

**Uwagi i decyzje**

- 3 opcje `variant` dziś niewidoczne na stronie v2 — nie weszły (tj B).

**Skrócone / poprawione teksty** (stara → nowa)

| Pole | Powód | Stara | Nowa |
|---|---|---|---|
| `meta_description` | SEO, limit | Fish the Chilean side of Tierra del Fuego with Javier Leppe of Pristine Waters — Chinook salmon in October and November, sea-run browns through April. Walk and wade, small private groups. (187) | Fish the Chilean side of Tierra del Fuego with Javier of Pristine Waters: Chinook salmon in October and November, sea-run browns through April. Walk and wade. (158) |
| `meta_title` | SEO, limit | Chinook Salmon & Sea-Run Brown Trout, Chilean Tierra del Fuego \| FjordAnglers (77) | Chinook & Sea-Run Browns, Chilean Tierra del Fuego (50) |
| `day_schedule.3.title` | limit pola | Last Light & Release The evening rise, careful releases, and the ride back as the wind finally settles. (103) | Last Light & Release (20) |
| `excludes.2` | limit pola | Accommodation and specific logistical transfers for multi-day Tierra del Fuego programs (Note: Due to the remote nature of Tierra del Fuego, logistics, access, and accommodation for multi-day trips are custom-built upon inquiry). (229) | Accommodation and transfers for multi-day Tierra del Fuego programs (custom-built on inquiry, given the remote location) (120) |
| `meeting_point_description` | limit pola | Pickup from your hotel in Punta Arenas at 8:00, back around 18:00; the spring creeks are about 1.5 hours' drive each way. Tierra del Fuego trips are planned individually with Javier — crossing, accommodation and the number of days. (231) | Hotel pickup in Punta Arenas at 8:00, back around 18:00; the spring creeks are about 1.5 hours' drive away. Tierra del Fuego trips are planned individually with Javier. (168) |
| `story_text` | same imiona | Operating at the southernmost tip of the continent—where the wind never rests and rivers run cold from glacier to sea—Pristine Waters offers an experience that goes far beyond simply catching fish. Founded by passionate local guide Javier Leppe, this operation is built on deep respect for the environment, flawless hospitality, and the belief that the river rewards calm intention. ⏎ Every journey is bespoke. From windswept steppes to ancient lenga forests, your independent guide designs the day around the water you want to fish, the pace you want to keep, and the quiet you came south to find. You will be guided walk-and-wade, run-by-run, through waters only true locals know. ⏎ In Patagonia, the wind is not an inconvenience; it is an instructor that forces adaptation and humility. Your guide is there not just to point out fish, but to read the water, coach your rhythm, and manage the moment. When the fishing pauses, you will enjoy a premium gourmet spread set right on the riverbank, featuring local charcuterie, cheeses, and Chilean wine. (1049) | Operating at the southernmost tip of the continent—where the wind never rests and rivers run cold from glacier to sea—Pristine Waters offers an experience that goes far beyond simply catching fish. Founded by passionate local guide Javier, this operation is built on deep respect for the environment, flawless hospitality, and the belief that the river rewards calm intention. ⏎ Every journey is bespoke. From windswept steppes to ancient lenga forests, your independent guide designs the day around the water you want to fish, the pace you want to keep, and the quiet you came south to find. You will be guided walk-and-wade, run-by-run, through waters only true locals know. ⏎ In Patagonia, the wind is not an inconvenience; it is an instructor that forces adaptation and humility. Your guide is there not just to point out fish, but to read the water, coach your rhythm, and manage the moment. When the fishing pauses, you will enjoy a premium gourmet spread set right on the riverbank, featuring local charcuterie, cheeses, and Chilean wine. (1043) |

**Braki — co nie weszło na stronę**

- `content_blocks.0.image_url` — zdjęcie za duże: zdjęcie ponad 10 MiB — nie trafia na stronę; przekonwertować przed użyciem (tj D)
- `peak_months` — bez miesięcy — poza kalendarzem: szczyt oferty nie trafia do kalendarza: każdy gatunek w kalendarzu ma własny szczyt albo nie ma swoich miesięcy
- `location_lat` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `location_lng` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `faq` — puste: brak FAQ — nie wymyślamy pytań (sekcja pominięta)
- `season_months` — kalendarz: własny kalendarz — miesiące lub gatunki różnią się od: fly-fishing-across-punta-arenas-tierra-del-fuego--torres-del-paine, fly-fishing-in-southern-patagonia--torres-del-paine, private-guided-fly-fishing-in-bariloche-northern-patagonia

**Tracone przy przełączeniu** (dane przewodnika — nie kopiujemy; FA-7.13)

- bio przewodnika, lata doświadczenia, języki („Guide speaks” w „At a glance”), ocena i liczba opinii Google, link do profilu Google, stowarzyszenie (association), czas odpowiedzi przewodnika

**Zdjęcia:** 7 w galerii hero, 5 w sekcjach, 3 w kalendarzu, 0 do wyboru, 1 za duże (> 10 MiB).

## Fly Fishing in Southern Patagonia & Torres del Paine (`fly-fishing-in-southern-patagonia--torres-del-paine`)

- Podgląd: https://www.fjordanglers.com/experiences/fly-fishing-in-southern-patagonia--torres-del-paine/preview (tylko zalogowany admin; działa po migracji FA-7.16 na prod. Przełącznik stara/nowa: panel oferty w /admin/experiences)
- Zaakceptowane: nie
- Dziś: v2, fixed · hub `/patagonia` · sekcji: 16 · kalendarz: patagonia--fly-fishing-in-southern-patagonia--torres-del-paine

**Uwagi i decyzje**

- 3 opcje `variant` dziś niewidoczne na stronie v2 — nie weszły (tj B).
- `best_months` mówi o dostępności w sezonie 2026/27 — pole niewidoczne na v2, nie weszło.

**Skrócone / poprawione teksty** (stara → nowa)

| Pole | Powód | Stara | Nowa |
|---|---|---|---|
| `meta_description` | SEO, limit | Orvis-endorsed outfitter with permitted access inside Torres del Paine. Sea-run browns on the Penitente, Chinook on the Serrano, brook trout on private water. Guided days from USD 600. (184) | Orvis-endorsed outfitter with permitted access inside Torres del Paine: sea-run browns on the Penitente, Chinook on the Serrano, brook trout on private water. (158) |
| `meta_title` | SEO, limit | Fly Fishing Torres del Paine & Puerto Natales, Chile \| FjordAnglers (67) | Fly Fishing Torres del Paine & Puerto Natales \| FjordAnglers (60) |

**Braki — co nie weszło na stronę**

- `species_details.4.season_months` — bez miesięcy — poza kalendarzem: gatunek „Coho Salmon” bez własnych miesięcy — poza kalendarzem (sezon całej oferty byłby zgadywaniem); karta gatunku zostaje
- `peak_months` — bez miesięcy — poza kalendarzem: szczyt oferty nie trafia do kalendarza: każdy gatunek w kalendarzu ma własny szczyt albo nie ma swoich miesięcy
- `location_lat` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `location_lng` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `season_months` — kalendarz: własny kalendarz — miesiące lub gatunki różnią się od: fly-fishing-across-punta-arenas-tierra-del-fuego--torres-del-paine, fly-fishing-in-chilean-tierra-del-fuego--magallanes, private-guided-fly-fishing-in-bariloche-northern-patagonia

**Tracone przy przełączeniu** (dane przewodnika — nie kopiujemy; FA-7.13)

- bio przewodnika, lata doświadczenia, języki („Guide speaks” w „At a glance”), ocena i liczba opinii Google, link do profilu Google, stowarzyszenie (association), czas odpowiedzi przewodnika

**Zdjęcia:** 8 w galerii hero, 21 w sekcjach, 4 w kalendarzu, 62 do wyboru, 0 za duże (> 10 MiB).

## Fly Fishing in Southern Sweden: Sea Trout & Pike (`fly-fishing-southern-sweden-peter`)

- Podgląd: https://www.fjordanglers.com/experiences/fly-fishing-southern-sweden-peter/preview (tylko zalogowany admin; działa po migracji FA-7.16 na prod. Przełącznik stara/nowa: panel oferty w /admin/experiences)
- Zaakceptowane: nie
- Dziś: v2, fixed · hub `/sweden` · sekcji: 17 · kalendarz: sweden--fly-fishing-southern-sweden-peter

**Skrócone / poprawione teksty** (stara → nowa)

| Pole | Powód | Stara | Nowa |
|---|---|---|---|
| `meta_description` | SEO, limit | Guided sea trout wading on the Baltic coast, live sonar pike fishing and rainbow trout pay-and-take with Piotr (Pexfish) in southern Sweden. Professional fish photography included. Expert Sweden fishing guide. From €370/pp. (223) | Guided sea trout wading on the Baltic coast, live sonar pike fishing and rainbow trout with Piotr (Pexfish) in southern Sweden. Fish photography included. (154) |
| `meta_title` | SEO, limit | Sweden Fishing Guide in Southern Sweden \| Pexfish \| FjordAnglers (64) | Sweden Fishing Guide in Southern Sweden \| FjordAnglers (54) |

**Braki — co nie weszło na stronę**

- `species_details.1.season_months` — bez miesięcy — poza kalendarzem: gatunek „Belone” bez własnych miesięcy — poza kalendarzem (sezon całej oferty byłby zgadywaniem); karta gatunku zostaje
- `species_details.5.season_months` — bez miesięcy — poza kalendarzem: gatunek „Whitefish” bez własnych miesięcy — poza kalendarzem (sezon całej oferty byłby zgadywaniem); karta gatunku zostaje
- `location_lat` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `location_lng` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `season_months` — kalendarz: własny kalendarz — miesiące lub gatunki różnią się od: berra-mardh-stockholm-boat-fishing, fishing-stockholm-lake-malaren-dan, fishing-swedish-lapland-kalix, joakim-aberg-alingsas-fishing

**Kwoty w tekście** (zostają bez zmian — sprawdzić z ofertą)

- `excludes.1`: **SEK 1,000** — „…d broken through the guest's own fault: SEK 1,000; a lure lost through the guest's own fa…”
- `excludes.1`: **SEK 100** — „…ure lost through the guest's own fault: SEK 100…”

**Tracone przy przełączeniu** (dane przewodnika — nie kopiujemy; FA-7.13)

- bio przewodnika, lata doświadczenia, języki („Guide speaks” w „At a glance”), ocena i liczba opinii Google, link do profilu Google, stowarzyszenie (association), czas odpowiedzi przewodnika

**Zdjęcia:** 12 w galerii hero, 21 w sekcjach, 4 w kalendarzu, 35 do wyboru, 0 za duże (> 10 MiB).

## Fly Fishing - North Island, New Zealand (`guided-fly-fishing-north-island-new-zealand`)

- Podgląd: https://www.fjordanglers.com/experiences/guided-fly-fishing-north-island-new-zealand/preview (tylko zalogowany admin; działa po migracji FA-7.16 na prod. Przełącznik stara/nowa: panel oferty w /admin/experiences)
- Zaakceptowane: nie
- Dziś: v2, fixed · hub `/new-zealand` · sekcji: 17 · kalendarz: brak

**Uwagi i decyzje**

- 4 opcje `variant` dziś niewidoczne na stronie v2 — nie weszły (tj B).
- Brak kalendarza sezonu (tj 2026-12-15, opcja A): żaden z trzech gatunków nie ma własnych miesięcy, więc miesiące oferty (Oct–May) i jej szczyt są na liście braków. Fakt „season Oct–May”, karty lotniska i noclegu oraz tekst sezonu zostają bez zmian.
- Pytanie do przewodnika (1): dobre i najlepsze miesiące dla Rainbow Trout, Brown Trout i Kingfish — z tego Krzychu zbuduje kalendarz w panelu.
- Pytanie do przewodnika (2): czy prowadzi w czerwcu–sierpniu? Miesiące oferty to Oct–May, a jej własny tekst nazywa zimę (Jun–Aug) „the signature period of the Taupō fishery”. Żadnego z tekstów nie zmieniamy przed odpowiedzią.

**Skrócone / poprawione teksty** (stara → nowa)

| Pole | Powód | Stara | Nowa |
|---|---|---|---|
| `meta_description` | SEO, limit | Fish wild rainbow and brown trout on the rivers and lakes of the Taupo region with Dustin Habener of Wild Waters Fly. 8 years guiding in New Zealand's best fly fishing country. From NZD 1,250/day. (196) | Fish wild rainbow and brown trout on the rivers and lakes of the Taupo region with Dustin of Wild Waters Fly, 8 years guiding in New Zealand's trout country. (157) |
| `meta_title` | SEO, limit | Guided Fly Fishing in New Zealand's Central North Island \| FjordAnglers (71) | Guided Fly Fishing, North Island New Zealand \| FjordAnglers (59) |

**Braki — co nie weszło na stronę**

- `offer_eta_text` — brak pola w CMS: czas na ofertę („48–72 h”) — wspólna sekcja nie ma pola per oferta
- `species_details.0.season_months` — bez miesięcy — poza kalendarzem: gatunek „Rainbow Trout” bez własnych miesięcy — poza kalendarzem (sezon całej oferty byłby zgadywaniem); karta gatunku zostaje
- `species_details.1.season_months` — bez miesięcy — poza kalendarzem: gatunek „Brown Trout” bez własnych miesięcy — poza kalendarzem (sezon całej oferty byłby zgadywaniem); karta gatunku zostaje
- `species_details.2.season_months` — bez miesięcy — poza kalendarzem: gatunek „Saltwater Species: Kingfish & Coastal Predators” bez własnych miesięcy — poza kalendarzem (sezon całej oferty byłby zgadywaniem); karta gatunku zostaje
- `season_months` — bez kalendarza: brak kalendarza: żaden gatunek nie ma własnych miesięcy — miesiące oferty nie trafiają do kalendarza (zostaje fakt „season” i tekst sezonu)
- `peak_months` — bez kalendarza: brak kalendarza: szczyt oferty nie ma gdzie trafić
- `suggested_lodging.0.url` — brak pola w CMS: link noclegu „Taupō lakefront motels and B&Bs” — karta nie ma pola na link
- `suggested_lodging.0.note` — brak pola w CMS: notatka noclegu „Taupō lakefront motels and B&Bs” — karta nie ma pola
- `suggested_lodging.1.url` — brak pola w CMS: link noclegu „The Creel Lodge, Tūrangi” — karta nie ma pola na link
- `suggested_lodging.1.note` — brak pola w CMS: notatka noclegu „The Creel Lodge, Tūrangi” — karta nie ma pola
- `suggested_lodging.2.note` — brak pola w CMS: notatka noclegu „Airbnb in Tūrangi” — karta nie ma pola
- `location_lat` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `location_lng` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą

**Kwoty w tekście** (zostają bez zmian — sprawdzić z ofertą)

- `license_price_text`: **NZD 23,** — „…Taupō fishery licence: adult day ~NZD 23, week NZD 89, season NZD 169 — changes ye…”
- `license_price_text`: **NZD 89,** — „…ishery licence: adult day ~NZD 23, week NZD 89, season NZD 169 — changes yearly; saltwat…”
- `license_price_text`: **NZD 169** — „…adult day ~NZD 23, week NZD 89, season NZD 169 — changes yearly; saltwater needs no lic…”

**Tracone przy przełączeniu** (dane przewodnika — nie kopiujemy; FA-7.13)

- bio przewodnika, lata doświadczenia, języki („Guide speaks” w „At a glance”), ocena i liczba opinii Google, link do profilu Google, stowarzyszenie (association), czas odpowiedzi przewodnika

**Zdjęcia:** 12 w galerii hero, 16 w sekcjach, 0 w kalendarzu, 20 do wyboru, 0 za duże (> 10 MiB).

## Precision Predator Fishing: Guided Lake Expeditions near Gothenburg (`joakim-aberg-alingsas-fishing`)

- Podgląd: https://www.fjordanglers.com/experiences/joakim-aberg-alingsas-fishing/preview (tylko zalogowany admin; działa po migracji FA-7.16 na prod. Przełącznik stara/nowa: panel oferty w /admin/experiences)
- Zaakceptowane: nie
- Dziś: v1 · hub `/sweden` · sekcji: 12 · kalendarz: sweden--joakim-aberg-alingsas-fishing

**Uwagi i decyzje**

- Ceny opcji nie są na nowej stronie (tj A) — „ceny opcji czytane z oferty w chwili renderu” odłożone dla FA-7.13.

**Skrócone / poprawione teksty** (stara → nowa)

| Pole | Powód | Stara | Nowa |
|---|---|---|---|
| `meta_description` | SEO, limit | Guided zander, perch and pike fishing near Gothenburg with Joakim Åberg — lakes Mjörn, Anten and Sävelången, 50km east of the city. Active Target precision casting. Expert Sweden fishing guide. From €650/pp. (207) | Guided zander, perch and pike fishing near Gothenburg with Joakim on lakes Mjörn, Anten and Sävelången, 50 km east of the city. Active Target precision casting. (160) |
| `meta_title` | SEO, limit | Sweden Fishing Guide near Gothenburg — Joakim Åberg \| FjordAnglers (66) | Sweden Fishing Guide near Gothenburg — Joakim \| FjordAnglers (60) |
| `intro_text` | same imiona | Just 50 kilometres east of Gothenburg, the lakes of Alingsås hold some of southern Sweden's finest predator fishing — and Joakim Åberg has made them his life's work. As a Sweden fishing guide specialising in zander, perch and pike, he uses Active Target precision casting to locate and target fish that most anglers miss. A guided fishing trip in Sweden doesn't need a long drive — Joakim's waters are right here. (413) | Just 50 kilometres east of Gothenburg, the lakes of Alingsås hold some of southern Sweden's finest predator fishing — and Joakim has made them his life's work. As a Sweden fishing guide specialising in zander, perch and pike, he uses Active Target precision casting to locate and target fish that most anglers miss. A guided fishing trip in Sweden doesn't need a long drive — Joakim's waters are right here. (407) |
| `options.0.label` | cena opcji (tj A) | Full-Day Package (€650) (23) | Full-Day Package (16) |
| `options.1.description` | limit pola | A full 7-hour guided fishing day on lakes Mjörn, Anten and Sävelången, 50 km east of Gothenburg. Joakim brings all fishing gear and customises the day to your level - from a relaxed session for beginners to precision Active Target casting for serious zander hunters. Maximum 3 anglers on board his Finval 555 FishPro. (317) | A full 7-hour guided fishing day on lakes Mjörn, Anten and Sävelången, 50 km east of Gothenburg. Joakim brings all gear and tailors the day to your level, from beginners to precision Active Target casting. Maximum 3 anglers on his Finval 555 FishPro. (250) |
| `options.1.label` | cena opcji (tj A) | Half-Day Package (€450) (23) | Half-Day Package (16) |

**Braki — co nie weszło na stronę**

- `options.0.includes.0` — za długie: opcja „Full-Day Package”, „What's included”: 395 > 300, brak poprawki
- `options.0.includes.1` — za długie: opcja „Full-Day Package”, „What's included”: 395 > 300, brak poprawki
- `options.0.includes.2` — za długie: opcja „Full-Day Package”, „What's included”: 395 > 300, brak poprawki
- `options.0.includes.3` — za długie: opcja „Full-Day Package”, „What's included”: 395 > 300, brak poprawki
- `options.0.includes.4` — za długie: opcja „Full-Day Package”, „What's included”: 395 > 300, brak poprawki
- `options.0.content_blocks.0.text` — za długie: etykieta punktu „Full Day on the Alingsås Lakes — Zander, Pike and Perch” > 40
- `options.0.content_blocks.0.headline` — za długie: etykieta punktu „Full Day on the Alingsås Lakes — Zander, Pike and Perch” > 40
- `options.1.content_blocks.0.text` — za długie: etykieta punktu „Half-Day Sweden Fishing Guide Session near Gothenburg” > 40
- `options.1.content_blocks.0.headline` — za długie: etykieta punktu „Half-Day Sweden Fishing Guide Session near Gothenburg” > 40
- `options.2.content_blocks.0.text` — za długie: etykieta punktu „Sweden Fishing Guide Group Experience near Gothenburg” > 40
- `options.2.content_blocks.0.headline` — za długie: etykieta punktu „Sweden Fishing Guide Group Experience near Gothenburg” > 40
- `season_start` — brak pola w CMS: początek/koniec sezonu (v1) — kalendarz pokazuje miesiące
- `season_end` — brak pola w CMS: początek/koniec sezonu (v1) — kalendarz pokazuje miesiące
- `location_lat` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `location_lng` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `faq` — puste: brak FAQ — nie wymyślamy pytań (sekcja pominięta)
- `season_months` — kalendarz: własny kalendarz — miesiące lub gatunki różnią się od: berra-mardh-stockholm-boat-fishing, fishing-stockholm-lake-malaren-dan, fishing-swedish-lapland-kalix, fly-fishing-southern-sweden-peter

**Tracone przy przełączeniu** (dane przewodnika — nie kopiujemy; FA-7.13)

- pełne imię i nazwisko (nowa strona: tylko imię), ocena i liczba opinii, miasto i kraj (flaga), lata doświadczenia, języki, tagline / bio, specjalizacje (gatunki)

**Zdjęcia:** 12 w galerii hero, 8 w sekcjach, 3 w kalendarzu, 0 do wyboru, 0 za duże (> 10 MiB).

## Guided Fly Fishing on the Tongariro River and Lake Taupō (`new-zealand-taupo-tongariro-fly-fishing-guide`)

- Podgląd: https://www.fjordanglers.com/experiences/new-zealand-taupo-tongariro-fly-fishing-guide/preview (tylko zalogowany admin; działa po migracji FA-7.16 na prod. Przełącznik stara/nowa: panel oferty w /admin/experiences)
- Zaakceptowane: nie
- Dziś: v2, fixed · hub `/new-zealand` · sekcji: 17 · kalendarz: new-zealand--new-zealand-taupo-tongariro-fly-fishing-guide

**Skrócone / poprawione teksty** (stara → nowa)

| Pole | Powód | Stara | Nowa |
|---|---|---|---|
| `excludes.0` | limit pola | Fishing licences: Required by law and must be purchased by the angler. It is a straightforward process and is usually best done with the guide on the morning of the first day. (Approximate non-resident costs: Adult Single Day $23 NZD, Week $89 NZD, Full Season $169 NZD. Prices may vary year to year). (301) | Fishing licences: required by law and bought by the angler, usually with the guide on the first morning (approx. non-resident: day $23 NZD, week $89 NZD, season $169 NZD) (170) |
| `includes.0` | znak wypunktowania (sekcja rysuje własny) | • A professional, independent local guide for the day (53) | A professional, independent local guide for the day (51) |
| `includes.1` | znak wypunktowania (sekcja rysuje własny) | • Half-day, full-day or multi-day plans tailored to you (55) | Half-day, full-day or multi-day plans tailored to you (53) |
| `includes.2` | znak wypunktowania (sekcja rysuje własny) | • Help with local accommodation and trip details (48) | Help with local accommodation and trip details (46) |
| `species_details.0.description` | limit pola | Taupō's rainbows come from a steelhead strain that cannot migrate to the ocean. Over time this has created a very healthy population of hard-fighting fish, anywhere from 16 to 32 inches. From May to August huge numbers of prime-condition rainbows run up the rivers from the lake. These chrome "chromers" draw anglers from all over the world. ⏎ Season: all year. Best: May–August. (378) | Taupō's rainbows come from a steelhead strain that cannot reach the ocean, giving a healthy population of hard-fighting fish of 16 to 32 inches. From May to August prime-condition "chromers" run up the rivers from the lake. (223) |

**Braki — co nie weszło na stronę**

- `offer_eta_text` — brak pola w CMS: czas na ofertę („48–72 h”) — wspólna sekcja nie ma pola per oferta
- `species_details.2.season_months` — bez miesięcy — poza kalendarzem: gatunek „Saltwater Species: Kingfish & Coastal Predators” bez własnych miesięcy — poza kalendarzem (sezon całej oferty byłby zgadywaniem); karta gatunku zostaje
- `peak_months` — bez miesięcy — poza kalendarzem: szczyt oferty nie trafia do kalendarza: każdy gatunek w kalendarzu ma własny szczyt albo nie ma swoich miesięcy
- `suggested_lodging.0.note` — brak pola w CMS: notatka noclegu „The Creel Lodge, Tūrangi” — karta nie ma pola
- `suggested_lodging.1.note` — brak pola w CMS: notatka noclegu „Airbnb in Tūrangi” — karta nie ma pola
- `location_lat` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `location_lng` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `season_months` — kalendarz: własny kalendarz — miesiące lub gatunki różnią się od: fly-fishing--southland-south-island-new-zealand

**Kwoty w tekście** (zostają bez zmian — sprawdzić z ofertą)

- `excludes.0`: **$23** — „…irst morning (approx. non-resident: day $23 NZD, week $89 NZD, season $169 NZD)…”
- `excludes.0`: **$89** — „…approx. non-resident: day $23 NZD, week $89 NZD, season $169 NZD)…”
- `excludes.0`: **$169** — „…dent: day $23 NZD, week $89 NZD, season $169 NZD)…”
- `faq.1.answer`: **$1,320** — „…A full day with Josh costs NZ$1,320 for one or two anglers. The fishing lic…”
- `faq.2.answer`: **$89, 24** — „…ht online from DOC (non-resident week NZ$89, 24 hours NZ$23). The Whakapapa River needs…”
- `faq.2.answer`: **$23** — „…OC (non-resident week NZ$89, 24 hours NZ$23). The Whakapapa River needs a separate…”
- `license_price_text`: **NZD 23,** — „…Taupō fishery licence: adult day ~NZD 23, week NZD 89, season NZD 169 — changes ye…”
- `license_price_text`: **NZD 89,** — „…ishery licence: adult day ~NZD 23, week NZD 89, season NZD 169 — changes yearly…”
- `license_price_text`: **NZD 169** — „…adult day ~NZD 23, week NZD 89, season NZD 169 — changes yearly…”

**Tracone przy przełączeniu** (dane przewodnika — nie kopiujemy; FA-7.13)

- bio przewodnika, lata doświadczenia, języki („Guide speaks” w „At a glance”), ocena i liczba opinii Google, link do profilu Google, stowarzyszenie (association), czas odpowiedzi przewodnika

**Zdjęcia:** 12 w galerii hero, 10 w sekcjach, 2 w kalendarzu, 6 do wyboru, 0 za duże (> 10 MiB).

## Private Guided Fly Fishing in Bariloche, Northern Patagonia (`private-guided-fly-fishing-in-bariloche-northern-patagonia`)

- Podgląd: https://www.fjordanglers.com/experiences/private-guided-fly-fishing-in-bariloche-northern-patagonia/preview (tylko zalogowany admin; działa po migracji FA-7.16 na prod. Przełącznik stara/nowa: panel oferty w /admin/experiences)
- Zaakceptowane: nie
- Dziś: v2, fixed · hub `/patagonia` · sekcji: 14 · kalendarz: patagonia--private-guided-fly-fishing-in-bariloche-northern-patagonia

**Uwagi i decyzje**

- 4 opcje `variant` dziś niewidoczne na stronie v2 — nie weszły (tj B).

**Skrócone / poprawione teksty** (stara → nowa)

| Pole | Powód | Stara | Nowa |
|---|---|---|---|
| `meta_description` | SEO, limit | Fish the Upper Limay and Manso with Juan Leobono, owner-guide in Bariloche. Drift boat and wade, migratory browns in autumn, dry fly in early summer. From USD 550 per day for two anglers. (187) | Fish the Upper Limay and Manso with Juan, owner-guide in Bariloche. Drift boat and wade, migratory browns in autumn, dry fly in early summer. (141) |
| `meta_title` | SEO, limit | Guided Fly Fishing in Bariloche — Upper Limay & Manso \| FjordAnglers (68) | Fly Fishing in Bariloche: Upper Limay & Manso \| FjordAnglers (60) |

**Braki — co nie weszło na stronę**

- `species_details.2.season_months` — bez miesięcy — poza kalendarzem: gatunek „Brook Trout” bez własnych miesięcy — poza kalendarzem (sezon całej oferty byłby zgadywaniem); karta gatunku zostaje
- `peak_months` — bez miesięcy — poza kalendarzem: szczyt oferty nie trafia do kalendarza: każdy gatunek w kalendarzu ma własny szczyt albo nie ma swoich miesięcy
- `location_lat` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `location_lng` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `season_months` — kalendarz: własny kalendarz — miesiące lub gatunki różnią się od: fly-fishing-across-punta-arenas-tierra-del-fuego--torres-del-paine, fly-fishing-in-chilean-tierra-del-fuego--magallanes, fly-fishing-in-southern-patagonia--torres-del-paine

**Kwoty w tekście** (zostają bez zmian — sprawdzić z ofertą)

- `meeting_point_description`: **USD 350** — „…de hotel in Bariloche on request (about USD 350 per room per night).…”

**Tracone przy przełączeniu** (dane przewodnika — nie kopiujemy; FA-7.13)

- bio przewodnika, lata doświadczenia, języki („Guide speaks” w „At a glance”), ocena i liczba opinii Google, link do profilu Google, stowarzyszenie (association), czas odpowiedzi przewodnika

**Zdjęcia:** 12 w galerii hero, 11 w sekcjach, 2 w kalendarzu, 6 do wyboru, 0 za duże (> 10 MiB).

## Fishing in Finland: Pike, Perch & Zander on Saimaa (`southeast-fishing-finland`)

- Podgląd: https://www.fjordanglers.com/experiences/southeast-fishing-finland/preview (tylko zalogowany admin; działa po migracji FA-7.16 na prod. Przełącznik stara/nowa: panel oferty w /admin/experiences)
- Zaakceptowane: nie
- Dziś: v2, custom · hub `/finland` · sekcji: 16 · kalendarz: finland--southeast-fishing-finland

**Skrócone / poprawione teksty** (stara → nowa)

| Pole | Powód | Stara | Nowa |
|---|---|---|---|
| `meta_description` | SEO, limit | Guided fishing trips on Lake Saimaa with SouthEast Fishing Finland — pike, perch and zander with LiveScope live sonar technology. Finland fishing guide experience from Lappeenranta, all gear included. From €640/pp. (214) | Guided fishing on Lake Saimaa with SouthEast Fishing Finland: pike, perch and zander with LiveScope live sonar, from Lappeenranta. All gear included. (149) |
| `meta_title` | SEO, limit | Finland Fishing Guide on Lake Saimaa \| SouthEast Fishing Finland \| FjordAnglers (79) | Finland Fishing Guide on Lake Saimaa \| FjordAnglers (51) |
| `what_to_bring.0` | limit pola | Clothing for the weather. Even in warm summers the wind on the lake feels chilly and the weather can change quickly, so wind- and water-resistant clothing is recommended. (170) | Clothing for the weather: wind on the lake feels chilly even in summer and the weather changes quickly, so wind- and water-resistant clothing is recommended. (157) |

**Braki — co nie weszło na stronę**

- `location_lat` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `location_lng` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `season_months` — kalendarz: własny kalendarz — miesiące lub gatunki różnią się od: fishing-finnish-lapland-janne, fishing-gulf-of-finland-tomi

**Tracone przy przełączeniu** (dane przewodnika — nie kopiujemy; FA-7.13)

- bio przewodnika, lata doświadczenia, języki („Guide speaks” w „At a glance”), ocena i liczba opinii Google, link do profilu Google, stowarzyszenie (association), czas odpowiedzi przewodnika

**Zdjęcia:** 9 w galerii hero, 16 w sekcjach, 3 w kalendarzu, 4 do wyboru, 0 za duże (> 10 MiB).

## Shore Fishing in Egersund, Norway: Pollack & Sea Bass (`url-fishing-egersund-norway-oystein`)

- Podgląd: https://www.fjordanglers.com/experiences/url-fishing-egersund-norway-oystein/preview (tylko zalogowany admin; działa po migracji FA-7.16 na prod. Przełącznik stara/nowa: panel oferty w /admin/experiences)
- Zaakceptowane: nie
- Dziś: v2, custom · hub `/norway` · sekcji: 15 · kalendarz: norway--url-fishing-egersund-norway-oystein

**Skrócone / poprawione teksty** (stara → nowa)

| Pole | Powód | Stara | Nowa |
|---|---|---|---|
| `meta_description` | SEO, limit | Guided inshore fishing trip in Norway with Øystein Davidsen — 112 species caught in Norwegian waters. Shore and coastal multispecies fishing near Egersund, year-round. Expert Norway fishing guide. From €85/pp. (209) | Guided inshore fishing in Norway with Øystein — 112 species caught in Norwegian waters. Shore and coastal multispecies fishing near Egersund, year-round. (153) |
| `meta_title` | SEO, limit | Norway Shore Fishing Guide in Egersund \| Øystein Davidsen \| FjordAnglers (72) | Norway Shore Fishing Guide in Egersund \| FjordAnglers (53) |

**Braki — co nie weszło na stronę**

- `location_lat` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `location_lng` — brak pola w CMS: punkt na mapie — nie ma typu sekcji z mapą
- `season_months` — kalendarz: własny kalendarz — miesiące lub gatunki różnią się od: brown-trout-fishing-mistra-norway-inge, fishing-alta-norway-toni, fishing-kristiansand-norway-marcin

**Tracone przy przełączeniu** (dane przewodnika — nie kopiujemy; FA-7.13)

- bio przewodnika, lata doświadczenia, języki („Guide speaks” w „At a glance”), ocena i liczba opinii Google, link do profilu Google, stowarzyszenie (association), czas odpowiedzi przewodnika

**Zdjęcia:** 10 w galerii hero, 14 w sekcjach, 7 w kalendarzu, 0 do wyboru, 0 za duże (> 10 MiB).

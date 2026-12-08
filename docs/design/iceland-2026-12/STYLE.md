# FjordAnglers — styl stron (stan 6.12.2026)

Zasady wyglądu ustalone przy projektowaniu stron Islandii. Obowiązują na nowych stronach i mają być wprowadzone na istniejących podstronach (sekcja „Wdrożenie na obecnych stronach” na końcu).

Wzorzec: makiety w `mockups/` (otwierają się w przeglądarce, zdjęcia z `assets/`) oraz tablica Claude Design „FjordAnglers — Islandia: mapa stron i reklam”.

---

## 1. Paleta

| Rola | Kolor | Gdzie |
|---|---|---|
| Tło strony | `#F3EDE4` krem | całe body |
| Tło kart | `#FDFAF7` jasny krem | karty, pola, przyciski drugorzędne |
| Granat | `#0A2E4D` | nagłówki, tekst, ramki 3D, kółka z numerami |
| Pomarańcz | `#E67E50` | eyebrow, numery, akcenty |
| Pomarańcz przycisku | `#D9703F` | wypełnienie głównego przycisku (biały tekst) |
| Brzoskwinia | `#F6B596` | eyebrow i akcenty na ciemnym tle |
| Beż etykiet | `#E9DFCF` | tagi uppercase, tła małych statystyk |
| Linia | `#E3DBCE` | cienkie ramki i separatory |
| Tekst pomocniczy | `#33485C`, `#4F6275` | opisy, meta |
| Na ciemnym tle | `#FFFFFF`, `#EEF2F5`, `#C9D6E2` | tekst na ziarnie / granacie |

Żadnych innych kolorów w UI. Wyjątki: kolory podkładu mapy (ląd, morze — styl Protomaps `light`; wszystkie wody z mapy wód jednym pomarańczem `#E67E50`, tj 2026-12-07, FA-7.05 — wcześniej każda woda swój kolor, FA-7.03 N3) oraz `#D9703F` jako wypełnienie głównego przycisku i pomarańczowego paska CTA z białym tekstem — biały tekst na `#E67E50` ma kontrast 2.8:1, poniżej 3:1 (FA-7.03 D1, N1).

## 2. Typografia

- Nagłówki: **Fraunces 700** (H1 44–52px, H2 30–38px, tytuły kart 22–28px), `letter-spacing: -.01em`.
- Tekst: **DM Sans** 15–17px, `line-height 1.5–1.6`.
- Eyebrow nad H2: 12.5px, 700, `letter-spacing .12em`, uppercase, `#E67E50` (na ciemnym `#F6B596`).
- Tagi: 11.5px, 700, uppercase, `letter-spacing .07em`, `padding 6px 9px`, `border-radius 5px`, tło `#E9DFCF` (na zdjęciu `#FDFAF7`).

## 3. Ramka 3D — główny element stylu

```css
.b3d    { border: 1.5px solid #0A2E4D; border-right-width: 5px; border-bottom-width: 5px; } /* granat */
.b3d-o  { border: 1.5px solid #E67E50; border-right-width: 5px; border-bottom-width: 5px; } /* pomarańcz */
.b3d-cr { border: 1.5px solid #F3EDE4; border-right-width: 5px; border-bottom-width: 5px; } /* krem */
```

**Który kolor ramki — zależy od tła elementu i tła pod nim:**

| Element | Tło pod spodem | Ramka |
|---|---|---|
| Jasna karta `#FDFAF7` | krem | `.b3d` granat |
| Pomarańczowy przycisk / pasek CTA | krem | `.b3d` granat |
| Pomarańczowy przycisk | blok z ziarnem lub ciemne zdjęcie (liczy się jak ziarno) | `.b3d-cr` krem (tekst też kremowy) |
| Granatowa karta | dowolne | `.b3d-o` pomarańcz |

**Gdzie TAK** (zdrowa dawka, 2–4 miejsca na stronę):
- główne przyciski (pomarańczowe CTA, „View trip”, „Check availability”, strzałki slidera),
- karty kroków („How it works / How booking works”),
- karty wyboru oferty (np. „What kind of day?”, slider przykładowych planów),
- wyróżnione kafelki (np. gatunek „Best” w kalendarzu, wybrany miesiąc),
- pomarańczowy pasek CTA („Still not sure…”).

**Gdzie NIE:**
- na zdjęciach i kartach, których główną treścią jest zdjęcie (karty tripów, karty przewodników, karty bloga),
- na blokach z ziarnem i na elementach leżących na ziarnie — wyjątek: pomarańczowy przycisk z ramką kremową,
- na wszystkim naraz — jeśli w sekcji są już karty z ramką, przyciski obok mogą jej nie mieć.

## 4. Bloki tła

1. **Ziarno (`.blur` + `.b-*`)** — rozmyte zdjęcie FA + szum + przyciemnienie gradientem. Dla dużych sekcji „klimatycznych”: przewodnicy, FAQ, blok „Not sure which trip?”, ceny, stopka. Tekst biały, eyebrow `#F6B596`. Nie przesadzać — 2–3 na stronę.
   ```css
   .blur{position:relative;overflow:hidden;background-size:cover;background-position:center;isolation:isolate}
   .blur::after{content:"";position:absolute;inset:0;background-image:url(grain-noise.png);background-size:180px;mix-blend-mode:overlay;opacity:.85;pointer-events:none}
   .blur>*{position:relative;z-index:1}
   .b-iceland{background-image:linear-gradient(100deg,rgba(7,22,36,.6),rgba(7,22,36,.3)),url(bg-grain-iceland.jpg)}
   /* analogicznie b-fjord, b-canyon, b-guide, b-finland, b-foot — pliki w assets/bg-grain-*.jpg */
   ```
2. **Krem bez ziarna** — zwykłe sekcje oddzielone `border-top: 1px solid #E3DBCE` i `padding-top: 44px`.
3. **Pomarańczowy pasek** — tylko małe CTA (np. „Still not sure which trip fits?”), biały tekst, ramka `.b3d`, przycisk w środku jasny z granatową ramką.
4. Granatowe pełne bloki — nie używać jako dużych teł (odrzucone).

## 5. Komponenty

**Przyciski**
- Główny: `#D9703F` (wyjątek z §1), tekst biały/kremowy, `border-radius 10–12px`, `min-height 44–54px`, 700, + `.b3d` (lub `.b3d-cr` na ziarnie).
- Drugorzędny: `#FDFAF7`, tekst granat, `border: 1.5px solid #0A2E4D` (bez 3D).
- Strzałki slidera: kwadrat 52×52, `radius 12px`, ikona SVG (nie znak „→”); ← jasny + `.b3d`, → pomarańczowy + `.b3d`.

**Karta tripu / oferty** (wzór: karty na stronie zbiorczej i „What kind of day?”) — zdjęcie `aspect-ratio 8/7` lub `8/5`, `radius 16px`, tagi w prawym dolnym rogu zdjęcia; pod nim tytuł Fraunces 26–28px, opis, gatunki (600) + meta, cena „from” i przycisk `.b3d`. Karta sama bez ramki.

**Karta kroku** — `#FDFAF7` + `.b3d`, `radius 16px`, numer `01–04` Fraunces 40px `#E67E50`, opcjonalnie etykieta czasu (tag beżowy), tytuł Fraunces 21–22px. Siatka max 2 kolumny w wąskiej kolumnie z sidebarem, 3–4 na pełnej szerokości — nigdy układ 3+1.

**Karta z ikoną** („One guide, start to finish”) — jak karta kroku, zamiast numeru granatowe kółko 46px z ikoną SVG.

**Przewodnicy** — blok z ziarnem, duże portrety bez ramek (`aspect 4/5` na pełnej szerokości, `1/1` w siatce 2×2 w wąskiej kolumnie), gradient od dołu, na zdjęciu: imię (Fraunces, biały), baza (`#EEF2F5`), wody/gatunki (`#F6B596`). **Tylko imiona, bez nazwisk.**

**Karty bloga („From the journal”)** — 1:1 jak na fjordanglers.com/blog: zdjęcie 4:3 `radius 16px`, białe pigułki-tagi w lewym dolnym rogu (`box-shadow 0 1px 2px`), tytuł Fraunces 22px, excerpt 15px `#4F6275`, „data · X min read” 13.5px.

**Sekcja „split” ze zdjęciem** (wzór: „How it works” na stronie głównej) — lewa kolumna: pigułka-etykieta, H2 38px, lista z kółkami numerów (granat, ostatni pomarańczowy), prawa: jedno zdjęcie 600–640px `radius 32px` z 1–2 pływającymi kartami (`#FDFAF7`, `radius 16–22px`, cień). Używać dla sekcji objaśniających (noclegi itp.).

**Kalendarz** — wybór miesiąca (chipy Apr–Oct, wybrany: pomarańczowy + `.b3d`) i 4 kafelki gatunków ze zdjęciem; „Best” = `.b3d`, „Good” = cienka ramka, poza sezonem = przerywana ramka i `opacity .7`.

**FAQ** — każde pytanie osobnym blokiem (`details`), na ziarnie styl `.fq`. Bez efektu „Apple glass”.

**Slider** — natywny `overflow-x: auto` + `scroll-snap`, ukryty scrollbar (`scrollbar-width: none`), kropki + strzałki pod spodem. Przy slajdach na pełną szerokość: pod aktualną kartą widać 2 kolejne prawdziwe karty przesunięte o 20 i 40px w prawo i w dół (efekt talii); na ostatniej opcji talia znika.

**Mapa wód** — jasny podkład Protomaps `light` hostowany u nas (bez etykiet poza większymi miejscowościami), **wszystkie wody jednym pomarańczem `#E67E50`** (tj 2026-12-07, FA-7.05): jeziora jako wypełnione obszary, rzeki jako obszar wody z OpenStreetMap albo — gdy OSM ma tylko linię — szeroki pas wzdłuż niej; przy każdej wodzie znacznik, klik przewija do karty wody pod mapą; podziałka, atrybucja OSM + Protomaps. MapLibre GL; wody wybierane w panelu z katalogu OSM.

## 6. Wdrożenie na obecnych stronach

Do przejścia po kolei; zmieniamy tylko wygląd, nie treść ani układ sekcji (chyba że niżej zaznaczono).

| Strona | Co zmienić |
|---|---|
| **Wszędzie (globalnie)** | Dodać klasy `.b3d`, `.b3d-o`, `.b3d-cr` do globalnego CSS. Główne pomarańczowe przyciski: `.b3d` (na ziarnie `.b3d-cr`). Przyciski drugorzędne bez zmian. Strzałki karuzel → kwadratowe z ikoną SVG. Ukryć scrollbary karuzel. |
| **Strona główna** | „How it works”: zostaje jak jest (to wzorzec). Przyciski CTA w hero i „The best weeks are filling now” → `.b3d`. Kafelki destynacji i karty tripów — bez ramek. |
| **Huby krajów** | Karty kroków / „why us” → jasne karty + `.b3d` + numery/ikony. Karty przewodników → duże portrety bez ramek na bloku z ziarnem. Kalendarz sezonów → wybór miesiąca jeśli jest tabela. Karty bloga → styl z /blog. |
| **Strona oferty V2** | Kroki rezerwacji → karty `.b3d` w siatce 2×2. Główny CTA w sidebarze → `.b3d`. „Included / Not included” → dwie jasne karty z cienką ramką (bez ziarna, spójne). Karty „podobne tripy” → karta tripu (pkt 5). Sprawdzić siatki pod kątem układu 3+1. |
| **Blog / artykuły** | Bez zmian kart. CTA w artykule (box „Plan your trip”) → pomarańczowy pasek + `.b3d`. |
| **Strona dla przewodników** | Karty korzyści → karty z ikoną + `.b3d`. CTA → `.b3d`. |
| **Stopka / nawigacja** | Przycisk „Plan your trip” w stopce na ziarnie → `.b3d-cr`. W nawigacji bez zmian. |

**Kontrola po wdrożeniu (każda strona):** ramka 3D w 2–4 miejscach (jedna sekcja = jedno miejsce, choćby miała kilka kart lub przycisków z ramką; stopka to element całej strony i nie liczy się per stronę — FA-7.03 D3), nigdy na zdjęciu ani na ziarnie (poza przyciskiem `.b3d-cr`); żadna siatka nie łamie się 3+1 / 4+1; tylko kolory z palety; same imiona przewodników.

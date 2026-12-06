---
id: FA-7.03
title: Styl 3D — klasy `.b3d`/`.b3d-o`/`.b3d-cr` i komponenty ze STYLE §5 + wdrożenie na obecnych stronach wg STYLE §6
stage: 7
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-web
branch: feat/fa-7.03-style-3d
pr: 229
depends_on: []
blocked_by_questions: []
touches_db: false
touches_prod: false
estimate_h: 8
owner: tj
---

# FA-7.03 — Styl 3D: system i obecne strony

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md` — konwencje kodu
- `docs/design/iceland-2026-12/STYLE.md` — **źródło prawdy**: paleta, typografia, ramka 3D i dobór koloru, komponenty (§5), tabela zmian (§6), kontrola po wdrożeniu
- `docs/design/iceland-2026-12/mockups/*.html` — jak komponenty wyglądają w użyciu
- `src/components/site/*` (`ui.tsx`, `trip-card.tsx`, `faq.tsx`, `grain.module.css`, `buttons.module.css`) — obecne klocki; rozszerzasz je, nie piszesz równoległych
- `src/app/globals.css` (lub odpowiednik) — globalny CSS

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Jeden system wyglądu na całej stronie: ramka 3D jako główny akcent, wspólne komponenty (przycisk główny, karta kroku, karta z ikoną, karta tripu, portret przewodnika, sekcja split, strzałki slidera) i ich wdrożenie na obecnych podstronach wg STYLE §6. Strony Islandii (FA-7.04+) składają się z tych komponentów, więc to zadanie zmienia tylko wygląd — treść i układ sekcji obecnych stron zostają.

## Zakres
- [ ] Odczyt stanu: obecne klocki w `src/components/site/`, przyciski, karty kroków na stronie głównej („How it works” = wzorzec), karuzele; lista w raporcie: komponent STYLE §5 → istniejący plik / nowy.
- [ ] Globalnie: `.b3d`, `.b3d-o`, `.b3d-cr` (STYLE §3); paleta tylko z STYLE §1.
- [ ] Komponenty STYLE §5: przycisk główny/drugorzędny, strzałki slidera (kwadrat, SVG), karta kroku, karta z ikoną, karta tripu, portret przewodnika (same imiona), sekcja split z pływającymi kartami, wybór miesiąca + kafle gatunków, slider (scroll-snap, ukryty scrollbar). Komponenty przyjmują dane z propsów (bez treści na sztywno).
- [ ] Wdrożenie wg STYLE §6: globalnie, strona główna, huby, oferta v2, blog/artykuł (tylko CTA), `/for-guides`, stopka.
- [ ] Kontrola po wdrożeniu z końca STYLE §6 dla każdej zmienionej strony.

## Gotowe, gdy
- [ ] Zrzuty przed/po (desktop 1440, mobile 390): strona główna, `/iceland` (hub), oferta v2 (`/experiences/iceland-guided-fly-fishing-reykjavik` lokalnie z seeda albo odpowiednik), `/blog/<slug>`, `/for-guides`, stopka — wklejone.
- [ ] Lista kontrolna STYLE §6 („ramka 3D w 2–4 miejscach, nigdy na zdjęciu ani na ziarnie poza `.b3d-cr`; żadna siatka 3+1/4+1; tylko kolory z palety; same imiona”) odhaczona per strona w raporcie.
- [ ] `grep -rnE '#[0-9A-Fa-f]{6}' src/components/site` — każdy kolor spoza STYLE §1 wyjaśniony albo usunięty (wynik wklejony).
- [ ] Testy istniejących stron zielone; `curl` 200 dla każdej zmienionej trasy (FA-1.54: komponent `'use client'` w serwerowym).
- [ ] CI na head PR zielone — lista wklejona.

## Poza zakresem
- Komponenty specyficzne dla stron Islandii (sekcje, kalendarz tygodni łososia, slider planów z talią) → FA-7.04, 7.06, 7.08.
- Zmiany treści, układu sekcji lub nawigacji obecnych stron.
- Mapa → FA-7.05.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
brak

## Weryfikacja
```
pnpm typecheck && pnpm lint && pnpm test
```

## Notatki z realizacji
- **2026-12-06, tj (/wf-plan „strony Islandii”):** restyle obecnych stron w planie, scalony z systemem stylu w jedno zadanie (mniej zadań); poza ścieżką krytyczną.
- **2026-12-06, tj — decyzje D1–D6 (wszystkie wariant a):**
  - D1: główny przycisk zostaje `#D9703F` z białym tekstem (jedyny wyjątek od §1 — biały na `#E67E50` ma 2.8:1); test kontrastu zostaje.
  - D2: pomarańczowy przycisk na ciemnym zdjęciu = jak na ziarnie: `.b3d-cr` i kremowy tekst; zastępuje białą obwódkę z 2026-11-20 na tych przyciskach.
  - D3: jedna sekcja = jedno miejsce; stopka to element strony (chrome), nie liczy się per stronę; liczba w raporcie per strona na tej podstawie.
  - D4: w widocznym tekście pierwsze słowo imienia przewodnika na każdej zmienionej stronie, jednym wspólnym helperem; alt, dane strukturalne i panel zostają z pełnymi nazwami; rekordów przewodników nie ruszamy (dziwne przypadki tj poprawia w panelu).
  - D5: kalendarz sezonów na hubie bez zmian, tylko ukryty scrollbar; wybór miesiąca + kafle gatunków jako komponent, nieumieszczony na hubie.
  - D6: strzałki galerii i lightboxa → kwadratowe z ikoną SVG, obecny rozmiar, bez ramki 3D; ukryty scrollbar w mobilnym rzędzie opinii; strzałki 52px w komponencie slidera, nieużywane do FA-7.04.
- **2026-12-06, tj — dodatki do tego PR:** (1) poprawić `docs/design/iceland-2026-12/STYLE.md`: §1/§5 wypełnienie głównego przycisku `#D9703F` (jedyny wyjątek), §3 ciemne zdjęcie liczy się jak ziarno dla ramki przycisku, §6 sposób liczenia „2–4 miejsc” (D3) — tylko te linie. (2) komponenty bez konsumenta (slider, wybór miesiąca + kafle gatunków, sekcja split, portret przewodnika) wyrenderować na tymczasowej lokalnej stronie z danymi z fixture, zrzuty 1440 i 390 do `.playwright-mcp/fa-7.03/`, ścieżki w raporcie; strony nie commitować; jeśli to > ~30 min — stop i powiedzieć.
- **2026-12-06, tj — decyzje N1–N4 (review PR #229):**
  - N1: pomarańczowy pasek CTA w artykule bloga zostaje `#D9703F`; pasek dopisany do linii wyjątków w STYLE §1 (ten sam powód co D1).
  - N2: układ 3+1 galerii oferty przy czterech zdjęciach nie jest poprawiany w tym PR; zostaje w `docs/deferred-tasks.md`, tj zaplanuje osobne małe zadanie.
  - N3: wyjątek map w STYLE §1 poszerzony z kolorów wód na „kolory map” (wody i ląd).
  - N4: `/guides` i profil przewodnika zostają z pełnymi nazwami w tym PR; wiersz w `docs/deferred-tasks.md` (karta tripu pokazuje imię, a linkuje do profilu z pełną nazwą — do decyzji).
  - Przyjęte wybory agenta: tekst `#FDFAF7` na pomarańczowych przyciskach na ciemnym tle; portrety przy 1–3 przewodnikach na hubie zachowują rozmiar z rzędu czterech.
- 2026-12-06, tj (wf-review): accepted, PR #229. Proven: CI green on 71f326e (check, db, knip, secrets); palette grep — 7 off-palette colours, all covered by STYLE exceptions after N1/N3; diff clean on the inquiry → offer → deposit path. Screenshots viewed by tj on the PC. Known gap: offer gallery 3+1 with four photos (deferred, N2).

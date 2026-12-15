---
id: FA-7.15
title: Mapowanie treści experience'ów na sekcje — generator, pliki treści 19 stron i lista braków; bez bazy i bez zmian na stronie
stage: 7
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-web
branch: feat/fa-7.15-content-mapping
pr: https://github.com/tj0517/Fjordanglers/pull/253
depends_on: []
blocked_by_questions: []
touches_db: false
touches_prod: false
estimate_h:
owner: tj
---

# FA-7.15 — Mapowanie treści experience'ów na sekcje

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md` — konwencje kodu
- `docs/tasks/_cms-tory.md` — kontrakt między torami; na nim opierasz format plików, bo FA-7.11–7.13 powstają w tym samym czasie
- `docs/design/iceland-2026-12/PAGES.md` — „Zasady”: FA nie jest organizatorem, bez dostępności, same imiona, puste pole = nic
- `src/lib/landing/section-types.ts`, `src/lib/landing/editor.ts` — schematy sekcji i limity pól
- `getExperienceV2` w `src/lib/supabase/queries.ts`, `src/app/experiences/[slug]/_v1/ExperienceV1.tsx`, `_v2/ExperienceV2.tsx` — które pola oferty są dziś na stronie
- `scripts/upload-landing-photos.mjs` — wzorzec skryptu zdjęć uruchamianego przez tj

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Treść wszystkich 19 nowych stron jest gotowa w plikach, zanim powstanie panel, który je przyjmie.
Nic nie ginie po cichu i nic nie jest dopisane: czego brakuje albo co się nie mieści, trafia na listę
dla Krzycha. Zadanie nie potrzebuje lokalnej bazy ani innych torów.

## Zakres
- [ ] Odczyt z prod (SELECT, read-only MCP, do raportu): 20 aktywnych ofert (16 v2, 4 v1 na 2026-12-15), ich pola treści, opcje, zdjęcia. Eksport do `data/cms/source/` zawiera **wyłącznie** pola widoczne dziś publicznie. Repo jest publiczne: bez `experience_prices`, `guide_price_override_cents`, `guide_private` i danych kontaktowych.
- [ ] Tabela mapowania „pole oferty → sekcja i pole → co, gdy puste lub za długie”, wspólna dla v1 i v2. STOP: akceptacja tj, zanim powstaną pliki 19 stron.
- [ ] Generator `scripts/cms-content/`: źródło + mapowanie + ręczne poprawki z osobnego pliku → `data/cms/experiences/<slug>.json`. Ponowne uruchomienie daje ten sam wynik i nie gubi poprawek.
- [ ] Wspólne treści wydzielone raz: „How booking works” i kalendarze sezonu per region. Strony dzielą kalendarz tylko, gdy ich miesiące się zgadzają; rozbieżność → lista braków.
- [ ] SEO: tytuły > 60 i opisy > 160 znaków skrócone z zachowaniem głównej frazy; na liście stara i nowa wersja obok siebie.
- [ ] Zdjęcia: plan kopiowania (skąd, dokąd według kontraktu, alt, galeria do 12, reszta do sekcji lub „do wyboru”) i skrypt z `--dry-run`, który niczego nie nadpisuje i niczego nie usuwa. Skrypt nie jest uruchamiany na prod w tym zadaniu.
- [ ] `docs/ops/cms-przeglad-experience.md`: na stronę — braki, skrócone teksty, decyzje, miejsce na link do podglądu i „zaakceptowane”.

## Gotowe, gdy
- [ ] 19 plików treści; test przepuszcza każdą sekcję przez schemat jej typu i limity strony; red proof: za długi tytuł i nieznany typ odrzucone. Typ `offer_prices` sprawdzany według kontraktu.
- [ ] Wynik skryptu porównania wklejony: każde niepuste publiczne pole treści każdej oferty jest w pliku strony albo na liście braków — 0 pozycji „nie wiadomo”.
- [ ] Generator uruchomiony dwa razy → `git diff` pusty.
- [ ] W plikach treści: 0 nazwisk przewodników, 0 zaślepek, 0 obietnic dostępności, 0 cen przewodnika (grep + wynik).
- [ ] `--dry-run` zdjęć: każdy plik źródłowy istnieje (kod 200), liczba i rozmiary wypisane, ścieżki docelowe zgodne z kontraktem.
- [ ] CI na head PR zielone — lista wklejona.

## Znane problemy w danych (odczyt 2026-12-15 — sprawdzić, nie ufać)
- `fishing-alta-norway-toni` i `fishing-swedish-lapland-kalix`: cena „od” 1 EUR. Prawdziwą wpisuje tj lub Krzychu w ofercie przed przełączeniem.
- `fishing-gulf-of-finland-tomi`: brak przypiętego przewodnika. Przewodnik oferty Punta Arenas jest ukryty, więc portret się nie pokaże.
- 16 z 20 tytułów i 18 z 20 opisów SEO ponad limit; 8 galerii ma ponad 12 zdjęć; 8 zdjęć spoza Storage.
- Bez FAQ: Punta Arenas, Magallanes, Coyhaique, `berra-mardh…`, `joakim-aberg…`. Nie wymyślać pytań.

## Poza zakresem
- Zapis do bazy i Storage, podglądy, Coyhaique → FA-7.16.
- Nowe typy sekcji, panel, trasy → FA-7.11–7.14. Zmiany w `src/` poza testem plików treści.
- Coyhaique nie dostaje pliku treści (decyzja tj). 6 szkiców i oferty Islandii — pominięte.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Po tabeli mapowania: akceptacja tj przed wygenerowaniem 19 plików.
- Na prod wyłącznie SELECT. Przed pierwszym commitem eksportu: lista kolumn do wglądu tj, bo repo jest publiczne.

## Weryfikacja
```
pnpm typecheck && pnpm lint && pnpm knip && pnpm test run
```

## Notatki z realizacji
- 2026-12-15, tj: Claude mapuje aktualne dane na nowe sekcje i tworzy strony, Krzychu przegląda.
- 2026-12-15, tj: eksport robi skrypt tylko do odczytu, kluczem publikowalnym (publishable) przez publiczne REST API, wyłącznie GET; poza nim na prod tylko SELECT przez MCP i `--dry-run` zdjęć (publiczne URL-e).
- 2026-12-15, tj: przewodnik zawsze pochodzi z oferty; sekcja `guide_portraits` w pliku tylko zaznacza miejsce (`items: []`), bez id przewodnika.
- 2026-12-15, tj: zatwierdzone — lista kolumn eksportu (do commitu), `scripts/cms-content/MAPPING.md` i rekomendacje:
  A) ceny opcji nie trafiają na nowe strony; „ceny opcji czytane z oferty w chwili renderu” (Berra, Joakim) → `deferred-tasks.md` dla FA-7.13;
  B) 16 opcji `variant`, których v2 dziś nie pokazuje, zostaje poza eksportem i stronami;
  C) „How booking works” = wspólna sekcja z tekstem stron Islandii; w plikach odwołania (`shared`, `season_calendar`), nie kopie;
  D) zdjęcie Kalix 11,84 MiB → „za duże, przekonwertować przed użyciem”, skrypt je pomija;
  E) CTA „Check availability” zostaje (jak na Islandii), etykiety CTA poza grepem dostępności.
- 2026-12-15, tj: dodatkowo — treści przewodnika (bio, lata doświadczenia, języki, ocena Google, „Guide speaks”) nie są eksportowane ani kopiowane; w przeglądzie wpis „tracone przy przełączeniu” per strona (tylko nazwy pól) + `deferred-tasks.md` dla FA-7.13. Kwoty i waluty w wolnym tekście zostają bez zmian, lista trafień per strona w przeglądzie. `location_area`/`location_spots` na liście braków z nazwy.
- 2026-12-15, tj (druga runda PR #253): decyzje 1 i 2 z raportu — rekomendacje zostają; pusta sekcja przewodnika (`items: []`) → FA-7.11 (PR #254), nie FA-7.13. Eksport obejmuje też `species_details[].peak_months` (dopisane do listy kolumn): najlepsze miesiące gatunku w kalendarzu = jego własny szczyt; gatunek bez własnego szczytu — reguła jak dotąd (szczyt oferty w jego miesiącach). Gatunek bez własnych `season_months` nie trafia do kalendarza (lista braków), jego karta gatunku zostaje. Janne `includes.5`: wraca posiłek / pakiet na jednodniowej wycieczce (≤200 zn.). Taupo: bez „• ” w liniach included / not included.
- 2026-12-15, tj: North Island — opcja A + D: strona bez kalendarza (żaden gatunek nie ma własnych miesięcy); `season_months` i `peak_months` oferty na liście braków; fakt „season Oct–May”, karty lotniska i noclegu oraz tekst sezonu bez zmian. W przeglądzie dwa pytania do przewodnika: miesiące dobre/najlepsze dla Rainbow Trout, Brown Trout i Kingfish; czy prowadzi w czerwcu–sierpniu (oferta Oct–May, a tekst nazywa zimę „signature period”). Teksty bez zmian.
- 2026-12-15, tj: accepted, PR #253 at 07f80a0c. Proven: 19 content files pass the schemas and limits, 0 unknown of 2,765 fields, generator repeatable, 18 calendars match prod species months and peaks, CI green. The real photo copy is FA-7.16.

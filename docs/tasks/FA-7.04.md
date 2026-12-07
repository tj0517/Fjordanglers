---
id: FA-7.04
title: `/iceland/day-trips` — wspólne sekcje stron Islandii + strona wg makiety, formularz przypina zapytanie do wybranej oferty, treść startowa migracją (strona ukryta)
stage: 7
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-web
branch: feat/fa-7.04-iceland-day-trips
pr: https://github.com/tj0517/Fjordanglers/pull/230
depends_on: [FA-7.01, FA-7.03]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 14
owner: tj
---

# FA-7.04 — `/iceland/day-trips` + wspólne sekcje

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (zwłaszcza 3, 5)
- `docs/03-conventions.md` — konwencje kodu i migracji
- `docs/design/iceland-2026-12/PAGES.md` — „Zasady, których nie wolno złamać”, §2 `/iceland/day-trips`, „Zaślepki”, „Zdjęcia”
- `docs/design/iceland-2026-12/mockups/iceland-day-trips.html` — **źródło prawdy** treści i kolejności sekcji
- `docs/design/iceland-2026-12/STYLE.md` + komponenty z FA-7.03
- `docs/tasks/FA-7.01.md`, `FA-7.02.md` — model, rejestr typów sekcji, panel
- `src/components/experience-v2/*` (`offer-widget.tsx`, `offer-inquiry.tsx`, `offer-how-it-works.tsx`, `offer-included.tsx`, `offer-bring.tsx`, `offer-day.tsx`, `offer-reviews.tsx`) — sidebar, formularz i sekcje oferty v2; reużyj, nie kopiuj
- `src/app/api/inquiries/route.ts` + akcja formularza oferty v2 — jak zapytanie dostaje `experience_page_id`, `page_slug`, `landing_path`
- `src/components/testimonial-banner.tsx`, tabela `testimonials` — opinie
- `docs/01-architecture.md` §3–4 — zdarzenia przy zapytaniu
- `docs/04-open-questions.md` O-56 (c), O-59

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Pierwsza strona Islandii działa na produkcji jako strona ukryta, gotowa do włączenia przez tj w panelu: `/iceland/day-trips` w kolejności sekcji z makiety, złożona z typów sekcji, które posłużą też pozostałym stronom (hero v2 z galerią, karty tripów, „At a glance”, przewodnicy na ziarnie, kroki rezerwacji, Included/Not included, cena, opinie, „Where it is, and when” z wyborem miesiąca, FAQ, formularz, „Want more than one day?”, „From the journal”). Zgodnie z O-56 (c) formularz przypina zapytanie do oferty konkretnego przewodnika (wybór „Classic / Big fish / Premium” albo przewodnika), więc zapytanie wchodzi w zwykły lejek z `experience_page_id`. FA pozostaje pośrednikiem: każda karta mówi, czyja to oferta.

## Zakres
- [ ] Odczyt stanu: makieta (lista sekcji → typ sekcji → istniejący komponent v2/site/nowy, w raporcie); oferty Islandii na prod (`SELECT slug, page_version, status FROM experience_pages WHERE country='Iceland'` — wklej); jak formularz v2 zapisuje zapytanie.
- [ ] Typy sekcji w rejestrze (schemat zod + komponent) potrzebne tej stronie; reużywalne (nazwy bez „iceland”). Przewodnicy wskazywani po id z `guides` — imię, zdjęcie i baza z profilu, **same imiona**.
- [ ] Hero v2 (← Iceland, okruszki, H1, opis, galeria 1+4, „Show all photos”) + sidebar z ceną „from” i CTA.
- [ ] Formularz: wybór oferty (element sekcji wskazuje `experience_pages`), zapis przez istniejącą ścieżkę zapytań z `experience_page_id`, `page_slug`, `landing_path`; zdarzenie jak przy formularzu oferty v2. Copy „Deposit once confirmed”. Bez dostępności.
- [ ] Mapa wód: miejsce w sekcji „Your guides” zarezerwowane (sekcja bez mapy renderuje się poprawnie) — mapa w FA-7.05.
- [ ] Migracja z danymi: strona `iceland/day-trips` (`visible = false`) + sekcje z copy z makiety; zaślepki (`[PRICE]` itd.) jako **puste pola**, nie tekst. Ten sam zestaw w `supabase/seed.sql` dla lokalnego stacku.
- [ ] Skrypt wgrywający zdjęcia startowe z `docs/design/iceland-2026-12/assets/` do bucketu `landing` (ścieżki zgodne z danymi z migracji); uruchamia tj (prod) — agent tylko lokalnie.
- [ ] Mobile: siatki → 1 kolumna; dolny pasek CTA jak oferta v2.

## Gotowe, gdy
- [ ] Zrzuty `/iceland/day-trips` (lokalnie, podgląd admina) desktop 1440 + mobile 390 obok plansz makiety — wklejone.
- [ ] `curl` HTML strony: brak `[` + wielkich liter zaślepek (`grep -cE '\[[A-Z ,/]+\]'` = 0) i brak nazwisk przewodników z makiety — wynik wklejony.
- [ ] `grep -rn` po 3 charakterystycznych zdaniach makiety w `src/` = 0 (copy tylko w migracji/seedzie) — wklejone.
- [ ] Test: wysłanie formularza tworzy zapytanie z `experience_page_id` wybranej oferty, `page_slug = 'iceland/day-trips'` i zdarzeniem; formularz bez wybranej oferty — zachowanie wg decyzji w raporcie; nieistniejąca oferta odrzucona (red proof).
- [ ] Ukryta strona: `curl` bez podglądu = 404 (lokalnie, po migracji).
- [ ] Ścieżka zapytanie → oferta → depozyt: testy formularza oferty v2 i API zapytań zielone bez zmian asercji.
- [ ] CI na head PR zielone — lista wklejona.
- [ ] Zrzut edycji sekcji z listą elementów w /admin/pages (pierwszy prawdziwy typ z items; przeniesione z FA-7.02, decyzja tj 2026-12-06)

## Poza zakresem
- Mapa wód → FA-7.05.
- Pozostałe strony Islandii → FA-7.06–7.08.
- Włączenie strony, uzupełnienie cen i podmiana zdjęć `PLACEHOLDER-*` → tj w panelu (O-59: zgody na zdjęcia przed włączeniem).
- Linki z huba `/iceland` do podstron → przy włączaniu stron (osobna decyzja tj).
- Zmiany modelu ofert (`experience_pages`) i edytora ofert.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Stan bazy ustalasz bieżącym odczytem, nigdy z pamięci, notatek ani pliku typów.
- Migracja z danymi na prod wyłącznie przez `deploy-db.yml` (zatwierdza tj); kolejność migracja → kod (`docs/05-agent-operations.md` §3).
- Wgranie zdjęć do Storage na prod robi tj skryptem — agent nie uruchamia go na prod.
- Dowód formularza tylko z flagami fake (`RESEND_DEV_FAKE=1`) i na lokalnym stacku; żadnego wysłania formularza na prod.

## Weryfikacja
```
pnpm typecheck && pnpm lint && pnpm test
curl -s http://localhost:3000/iceland/day-trips?preview=1 | grep -cE '\[[A-Z ,/]+\]'
```

## Notatki z realizacji
- **2026-12-06, tj (/wf-plan „strony Islandii”):** O-56 → (c) strona z sekcji, formularz wskazuje ofertę przewodnika; treść startowa migracją, strona ukryta; wspólne sekcje budowane przy tej stronie (mniej zadań); publikacja strona po stronie, day-trips pierwsza.
- **2026-12-06, tj (decyzje do promptu):** P1 — w walidacji `page_slug` API zapytań dozwolony ukośnik, wartość `iceland/day-trips` (zmiana tylko tej reguły + test, że inne znaki dalej są odrzucane). P2 — sprawdzenie HTML przez zalogowany podgląd admina (`/iceland/day-trips/preview`) zapisany Playwrightem; regex poszerzony do `\[[A-Z][^]]*\]`. P3 — jeden PR; `migrate-prod` (deploy-db.yml) po merge'u, uruchamia tj; scalony kod musi działać bez wiersza strony (404, bez błędu). P4 — wskaźniki ofert w elementach formularza/kart tripów puste w migracji; tj ustawia je w panelu.
- **2026-12-06, tj (decyzje D1–D8 po odczycie stanu):** D1 (A) wybór oferty w formularzu wymagany, nic nie jest zaznaczone z góry; „Check dates” na karcie tripu zaznacza ofertę tej karty. D2 (A) bez skonfigurowanych ofert sekcja formularza nie jest rysowana na stronie publicznej, podgląd admina pokazuje ostrzeżenie; CTA zostają. D3 (B) wszystko oznaczone `[CONFIRM]` albo z dziurą jest pomijane; wartość `[CONFIRM]` = puste pole; pytanie FAQ z pustą odpowiedzią pominięte; każdy pominięty fragment dosłownie w PR. D4 (A) formularz v2 bez zmian + wybór oferty nad nim; „Where are you staying?” i sprzęt jako pola wspólnego formularza → deferred (osobne zadanie, zmienia ścieżkę zapytań). D5 (A) opcjonalny tekst „Waters” per przewodnik w sekcji, oznaczony jako tymczasowy; Brynjar z makiety, reszta pusta; deferred dla FA-7.05: wyprowadzić z tabeli `waters` i usunąć pole. D6 (A) bez „From the journal” teraz; artykuł zostaje kartą w „Want more than one day?”; typ kart bloga w FA-7.07. D7 (A) ostatni okruszek = H1, bez zmiany schematu. D8 (B) w panelu lista wyboru aktywnych ofert i przewodników po imieniu (z tytułem oferty); zapis dalej sprawdza na serwerze, że id istnieje i jest aktywne. Domyślne propozycje agenta przyjęte z uwagami: ceny jako centy + waluta, USD z makiety, waluta edytowalna w panelu (oferty są w EUR — rozbieżność USD/EUR do „Needs a decision” w PR); pusta sekcja opinii nie rysuje niczego (bez osieroconego nagłówka) — pokazać w podglądzie bez aktywnej opinii; przewodnik bez miasta = karta bez linii bazy (nie pusta linia).
- **2026-12-06, tj (stos lokalny):** A — restart stosu z `storage-api` na czas lokalnego wgrania zdjęć skryptem i zrzutów ze zdjęciami (zdjęcia stron żyją w buckecie `landing`), potem powrót do odchudzonego stosu (`-x …,storage-api,…`). Wykonane: po zrzutach i buildzie stos znowu bez `storage-api`.
- **2026-12-07, tj (decyzje z PR #230, „Needs a decision”):** (1) USD/EUR — zostaje jak w migracji; tj przełączy stronę na EUR w panelu przed jej włączeniem. (2) „$1,000” — zostaje jak w migracji; tj potwierdzi z przewodnikami albo wyczyści w panelu przed włączeniem strony. (3) „Licence and gear included” — zostaje jak w migracji; tj poprawi w panelu, gdy licencja i sprzęt zostaną potwierdzone.
- 2026-12-07, tj (wf-review): accepted, PR #230. Proven: CI green on 07879cc (check, db, knip, secrets); inquiry API and v2 form tests pass with no existing assertion changed; migration is data-only, page hidden, offer pointers empty, no placeholders or surnames; mockup copy absent from src/. Screenshots viewed by tj on the PC. Open for tj after merge: migrate-prod, photo upload, panel (offers, prices and currency, testimonial, placeholder photos and their alt texts).

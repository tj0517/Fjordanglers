---
id: FA-A.33
title: Poprawki nowego panelu — przewodnicy na stronach, profil przewodnika, bez lokalizacji, bez ramki na zdjęciu kraju, zmiana adresu
stage: A
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.33-panel-fixes
depends_on: [FA-A.16, FA-A.31]
pipe: D
blocked_by_questions: []
touches_db: false
touches_prod: false
estimate_h: 12
owner: tj
---

# FA-A.33 — Poprawki nowego panelu: strony i przewodnicy

**Priorytet: pierwsze w kolejce.** Wchodzi do `main` przed fazą 2 FA-A.32 (nowy wygląd panelu).

## Kontekst — przeczytaj przed startem
- `CLAUDE.md`, `docs/03-conventions.md`, `docs/05-agent-operations.md` (§9 tory)
- `docs/tasks/FA-A.30.md`, `docs/tasks/FA-A.31.md` — sekcja Pages, lokalizacja, nowe strony
- `docs/tasks/_cms-tory.md`, „Kontrakt między torami" — reguła przewodników, którą to zadanie zmienia
- `packages/db/src/shared/landing/experience-cms.ts` — `withOfferData`, `pageWithOffer`: tu ginie wybór przewodników
- `packages/db/src/cms/hub-page-write.ts` i `packages/db/src/shared/landing/new-page.ts` — tworzenie i kopiowanie stron
- `apps/web/src/components/destination-hub/hub-page-view.tsx` — `HubHero`, ramka faktów na zdjęciu
- `apps/admin/src/components/pages/` — drzewo stron, formularz nowej strony, pole lokalizacji
- `docs/tasks/FA-A.10.md`, `FA-A.11.md`, `FA-A.16.md` — pola wewnętrzne, karta, zdjęcia i pliki przewodnika
- `apps/web/src/actions/admin.ts` (`createBetaGuide`, `updateGuide`, `adminSetGuideStatus`), `apps/web/src/lib/guide-slug.ts`,
  `apps/web/src/components/admin/create-guide-form.tsx`, `edit-guide-form.tsx` — dzisiejszy profil w starym panelu
- `apps/web/src/app/(public)/guides/[id]/page.tsx` — które pola profilu widzi klient
- `packages/db/src/shared/cms/change.ts`, `apps/admin/src/lib/cms/public-site.ts` — jak panel każe stronie się odświeżyć

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Krzychu i tj budują strony i prowadzą przewodników w nowym panelu. Dziś wybrani przewodnicy nie pojawiają się na
stronach, profilu przewodnika nie da się tam zrobić ani opublikować (stary panel jest dla Krzycha zamknięty),
panel sam przypisuje stronom lokalizacje, na zdjęciu strony kraju wisi niechciana ramka z danymi, a adresu strony
nie da się poprawić. Po zadaniu wszystko to działa w nowym panelu, bez starego.

## Dlaczego przewodnicy się nie pokazują (odczyt kodu i prod, 2026-12-22)
To nie jest kwestia potwierdzania pól w nowym panelu Guides. Są dwie przyczyny w kodzie i jedna w danych:

1. **Strona oferty (`kind = experience`) ignoruje wybór z panelu.** `withOfferData` zastępuje listę z sekcji
   przewodnikami przypiętymi do oferty (`experience_guides`). Gdy oferta nie ma przypiętych, lista jest pusta
   i sekcja znika bez komunikatu. Edytor mimo to pozwala wybrać przewodników i zapisuje ich.
   Prod: 6 publicznych stron Nowej Zelandii ma zapisany wybór i pustą listę w ofercie: `1`, `adventure-days`,
   `half-and-full-day-trips`, `multi-day-trips`, `north-island`, `saltwater-fly-fishing`. Na żadnej z nich
   publiczny HTML nie ma sekcji `guide_portraits`.
2. **Nowa strona z oferty i duplikat strony oferty gubią wybór.** `createPageFromOffer` i `duplicatePage` biorą
   przewodników z oferty (`offerShownGuides`), nie z kopiowanej strony. Strona oferty `patagonia-puerto-natales`
   ma wybranego przewodnika, oferta żadnego. Z tej oferty powstały 4 strony w Patagonii; 3 mają dziś pustą
   listę: `sea-run-brown-trout`, `brown-brook-trout-fly-fishing-patagonia-chile`,
   `lake-fly-fishing-boat-puerto-natales`.
3. **Lista wyboru zawiera tylko przewodników aktywnych i nieukrytych.** 5 dodanych 20 XII ma stan `pending`
   i jest ukrytych, więc nie da się ich wybrać. Nowy panel nie ma jak ich opublikować: to część C.

## Jak to ma wyglądać
**A. Przewodnicy na stronach.** Kogo wybrano w sekcji „Your guides", ten jest na stronie, na każdym rodzaju strony,
w tej kolejności. Strona oferty bez wyboru pokazuje przewodników oferty, jak dziś. Gdy sekcja jest włączona, a nikt
by się nie pokazał, edytor strony mówi to wprost.

**B. Porządki.** Lokalizacja znika z listy stron, nagłówka strony i formularza nowej strony; nic jej samo nie
przypisuje. Lista: kraj → strony, strona kraju na górze, reszta po tytule. Ze zdjęcia strony kraju, we wszystkich
krajach, znika ramka Season / Best months / Species / Guides / Trips from. Zostają okruszki, tytuł, opis i przyciski.

**C. Profil przewodnika.** Osobny ekran `/guides/[id]/profile`, na karcie jeden link „Public profile"; nowy
przewodnik pod `/guides/new`, przycisk na liście. Dla `admin` i `staff`.
```
← Daryl
Public profile                            Not on the site   [Show on the site]
  Name · Profile address /guides/… · Country · Base (city)
  Photo · Cover photo · Background photo
  About · Languages · Species · Years of experience
  Instagram · YouTube
                                          [Save]
```
- Nowy przewodnik startuje niewidoczny dla klientów; wymagane są tylko imię i kraj.
- „Show on the site" / „Hide from the site" to jeden przełącznik. Bez adresu profilu panel odmawia i mówi, czego
  brakuje. Adres jest podpowiadany z imienia i kraju; publicznego profilu nie da się przeadresować.
- Ukrycie przewodnika, który jest na stronach, najpierw wymienia te strony i pyta o potwierdzenie.
- Profil publiczny i pola wewnętrzne karty są niezależne: potwierdzanie pól nie decyduje o widoczności na stronie.

**D. Adres strony (nieobowiązkowe, na końcu).** W nagłówku strony `/<kraj>/<strona>` można zmienić adres, dopóki
strona nigdy nie była publiczna. Potem adres jest tylko do odczytu, z powodem.

**E. Strona pod krajem nie należy do oferty (dodane po review, 22 XII).** Uwaga „usunąć przypisywanie do lokalizacji i żeby
nie było automatycznego przypisywania" dotyczyła przypisania strony do **oferty**. Część B zostaje. Zasada tj: wszystko jak na
Islandii, czyli kraj → strony, każda z własnymi sekcjami, przewodnikami i cenami, bez oferty (`experience_id = NULL`).

**F. „Get my suggestion" jako sekcja współdzielona** (prośba tj, 22 XII). Zmienia listę z FA-7.12.

**G. „Get my suggestion" na stronie kraju i oferty** (tj, 22 XII). API odpowiadało 404 i zapytanie przepadało, bo znało tylko
adresy `<kraj>/<strona>`.

## Zakres
Kolejność A → B → C → D, osobne commity. D odpada bez pytania, jeśli wymagałoby migracji; wpisz to wtedy w raport.

- [ ] Odczyt bieżącego stanu: powtórz odczyt prod z sekcji wyżej (tylko SELECT) i `curl` tych stron; kolumny i
      reguły `guides` (`guides_active_requires_slug`, `audit_guides`); wynik w raporcie

**A**
- [ ] `experience-cms.ts`: niepusta lista w sekcji wygrywa, pusta → przewodnicy oferty
- [ ] Strona z oferty i duplikat: najpierw przewodnicy zapisani na kopiowanej stronie oferty, potem przewodnicy
      oferty. Duplikat z **inną** ofertą dalej startuje z przewodnikami tamtej oferty (tj 2026-12-19); od części E nie ma takiego duplikatu
- [ ] Komunikat w edytorze przy włączonej sekcji, która nikogo nie pokaże
- [ ] `_cms-tory.md`: nowa reguła w miejsce „zawsze z oferty, nigdy w sekcji"

**B**
- [ ] Lokalizacja usunięta z `apps/admin` i `packages/db` razem z testami tylko dla niej: `location-field.tsx`, pole
      w `new-page-form.tsx`, grupy w `page-tree.tsx`, `setLandingPageLocation`, `getPageLocationChoice`,
      `LocationSchema`, zapis przy tworzeniu i kopiowaniu. Kolumna `landing_pages.location` zostaje w bazie
      nieużywana; wiersz w `docs/deferred-tasks.md` o jej usunięciu migracją
- [ ] Ramka faktów usunięta z `HubHero`. Dane zostają tam, gdzie czyta je coś innego (m.in. strona główna)
- [ ] Testy e2e, które sprawdzały „Best months" na stronie kraju albo grupy lokalizacji, sprawdzają coś, co dalej widać

**C**
- [ ] Zapisy (utwórz, edytuj, pokaż, ukryj) w `packages/db/src/guides/`, zasady adresu w `packages/db/src/shared/guides/`.
      Jedna kopia: stary panel woła to samo z `requireAdmin()`, nowy z `requireStaff()`
- [ ] „Pokaż" ustawia naraz `status = active` i `is_hidden = false` (dziś żaden kod nie odkrywa ukrytego przewodnika)
- [ ] Każdy zapis zostawia w `audit_log` id osoby (wyzwalacz `audit_guides` przy zapisie serwisowym ma `changed_by = null`)
- [ ] Zdjęcia: wybór z `guide_photos` albo wgranie ścieżką z FA-A.16
- [ ] Po zapisie odświeżają się: profil, lista `/guides`, sitemapa i strony, które tego przewodnika pokazują
- [ ] Oba ekrany przez `staffPage()`

**D**
- [ ] Akcja z `requireStaff()`: tylko `kind = 'page'` z `first_published_at IS NULL`, reguły adresu jak przy tworzeniu,
      wiersz w `audit_log`; tekst „It cannot be changed later." poprawiony

**E** (bez migracji)
- [x] E1. „From an experience" i „Duplicate" kopiują treść i zapisują `experience_id = NULL`; z formularza znika „Linked experience"
- [x] E2. Kopia ma przewodników strony źródłowej, a gdy ona nikogo nie ma, przewodników oferty; tabela cen oferty → pusta lista
      cen; `offer_id` w sekcjach puste
- [x] E3. Usunięte warianty `same`/`other`, `publicPageOfOffer`, `takenBy` i ich testy
- [x] E4. Bez zmian: indeks w bazie, przekierowania, strony `/experiences/…` (osobne zadanie)

**F**
- [x] F1. `suggestion` usunięte z `NON_SHAREABLE_SECTION_TYPES`; reszta listy bez zmian
- [x] F2. Zapytanie ma `page_slug` strony, na której stoi formularz, nie sekcji
- [x] F3. „Save as shared" i dodanie wspólnej sekcji do strony działa dla tego typu

**G**
- [x] G1. `getLandingInquiryTarget` zna też `<kraj>` i `experiences/<oferta>`; warunki bez zmian (strona i sekcja widoczne, oferta aktywna)
- [x] G2. Ze strony kraju: bez oferty, kraj z huba o jednym kraju. Ze strony oferty: z tą ofertą. `page_slug` = adres strony
- [x] G3. Czytelnicy `page_slug` sprawdzeni (wynik w notatkach)

## Gotowe, gdy
- [x] (E) Testy, najpierw czerwone: dwie strony z jednej oferty naraz publiczne; nowa strona i duplikat z `experience_id IS NULL`;
      publikacja nie zmienia adresu `/experiences/<oferta>`; zapytanie z takiej strony ma jej `page_slug` i nie ma oferty
- [x] (F) Test, najpierw czerwony: ta sama wspólna sekcja na dwóch stronach → dwa zapytania, każde z własnym `page_slug`
- [x] (G) Testy, najpierw czerwone: zapytanie ze strony kraju i oferty; odmowa dla strony ukrytej, bez sekcji, z innym
      `form_type`, z nieaktywną ofertą i dla nieznanego adresu
- [ ] Test: strona oferty z wyborem w sekcji i ofertą bez przewodników rysuje wybranych, w kolejności z sekcji;
      **czerwony na kodzie z `main`** (wynik wklejony)
- [ ] Test: pusta sekcja rysuje przewodników oferty; gdy oba są niepuste, wygrywa sekcja; nieaktywny albo ukryty się nie rysuje
- [ ] Test: strona z oferty i duplikat strony oferty zachowują przewodników źródła; czerwony na `main`
- [ ] Test: włączona sekcja bez nikogo do pokazania daje komunikat w edytorze; z przewodnikiem nie daje
- [ ] `git grep -niE "PageLocation|LocationField|LocationSchema|hub-facts" -- apps packages` = 0 trafień; nowa strona
      z oferty z regionem ma `location IS NULL` (test)
- [ ] e2e jako `staff`: nowy przewodnik → profil ze zdjęciem → Show on the site → wybrany w „Your guides" → widać go
      w HTML strony publicznej, a `/guides/<adres>` odpowiada 200; to samo dla istniejącego `pending` i ukrytego
- [ ] Na czerwono: pokazanie bez adresu, zajęty i źle zapisany adres, zmiana adresu publicznego profilu — odmowa bez zapisu
- [ ] Na czerwono: niezalogowany, `angler` i `guide` odrzuceni przez każdą nową akcję, nic nie zapisane
- [ ] Test: ukrycie wymienia strony przewodnika i zdejmuje go z ich HTML; każdy zapis ma w `audit_log` id osoby
- [ ] Test: zapis profilu nie zmienia `guide_field_values`, a potwierdzenie pola nie zmienia `guides`
- [ ] (D) Na czerwono: strona kiedyś publiczna, strona kraju i oferty, adres zajęty i zarezerwowany — odmowa bez zapisu,
      także gdy publikacja nastąpi w trakcie zmiany
- [ ] Zrzuty 1440 i 390 px w `docs/proofs/FA-A.33/`: strona kraju, lista Pages, profil, nowy przewodnik
- [ ] Testy starego panelu przewodników bez zmiany asercji; CI na ostatnim commicie PR zielone
- [ ] Po wdrożeniu: `curl` 6 stron Nowej Zelandii ma `data-section-type="guide_portraits"` (wynik wklejony)

## Poza zakresem
- Dane na prod: wybór przewodników na 3 pustych stronach Patagonii i publikację 5 przewodników robi Krzychu w panelu
- Przypinanie przewodników do ofert i to, do kogo trafia zapytanie: bez zmian, dalej z oferty
- Zmiana adresu strony, która była publiczna (przekierowanie 301 i migracja) → wiersz w `docs/deferred-tasks.md`
- Usuwanie przewodnika, model rozliczenia i Stripe: zostają w starym panelu. Pola FA-A.10, aplikacja przewodników
- Migracje. Przeniesienie stron `/experiences/…` Nowej Zelandii i Patagonii pod kraj → osobne zadanie. Pola sezonu i gatunków w ustawieniach kraju. Nowy wygląd panelu, rama, menu i zakładki → FA-A.32
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- **Kolizja z FA-A.32 (tor A).** Przed startem i przed PR:
  `git fetch && git -C ~/fa-lane-a diff --stat origin/main -- apps/admin/src` oraz `git -C ~/fa-lane-a status --short`.
  Tor A zmienia już `apps/admin/src` → zrób część w `packages/**` i `apps/web/**`, a przed ekranami panelu zapytaj tj o kolejność.
- W `components/guides/**` i na karcie tylko dodania: link na karcie, przycisk na liście; ekrany profilu to nowe pliki.
- Nie ruszaj: `globals.css`, `(panel)/layout.tsx`, `panel-nav.tsx`, `sections.ts`, `components/inquiries/**` ani plików z PR #305 i #307
  (wspólne `docs/deferred-tasks.md` i `INDEX.md`: tylko własne wiersze).
- **Podgląd na żywo dla tj przed merge**: strona kraju, Pages, profil przewodnika.
- Potrzebna zmiana schematu dla A–C → STOP. Zapis na prod: żaden.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
npx knip
pnpm --filter @fa/admin test:e2e
git diff --stat origin/main...HEAD
```

## Notatki z realizacji
- 2026-12-22, uwagi z używania panelu przekazane przez tj: usunąć informacje na zdjęciu na stronie tytułowej; usunąć
  przypisywanie do lokalizacji, także automatyczne; przewodnicy nie pokazują się na nowych stronach; ręczna zmiana
  adresów mile widziana, ale niekonieczna; w nowym panelu nie da się modyfikować przewodników i robić ich profili.
- 2026-12-22, tj: jedno zadanie zamiast trzech.
- 2026-12-22, założenia, których tj jeszcze nie potwierdził (rozstrzyga na podglądzie): „strona tytułowa (na zdjęciu)" =
  strona kraju i ramka faktów na jej zdjęciu; układ ekranu profilu; profil niezależny od pól wewnętrznych.
- 2026-12-22, realizacja: część D zrobiona bez migracji. Czerwone wyniki (A na kodzie z `main`, D bez warunku w zapisie):
  `docs/proofs/FA-A.33/red.txt`; zrzuty 1440 i 390 px w tym samym katalogu.
- 2026-12-22, kolizja: przed ekranami panelu tor A nie miał zmian w `apps/admin/src`; o 13:24 doszedł commit `b5de9ac9`
  (54 pliki, m.in. usuwa `components/guides/ui.tsx`, z którego korzystają ekrany profilu). Kolejność rozstrzyga tj.
- 2026-12-22, odczyt prod z pierwszego punktu zakresu (SELECT, `curl`): wybrani w sekcji / przewodnicy oferty na 6 stronach NZ:
  `1` 1/0, `adventure-days` 2/0, `half-and-full-day-trips` 2/0, `multi-day-trips` 2/0 (i druga, pusta sekcja), `north-island` 2/0,
  `saltwater-fly-fishing` 2/0; w HTML żadnej z nich nie ma `guide_portraits`. `guides`: 29 aktywnych widocznych, 4 aktywnych
  ukrytych, 6 `pending` ukrytych bez adresu, 1 `suspended` ukryty bez adresu. `guides_active_requires_slug`: aktywny musi mieć
  niepusty adres; `audit_guides`: AFTER INSERT/UPDATE/DELETE, `audit_trigger_fn()`.
- 2026-12-22, e2e panelu na gałęzi: 50 z 52. Czerwone `inquiries.spec.ts:31` i `:71`; te same dwa, puszczone osobno na czystym
  `main` (`fe00d2e5`), padają tak samo (5 z 7 zielonych).
- 2026-12-22, review: poprawki wód po zmianie adresu, stron wymienianych przy ukrywaniu i testy wyścigów; czerwone wyniki w `red.txt`.
- 2026-12-22, część E, F i G: decyzje tj przekazane przez sesję review. Wcześniejszy plan z migracją (znacznik strony, funkcje SQL)
  odrzucony. Odczyt prod: 4 strony Patagonii i 4 Islandii mają `experience_id = NULL`, żadna sekcja nie ma `offer_id`;
  `/experiences/patagonia-puerto-natales` odpowiada 200 bez przekierowania.
- 2026-12-22, E: strona bez oferty nie przechodzi kontroli z FA-A.31 (oferta aktywna, widoczny formularz), tak jak strony Islandii.
  Strony przypisane wcześniej zachowują stare reguły; na prod nie ma żadnej. Cena zapisana w podsumowaniu strony oferty nie
  przechodzi do kopii, bo tamta strona jej nie pokazywała.
- 2026-12-22, F: zmienia decyzję z FA-7.12 (tj 2026-12-16), że formularza „suggestion" nie można współdzielić.
- 2026-12-22, G3: `getLandingPageTitle` (podpowiedź dla AI) zna teraz wszystkie trzy adresy; stary panel zapytań
  (`pageSourceLabel`, `headerTripFacts`) wypisuje adres bez zmian; nowy panel i Numbers `page_slug` nie czytają. Zapytanie
  z formularza oferty ma `page_slug` = sam slug oferty, a z „Get my suggestion" na tej stronie `experiences/<slug>`.
- 2026-12-22, weryfikacja po scaleniu `main` (z #305) i częściach E–G: typecheck, lint, knip bez błędów; testy: core 926, db 802,
  admin 393, ui 11 zielone, web 2949 zielonych i 1 czerwony, w kolejnych przebiegach inny (`inquiry-ai.test.ts`, `admin-access.test.ts`),
  każdy zielony w pozostałych: wiersze FA-A.05 i FA-7.19 w `deferred-tasks.md` (zegar PC). e2e panelu 51 z 52, czerwony
  `inquiries.spec.ts:31`, tak samo na czystym `main`. Rozstrzyga CI.
- 2026-12-23: zamknięte (tj). PR #315 na produkcji od 2026-12-22. Sprawdzone po wdrożeniu (`curl`): 6 stron Nowej Zelandii odpowiada 200, każda ma `data-section-type="guide_portraits"`.

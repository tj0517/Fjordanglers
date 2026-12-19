---
id: FA-A.30
title: Oferty w nowym panelu — drzewo hub → lokalizacja → strony, edytor sekcji bez zmian
stage: A
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-admin
branch: feat/fa-a.30-oferty-tree
pr: 275, 277
depends_on: [FA-A.04]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 6
owner: tj
---

# FA-A.30 — Oferty w nowym panelu

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (strażnik przy każdej mutacji, `.from()` tylko w warstwie danych)
- `docs/03-conventions.md`, `docs/05-agent-operations.md`
- `docs/tasks/_cms-tory.md` — kontrakt `landing_pages.kind` (page / hub / experience)
- `apps/web/src/app/admin/pages/**`, `apps/web/src/actions/landing.ts`, `apps/web/src/components/admin/landing/**` — dzisiejszy edytor sekcji
- `packages/db/src/landing-admin.ts` — lista i odczyt stron do edycji
- `apps/admin/src/app/(panel)/pages/page.tsx` — dziś pusta sekcja; `apps/admin/src/lib/panel-page.tsx`

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Krzychu (rola `staff`) i tj budują strony krajów i ofert w jednym miejscu w nowym panelu. Sekcja Pages,
dziś pusta, pokazuje każdy kraj, jego strony pogrupowane po lokalizacji i otwiera ten sam edytor sekcji,
który działa w starym `/admin/pages`. Krzychu robi tam całą robotę: edycja, podgląd, publikacja nowej
strony oferty, ustawienia kraju — bez dostępu do starego panelu. Zapisana zmiana jest na fjordanglers.com
od razu, choć panel i strona to osobne wdrożenia.

## Jak to ma wyglądać (uzgodnione z tj 2026-12-19)
- Menu: sekcja nazywa się dalej „Pages”. Widzą ją tj i Krzychu.
- Lista: kraj (hub) → lokalizacja → strony. Strona samego huba na górze swojego kraju. Każda strona: tytuł
  (h1), adres, stan. Strony bez lokalizacji w grupie „bez lokalizacji” na końcu kraju. Islandia nie ma strony
  huba w CMS, więc jej kraj zaczyna się od stron.
- Stan: zwykła strona i strona huba są widoczne albo ukryte. Strona oferty (`/experiences/…`) nigdy nie jest
  „ukryta”: jej stan mówi, czy na stronie jest nowa czy stara wersja.
- Wejście w stronę: dzisiejszy edytor bez zmian w zachowaniu — pola strony, sekcje, przewodnicy, cennik,
  formularz, zdjęcia, wspólne sekcje, kalendarze sezonu, wody na mapie.
- Lokalizacja: w nagłówku strony. Wybór z użytych już w tym kraju albo wpisanie nowej. Może być pusta.
- Pierwsze otwarcie: strony ofert są od razu pogrupowane po regionie oferty, słowo w słowo, nawet gdy nazwa
  jest długa. Pozostałe strony startują bez lokalizacji. Nazwy poprawia ręcznie Krzychu.
- Publikacja: na stronie oferty tj i Krzychu przełączają starą i nową wersję w obie strony. Panel odmawia
  przełączenia na nową, z tymi samymi powodami co dziś, gdy strona nie jest gotowa.
- Podgląd: jedno kliknięcie otwiera stronę tak, jak będzie wyglądać, bez drugiego logowania, także gdy klienci
  jej jeszcze nie widzą. Link działa krótko; kto go w tym czasie ma, ten otworzy.
- Ustawienia kraju: dzisiejszy formularz huba (nazwa, miesiące sezonu, miesiące szczytu, gatunki) dostępny
  z kraju, bez zmian w zachowaniu.
- Po zapisie: zmiana jest na stronie publicznej przy następnym wejściu.
- Dostęp: konto, które nie jest `admin` ani `staff`, nic z tego nie widzi i niczego nie wywoła.

## Zakres
- [x] Odczyt bieżącego stanu (prod tylko SELECT, lokalnie); lista ekranów i akcji starego CMS, które się przenoszą.
- [x] PR 1 (`feat/fa-a.30-oferty-tree-db`): `landing_pages.location` (text, null dozwolony, nigdy pusty) i
      wypełnienie z `region` podpiętej oferty bez ruszania `updated_at`.
- [x] Jedna wspólna kopia edytora, jego reguł i zapisów dla obu aplikacji; stare ekrany `/admin` działają jak dziś.
- [x] Ekrany Pages w `apps/admin` przez `staffPage()`, akcje przez `requireStaff()`: drzewo, edytor, wspólne
      sekcje, kalendarze, wody, ustawienia kraju (formularz huba), przełącznik stara / nowa, lokalizacja.
- [x] Każdy zapis zostawia wiersz `audit_log` z osobą, która go zrobiła; zmiana lokalizacji też.
- [x] Natychmiastowe odświeżenie strony po zapisie w panelu (wywołanie serwer–serwer); nieudane nie cofa zapisu.
- [x] Podgląd jednym kliknięciem: krótko ważny, podpisany link do jednej strony.

### Co się przenosi (stan z 2026-12-19)
Ekrany: `/admin/pages`, `/admin/pages/[id]`, `…/sections/new`, `…/sections/[sectionId]`, `…/waters`,
`…/waters/[waterId]`, `/admin/pages/shared`, `…/shared/[id]`, `…/shared/calendars/[id]`, `/admin/hubs`,
`/admin/hubs/[slug]`; z `/admin/experiences/[id]` tylko przełącznik stara / nowa.
Akcje: `landing.ts` (16), `hub-season-calendar.ts` (4), `map-waters.ts` (5), `storage-picker.ts` (4),
`hubs.ts` (`saveHubFields`), `experience-cms.ts` (`setExperienceCmsLive`; `createExperienceCmsPage` zostaje w starym panelu).

## Gotowe, gdy
- [x] Playwright jako `staff@seed.test`: Pages → strona oferty w Patagonii → lokalizacja (strona zmienia grupę)
      → `guide_portraits` → zmiana w HTML strony publicznej (build produkcyjny) przy następnym żądaniu.
- [x] Liczby stron per kraj równe zapytaniu na tej samej bazie.
- [x] Wypełnienie lokalizacji udowodnione na wierszach sprzed migracji; `updated_at` bez zmian.
- [x] Staff publikuje gotową stronę oferty i cofa; niegotowa odmówiona z powodami.
- [x] Podgląd ukrytej strony bez sesji na stronie publicznej; na czerwono: brak podpisu, zmieniony, po terminie, link innej strony.
- [x] Trasa odświeżania na czerwono: brak sekretu, zły sekret, nieznane dane.
- [x] Konto bez roli i niezalogowany: zero treści Pages, każda przeniesiona akcja odmawia. `staff` dalej bez starego `/admin`.
- [x] Ustawienia kraju zapisane przez staff: zapisane, w audycie z jego id, widoczne na stronie przy następnym żądaniu.
- [x] Istniejące testy CMS zielone, bez osłabionych asercji. Typecheck/lint/test/build i CI obu PR zielone.

## Poza zakresem
- Tworzenie krajów z panelu (tj 19.12: na razie niepotrzebne) i strony CMS dla oferty, która jej nie ma.
- Nowe strony (pod krajem, z oferty, puste, duplikaty) i przekierowania 301 — FA-A.31. Reszta danych oferty.
- Porządkowanie i łączenie nazw regionów.
- Blog, opinie (zostają w starym panelu). Zmiany w samym edytorze sekcji.
- Usunięcie starych ekranów CMS z `apps/web` — dopiero gdy tj potwierdzi pracę w nowym panelu (osobny krok w FA-A.31).
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- `db push` na prod wyłącznie przez `deploy-db.yml` (zatwierdza tj) — agent go nie uruchamia.
- Kolejność migracja → kod: decyzja tj (`docs/05-agent-operations.md` §3).

## Weryfikacja
```
pnpm turbo run typecheck lint test build
```

## Notatki z realizacji
- 2026-12-16, tj: Pages CMS przenosimy do nowego panelu tak, jak jest; opinie dodawane ręcznie ze zdjęciem.
- 2026-12-19, tj + Krzychu: dla Krzycha najważniejsze jest budowanie ofert w jednej sekcji: hub per kraj, pod nim strony ułożone po lokalizacji. Zadanie zawężone z „całe Pages” do tej sekcji.
- 2026-12-19, tj: obraz z sekcji „Jak to ma wyglądać” uzgodniony w całości; ustawienia kraju (formularz huba) dołączone do zakresu; trudność L, model opus, effort high; dwa PR-y (migracja, potem ekran).
- 2026-12-19, tj: odebrane po obejrzeniu podglądu na żywo (PR #275 i #277). Udowodnione 10 z 10 kryteriów; współpraca panelu ze stroną na Vercelu do sprawdzenia po wdrożeniu (jeden zapis i jeden podgląd).

## Decyzje techniczne
- 2026-12-19 · `location` bez indeksu i bez limitu długości w bazie · 38 stron, drzewo czyta wszystkie; nazwy regionów wchodzą słowo w słowo · odrzucone: indeks `(hub_slug, location)`.
- 2026-12-19 · wyzwalacz `updated_at` wyłączony na czas wypełnienia, w jednym bloku z UPDATE · mapa strony publikuje daty zmian · odrzucone: przywracanie dat po fakcie.
- 2026-12-19 · wspólna kopia: reguły i zapisy w `@fa/db` (`src/cms/`), ekrany Reacta w nowym pakiecie `@fa/ui`; strażnik i odświeżanie zostają w akcji każdej aplikacji · docelowy układ z CLAUDE.md · odrzucone: kopia plików w `apps/admin`.
- 2026-12-19 · jeden sekret `PANEL_SITE_SECRET` w obu projektach: otwiera trasę odświeżania i podpisuje linki podglądu (HMAC ze stałą etykietą, więc link nie działa jako sekret); brak lub mniej niż 32 znaki = odmowa · mniej rzeczy do ustawienia i zgubienia · odrzucone: dwa sekrety.
- 2026-12-19 · link podglądu ważny 15 minut, podpisywany dopiero po kliknięciu · starcza na obejrzenie strony z mapą · odrzucone: link gotowy w HTML panelu (żyłby w otwartej karcie i w prefetchu).
- 2026-12-19 · panel wysyła do strony identyfikatory stron i rodzaj zmiany, adresy wyszukuje strona · nikt nie wygasi dowolnego adresu · odrzucone: lista adresów w wiadomości.
- 2026-12-19 · adres strony w panelu: `PUBLIC_SITE_URL`; bez niej żywa strona tylko na produkcyjnym wdrożeniu, inaczej localhost · lokalny panel nie odezwie się do produkcji · odrzucone: produkcja jako wartość domyślna wszędzie.
- 2026-12-19 · odczyty sekcji Pages otwarte przez zamianę `requireAdmin()` na `requireStaff()` tylko w nich; sam `requireAdmin()` bez zmian · stary panel dalej ma własną kontrolę admina na każdej stronie i akcji · odrzucone: poszerzenie `requireAdmin()`.
- 2026-12-19 · bez skryptów Google i banera cookies na adresach `…/preview` · adres niesie podpisany link, a te skrypty wysyłają pełny adres · odrzucone: usuwanie linku z adresu po wejściu.
- 2026-12-19 · katalog wód OSM przeniesiony do `packages/db/data/map/` · czytają go oba panele · odrzucone: kopia w `apps/admin`.

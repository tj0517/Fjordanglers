---
id: FA-A.12
title: Obszary działania na mapie, cennik przypięty do obszaru
stage: A
status: done
difficulty: M
model: sonnet
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.12-guide-areas, feat/fa-a.12-guide-areas-db
pr: 286, 282
depends_on: [FA-A.11]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 5
owner: tj
---

# FA-A.12 — Obszary działania na mapie

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (każda mutacja ma strażnika; każda zmiana stanu emituje zdarzenie)
- `docs/03-conventions.md`, `docs/02-data-model.md` — konwencje kodu, migracji i model danych
- `docs/05-agent-operations.md` §3 — bramki STOP przy migracjach
- `apps/web` — `leaflet`, `react-leaflet`, `leaflet-draw` już są w zależnościach; `components/trips/location-picker-map.tsx` i `map_waters` (kolumna `geometry`, PostGIS) jako wzorzec
- FA-A.10, FA-A.11 — cennik i karta przewodnika

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Krzychu rysuje na mapie obszar albo kilka obszarów, w których przewodnik działa, i przypina do nich pozycje cennika. Obszar ma nazwę, którą bot dostanie później jako nazwę regionu. Cena obowiązuje w jednym obszarze albo wszędzie.

## Jak to ma wyglądać
**Zatwierdzone przez tj 2026-12-20.** Ekran po angielsku, jak reszta panelu.

Na karcie przewodnika (`/guides/[id]`) sekcja „Areas”, bezpośrednio nad „Price list”.

**Sekcja.** Mapa z kształtami wszystkich obszarów przewodnika, przycisk „Draw area”, a pod mapą lista: jeden wiersz na obszar z nazwą, liczbą przypiętych cen i akcjami Rename, Edit shape, Delete.

**Rysowanie.** Krzychu klika „Draw area”, obrysowuje rejon, wpisuje nazwę i zapisuje. Jeden obszar może mieć kilka osobnych kształtów pod jedną nazwą, na przykład dwa jeziora oddalone o 40 km z tą samą ceną. „Edit shape” przesuwa punkty, dodaje kolejny kształt albo usuwa jeden. Obszar ma zawsze co najmniej jeden kształt. Narysowany obszar obowiązuje od razu, bez potwierdzania. Obszary jednego przewodnika mogą się nakładać, ale dwa nie mogą mieć tej samej nazwy.

**Nazwy na mapie** (tj, 2026-12-20, po podglądzie). Mapa pokazuje same kształty. Nazwa obszaru pojawia się, gdy mysz jest nad jednym z jego kształtów, a na telefonie po stuknięciu.

**Niedokończony kształt** (tj, 2026-12-20, po podglądzie). Gdy kształt jest zaczęty, ale niezamknięty, „Save” niczego nie zapisuje. Komunikat prosi, żeby go zamknąć albo porzucić, a wszystko narysowane i wpisane zostaje.

**Ceny.** Formularz cennika ma pole „Area”: „All areas” albo jeden z obszarów tego przewodnika. Pozycja ma jeden obszar albo wszystkie. Nazwa obszaru stoi przy cenie. Istniejącą cenę przenosi się do innego obszaru przez „Correct”. Pytanie o dwie ceny za to samo działa jak dziś, osobno dla każdego obszaru.

**Usuwanie.** Obszar bez cen znika po potwierdzeniu. Gdy są do niego przypięte ceny, okno je wypisuje, a Krzychu podejmuje jedną decyzję dla wszystkich: przechodzą do „All areas” albo idą do historii. Jeśli przenoszona cena zderza się z ceną już obowiązującą wszędzie, widzi obie i decyduje, która zostaje, albo zostawia obie z datami, które się nie nakładają. Dopóki tego nie rozstrzygnie, nic się nie zmienia: obszar i ceny zostają.

**Telefon.** Widzi mapę i listę, zmienia nazwy, usuwa obszary i przypina ceny. „Draw area” i „Edit shape” są tylko na komputerze.

**Stany.**
- Brak obszarów: mapa pokazuje kraj przewodnika (potwierdzony, a jeśli go nie ma, proponowany); bez kraju cały świat.
- Nieudany zapis: komunikat, a rysunek i wpisana nazwa zostają.
- Ktoś inny zmienił albo usunął obszar pierwszy: komunikat i bieżący stan.

**Kto.** `staff` i `admin`. Nikt inny nie widzi ani nie zmienia obszarów.

**Czego nie będzie:** sprawdzania przez bota, czy klient mieści się w obszarze; zmian w starym panelu i na stronie publicznej.

## Zakres
- [x] Migracja (osobny PR z gałęzi `-db`): tabela obszarów (przewodnik, nazwa, `geometry(MultiPolygon, 4326)`, kto i kiedy); nazwa unikalna u przewodnika bez względu na wielkość liter i spacje na końcach; tylko poprawne, niepuste kształty w granicach świata i w rozsądnym rozmiarze; klucz obcy z pozycji cennika, który pilnuje też tego samego przewodnika.
- [x] Usunięty obszar zostaje w historii cen; jego nazwy można użyć ponownie.
- [x] Funkcje bazy: utwórz, zmień nazwę, zmień kształt, usuń; wpis `audit_log` w tej samej transakcji. Usunięcie rozlicza przypięte ceny i czekające propozycje w tej samej transakcji, a bez decyzji odmawia.
- [x] Funkcje cennika odrzucają obszar innego przewodnika i obszar usunięty, także `guide_price_entry_propose`.
- [x] RLS bez polityk i `REVOKE ALL` dla `anon` i `authenticated`, jak w FA-A.10; typy i `docs/02-data-model.md`.
- [x] Odczyt i zapis obszarów w `packages/db/src/guides/`; przeglądarka dostaje GeoJSON; formularz ceny niesie obszar.
- [x] Akcje w `apps/admin/src/actions/guides.ts`, każda zaczyna od `requireStaff()`.
- [x] Mapa w `apps/admin`: Leaflet, react-leaflet, leaflet-draw w wersjach z `apps/web`, kafelki OSM z podpisem, ładowana tylko w przeglądarce.

## Gotowe, gdy
- [x] e2e: obszar z dwoma osobnymi kształtami, nazwa, przypięta cena → po odświeżeniu obszar, oba kształty i przypięcie są.
- [x] e2e: usunięcie obszaru z ceną, raz z każdą decyzją; raz ze zderzeniem, gdzie do odpowiedzi nic się nie zmienia.
- [x] e2e na szerokości telefonu: mapa i lista widoczne, cenę można przypiąć, przycisków rysowania nie ma.
- [x] Test: zmiana nazwy i kształtu zostawia przypięcia; każdy zapis ma wiersz `audit_log` z identyfikatorem osoby.
- [x] RED: baza odrzuca punkt, linię, pusty kształt i wielokąt, który sam się przecina; akcja odrzuca je z czytelnym komunikatem.
- [x] RED: baza odrzuca przypięcie ceny do obszaru innego przewodnika i do usuniętego oraz drugi obszar o tej samej nazwie inną wielkością liter.
- [x] RED: usunięcie obszaru z cenami bez decyzji jest odrzucone i nic się nie zmienia.
- [x] RED: klucz publiczny oraz sesja przewodnika i wędkarza nie czytają tabeli i nie uruchamiają funkcji; każda nowa akcja im odmawia i nic nie zapisuje.
- [x] Zrzuty w `.fa-proofs/fa-a.12/`, lokalnie, nie commitowane.
- [x] `supabase db reset` przechodzi, `supabase db diff --local` pusty, typy bez dryfu, `pnpm turbo run typecheck lint test build` zielone.
- [x] CI na ostatnim commicie obu PR-ów zielone (`check`, `knip`, `db`, `secrets`).

## Poza zakresem
- Bot sprawdzający, czy miejsce leży w obszarze; geokodowanie → poza planem (tj 17.12).
- Bot czytający obszary i ceny → FA-A.19; AI proponujące ceny → FA-A.15.
- Obszary dla lokalizacji → FA-A.17; pliki i umowy → FA-A.16.
- Płatny dostawca map; porządki w starych mapach `apps/web`.

## Bramki STOP
- Przed mergem PR-a z migracją: agent zgłasza gotowość i czeka. Merge i `deploy-db.yml` robi tj.
- PR z kodem nie wchodzi, zanim migracja nie jest na produkcji.
- Podgląd na żywo przed review: agent czeka na uwagi tj.

## Weryfikacja
```
supabase db reset && supabase db diff --local
pnpm turbo run typecheck lint test build
npx knip
pnpm --filter @fa/admin test:e2e
```

## Decyzje techniczne
- 2026-12-19 · Leaflet + OSM, bez płatnego dostawcy · biblioteki już są w repo, skala to kilkadziesiąt przewodników.
- 2026-12-20 · usunięty obszar dostaje `deleted_at`, wiersz zostaje · historia cen wskazuje na obszar i musi umieć podać jego nazwę · odrzucone: kasowanie wiersza z `SET NULL`.
- 2026-12-20 · ten sam przewodnik: klucz obcy `(guide_id, area_id)`; nieusunięty obszar: trigger na pozycjach cennika · klucz obcy nie widzi `deleted_at`, a sprawdzenie tylko w funkcjach ominąłby zwykły zapis · odrzucone: sama walidacja w akcji.
- 2026-12-20 · numer wersji obszaru przy każdym zapisie · zapis na nieaktualnym stanie jest odrzucany zamiast nadpisać cudzą zmianę · odrzucone: ostatni wygrywa.
- 2026-12-20 · okno usuwania wysyła listę cen, które pokazało · cena przypięta w międzyczasie zatrzymuje usunięcie, zamiast zostać rozliczona bez wiedzy osoby.
- 2026-12-20 · przeniesiona cena potwierdzona to nowy wiersz z `corrects_id`, jak przy „Correct”; czekająca propozycja zmienia obszar w miejscu · propozycja nie ma jeszcze historii do zachowania.
- 2026-12-20 · kształty jednego obszaru, które na siebie zachodzą, są odrzucane z komunikatem · odrzucone: ciche scalanie, bo zmienia rysunek bez wiedzy osoby. Różne obszary mogą się nakładać.
- 2026-12-20 · limit 2000 punktów na obszar, współrzędne do 6 miejsc (około 10 cm).
- 2026-12-20 · „komputer” to szerokość od 1024 px (`lg`, ten sam próg co menu panelu) · odrzucone: wykrywanie dotyku, bo laptopy z dotykiem też je zgłaszają.
- 2026-12-20 · okno usuwania na natywnym `<dialog>` · fokus i Escape bez nowej biblioteki.
- 2026-12-20 · mapa pozwala wyjść poza 180. południk, a narysowane punkty wracają do −180…180 · Nowa Zelandia leży tuż przy krawędzi i inaczej nie stanęłaby na środku.
- 2026-12-20 · nazwa obszaru w tytule okna fontem treści · Fraunces z repo nie ma „ō” i pokazywał „Taupo¯”.
- 2026-12-20 · podczas rysowania i zmiany kształtu zapisane obszary nie reagują na mysz, więc ich nazw wtedy nie widać · inaczej przejmowałyby kliknięcia rysunku.
- 2026-12-20 · większe kształty leżą pod mniejszymi · inaczej nazwy małego obszaru wewnątrz dużego nie dałoby się odczytać.
- 2026-12-20 · w trakcie zapisu nie da się zacząć nowego kształtu · zniknąłby razem z formularzem.

## Notatki z realizacji
- 2026-12-17, tj: „zaznaczyć obszar na mapie, w jakim on działa… pod bota też”; cennik przypięty do rejonu „byłoby genialnie”.
- 2026-12-20, tj: przy usuwaniu obszaru z cenami Krzychu wybiera między „All areas” a historią.
- 2026-12-20, tj: jeden obszar może mieć kilka kształtów.
- 2026-12-20, tj: na telefonie ogląda, zmienia nazwy i przypina, ale nie rysuje.
- 2026-12-20, tj: obraz ekranu zatwierdzony.
- 2026-12-20, tj (review, runda 1): „Save” z niedokończonym kształtem nic nie zapisuje; komunikat prosi o zamknięcie albo porzucenie kształtu, a rysunek i nazwa zostają.
- 2026-12-20, tj (review, runda 1): mapa pokazuje same kształty, a nazwę dopiero po najechaniu myszą albo stuknięciu na telefonie.
- 2026-12-20, odbiór tj: przyjęte, PR #282 (migracja) i #286 (kod). Udowodnione 11 z 11 kryteriów: testy bazy i odmowy w CI, e2e panelu 34/34 lokalnie, test niedokończonego kształtu czerwony przed poprawką, zrzuty obejrzane, oba podglądy na żywo przyjęte. Przy odbiorze migracji nie było jeszcze na produkcji; #286 wchodzi dopiero po `deploy-db.yml`.

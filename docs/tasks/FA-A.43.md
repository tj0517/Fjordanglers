---
id: FA-A.43
title: Szybki panel — treść ekranu do 1 s, stan ładowania na każdym ekranie, powrót na listę od razu
stage: A
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.43-fast-panel
pr: 356
depends_on: [FA-A.38]
blocked_by_questions: []
touches_db: false
touches_prod: true
estimate_h: 10
owner: tj
pipe: B
conflicts_with: [FA-A.44]
---

# FA-A.43 — Szybki panel

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md`, `docs/01-architecture.md` §2 — konwencje, warstwa danych i strażnicy
- `docs/05-agent-operations.md` §5, §9 — format raportu, tory na PC/WSL2
- `apps/admin/src/app/(panel)/layout.tsx`, `apps/admin/src/lib/{auth.ts,panel-page.tsx}`, `apps/admin/src/proxy.ts` — co czeka przed każdym ekranem
- `packages/db/src/auth/guards.ts`, `packages/db/src/middleware.ts` — ile razy na jedno wejście sprawdzana jest osoba; oba pliki służą też `apps/web`
- `packages/db/src/read-all.ts` — każda lista kończy się dodatkowym, pustym odczytem
- `packages/core/src/inquiries/{list,card,read-marks,experience-lookup}.ts` — odczyty listy i karty
- `apps/admin/src/app/(panel)/inquiries/page.tsx`, `apps/admin/src/app/(panel)/inquiries/[id]/page.tsx`
- `apps/admin/src/components/inquiries/{mark-read,inquiry-list}.tsx`, `apps/admin/src/actions/{inquiries,auth}.ts`
- `apps/admin/next.config.ts`, `apps/web/vercel.json` — `apps/admin` nie ma własnego `vercel.json`

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Dziś klik w menu albo w klienta zostawia na kilka sekund stary ekran, bez żadnego znaku, że coś się dzieje. Po zadaniu panel reaguje od razu, a treść jest na ekranie do 1 sekundy w typowym wejściu.

## Jak to ma wyglądać
Zatwierdzone przez tj 2026-12-26. Dotyczy całego nowego panelu, dla tj i Krzycha.

- Klik w menu, w klienta albo w zakładkę karty od razu zmienia ekran. Jeśli treści jeszcze nie ma, w jej miejscu jest szkielet: szare bloki w układzie panelu (nagłówek, wiersze, kafelki). Menu zostaje na miejscu i działa.
- Powrót na listę lub ekran otwarty przed chwilą pokazuje od razu to, co było, i odświeża się sam w tle. Przez moment może brakować wiadomości, która właśnie przyszła.
- Po własnej zmianie (wysłana wiadomość, nowa faza, usunięcie, zapisany koszt) nigdzie nie widać stanu sprzed niej, także po powrocie na listę.
- Odświeżenie w tle nie rusza tego, co osoba pisze, zakładki, filtrów ani miejsca przewinięcia.
- Otwarta karta nie wczytuje się drugi raz sama z siebie.
- Błąd wygląda jak dziś: komunikat z prośbą o odświeżenie strony.

Czego nie będzie: nowego wyglądu ekranów, zmian w liczbach, treściach i menu, przenoszenia strony fjordanglers.com i aplikacji przewodników.

## Zakres
- [x] Odczyt bieżącego stanu: pliki z kontekstu; lista odczytów bazy po kolei dla `/inquiries`, karty (trzy zakładki) i `/today`, z podziałem na równoległe i czekające na siebie.
- [x] Panel uruchamiany w Paryżu (`cdg1`), obok bazy (AWS `eu-west-3`), przez `apps/admin/vercel.json`; `apps/web` bez zmian.
- [x] Stan ładowania dla każdego ekranu panelu, także przy przejściu lista → karta i między zakładkami karty; ekrany dodane później mają go same.
- [x] Mniej odczytów, które na siebie czekają: osoba sprawdzana raz na wejście, bez pustego odczytu na końcu listy (nadal bez cichego ucięcia przy limicie API), niezależne odczyty równolegle. Liczba przy „Today” nie wstrzymuje ekranu.
- [x] Powrót od razu z tego, co było, i odświeżenie w tle; unieważnienie po każdej akcji, która zmienia dane.
- [x] Oznaczenie jako przeczytane bez ponownego wczytania otwartej karty; kropka na liście gaśnie jak dziś.
- [x] Wylogowanie czyści wszystko, co przeglądarka zapamiętała z panelu.

## Gotowe, gdy
- [x] Test liczy odczyty czekające na siebie: `/inquiries` i karta mają ich najwyżej 4 (dziś 7 i 6 na produkcji); w raporcie tabela przed i po.
- [x] Test w przeglądarce na buildzie produkcyjnym (`next dev` nie robi prefetchu), przy sztucznie opóźnionej bazie: klik w każdą pozycję menu, w wiersz listy i w zakładkę karty pokazuje szkielet albo zapamiętaną treść do 200 ms.
- [x] Test w przeglądarce: powrót na Inquiries pokazuje listę bez szkieletu, a wiadomość dodana w międzyczasie pojawia się bez przeładowania; filtry, zakładka i wpisany tekst zostają.
- [x] Test w przeglądarce: po zmianie fazy, wysłaniu wiadomości i usunięciu zapytania lista nie pokazuje starego stanu, także po „Wstecz”.
- [x] Red proof: na kodzie z `main` otwarcie karty daje dwa komplety odczytów, na gałęzi jeden.
- [x] Red proof: po wylogowaniu i zalogowaniu jako staff nic z danych admina nie miga ani nie zostaje, także po „Wstecz”; konto przewodnika i osoba bez sesji nie dostają żadnych danych; test ze zdjętym strażnikiem nie przechodzi.
- [x] Test: lista dłuższa niż limit jednego odczytu wraca cała, także gdy limit API jest mniejszy niż `PAGE`.
- [x] `apps/admin/vercel.json` ustawia `cdg1`; wdrożenie z gałęzi pokazuje ten region.
- [x] Komendy z „Weryfikacji” i CI zielone. (Wyjątek w `test:e2e`: `hub-pages.spec.ts:66`, czerwony także na `main`, odłożony.)

Po scaleniu, w review (nie blokuje merge): typowe wejście w Inquiries i w kartę na produkcji do 1 s, z pomiarem.

## Poza zakresem
- Menu w grupach oraz Week, Finances i Ads → FA-A.44.
- Region i wydajność `apps/web` (tj 2026-12-26: na razie tylko panel).
- Indeksy i migracje: baza odpowiada na listę w ok. 64 ms.
- Stary `/admin`.
- Edytor stron: dostaje stan ładowania, jego odczytów nie przebudowujemy.

Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- **STOP, podgląd:** przed prośbą o review działający panel na lokalnym serwerze, ze sztucznym opóźnieniem do obejrzenia szkieletów; tj ogląda i akceptuje.
- Ustawień projektu w Vercelu i zmiennych środowiskowych agent nie zmienia.
- Merge przenosi panel do Paryża przy wdrożeniu; robi go tj.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
pnpm knip
pnpm --filter @fa/admin test:e2e
```

## Decyzje techniczne
- 2026-12-26 · Region przez `vercel.json`, nie w ustawieniach Vercela · zmiana jest w repo i cofa się jednym wdrożeniem · odrzucone: ustawienie w panelu Vercela.
- 2026-12-26 · Skracamy drogę i liczbę odczytów, bazy nie ruszamy · lista: ok. 64 ms w bazie, ok. 306 ms z drogą z USA.
- 2026-12-26 · Zapamiętana treść tylko w przeglądarce danej osoby, bez wspólnej pamięci na serwerze · dane klientów nie mogą trafić do innej osoby.
- 2026-12-26 · Ekrany trzyma ramka panelu (`components/screens.tsx`, reguły w `lib/screens.ts`) · adres zmienia się od razu, w miejscu ekranu stoi kopia albo szkielet, serwer jest pytany raz · odrzucone: `loading.tsx` (nieznany klient dostałby kod 200 zamiast 404, a zmiana zakładki karty nie pokazałaby nic), `staleTimes` (eksperymentalne, nie odświeża w tle).
- 2026-12-26 · Kopie tylko w pamięci otwartej strony, najwyżej 20 i do 10 minut · przeładowanie i wylogowanie nie zostawiają nic · odrzucone: `sessionStorage`.
- 2026-12-26 · Każda zmiana danych idzie przez `dataChanged()`, które oprócz odświeżenia ustawia ciasteczko z losową wersją danych; kopia z inną wersją nie jest pokazywana · działa też między kartami przeglądarki i po zmianie osoby · odrzucone: lista ekranów do unieważnienia przy każdej akcji (łatwo o brak).
- 2026-12-26 · Ramka zna wszystkie akcje panelu (`components/every-action.tsx`) · bez tego Next przekazuje akcję wysłaną już z innego ekranu dalej i gubi jej ciasteczka, więc stara kopia mogłaby wrócić · koszt: ok. 15 kB JS przed kompresją.
- 2026-12-26 · Edytor (np. wpisu na blog) otwarty z kopii i już zmieniany zostaje przy swojej wersji · zapis nie nadpisze wtedy nowszej zmiany innej osoby.
- 2026-12-26 · Osoba jest sprawdzana raz na rysowanie strony, sesja w Supabase Auth i rola nadal przy każdym zapytaniu · `isOwner` w `guards.ts` tylko porównuje odczytaną już rolę, reszta pliku bez zmian.
- 2026-12-26 · Koniec listy poznajemy po liczbie wierszy podanej przez API, nie po pustym odczycie · działa też, gdy limit API jest niższy niż strona.
- 2026-12-26 · Oznaczenie jako przeczytane nie odświeża ekranu; kropkę na liście gasi przeglądarka, serwer potwierdza przy następnym pytaniu.
- 2026-12-26 · Czekające odczyty liczymy na buildzie produkcyjnym przez przekaźnik do bazy z opóźnieniem · w testach jednostkowych React nie łączy powtórzonych odczytów, więc wynik byłby inny.

## Notatki z realizacji
- 2026-12-26, tj: wejście w Inquiries trwa ok. 6 s, w kartę parę sekund.
- 2026-12-26, pomiar z logów produkcji (jedno wejście, 16:01 UTC): odczyty listy 7 po kolei, razem 1,9 s; karta ok. 1,8 s, a po oznaczeniu jako przeczytana cały komplet drugi raz. Panel działa w `iad1`, baza w `eu-west-3`.
- 2026-12-26, tj: przy powrocie lista sprzed chwili od razu, a do tego stany ładowania w panelach; do Europy na razie tylko panel.
- 2026-12-26, tj obejrzał podgląd na żywo (build produkcyjny, baza opóźniona o 300 ms) i zaakceptował wygląd i działanie bez uwag. To nie jest jeszcze odbiór zadania.
- 2026-12-26, odbiór tj (PR #356): wszystkie 9 kryteriów udowodnione na `18848576`, CI zielone, region `cdg1` potwierdzony odczytem z Vercela. Po scaleniu zostaje pomiar na produkcji: Inquiries i karta do 1 s.

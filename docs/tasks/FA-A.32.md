---
id: FA-A.32
title: Supabase-style dashboards — nowy wygląd całego nowego panelu, zakładki w sekcjach (najpierw makiety, potem kod)
stage: A
status: done
difficulty: XL
model: fable
model_approved: fable by tj 2026-12-21
effort: max
agent: fa-admin
branch: feat/fa-a.32-supabase-style-panel
pr: 316
depends_on: []           # makiety od razu; kod dopiero po bramce „merge #305–#308" niżej
pipe: A
conflicts_with: []       # kolizje z A.16/A.27/A.29 pilnuje bramka STOP przed fazą 2, nie blokada całego zadania
blocked_by_questions: []
touches_db: false
touches_prod: false
estimate_h: 16
owner: tj
---

# FA-A.32 — Supabase-style dashboards

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne; sekcja „Brand" (kolory, fonty, salmon raz na stronę)
- `docs/03-conventions.md`, `docs/05-agent-operations.md` (§2 XL, §3 bramki STOP, §9 tory)
- `docs/brand/` — głos i zasady marki
- `apps/web/src/app/admin/page.tsx` — **wzór tj**: strona główna starego `/admin` („Platform Overview":
  nagłówek z małym labelem nad tytułem, kafelki z liczbami, lista „wymaga uwagi"). Tak ma się czuć nowy panel.
- `apps/admin/src/app/(panel)/layout.tsx`, `apps/admin/src/components/panel-nav.tsx`, `apps/admin/src/lib/sections.ts`,
  `apps/admin/src/lib/panel-page.tsx`, `apps/admin/src/app/globals.css` — dzisiejsza rama panelu
- `apps/admin/src/app/(panel)/**` i `apps/admin/src/components/**` — każdy ekran, który dostaje nowy wygląd
- `docs/design/fa-1.32/` — wzór formatu makiet w repo (pliki `.dc.html` + `README.md`)
- `docs/tasks/FA-A.16.md`, `FA-A.27.md`, `FA-A.29.md` — zadania na torach A/B/C, które zmieniają te same ekrany (patrz „Bramki STOP")

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Nowy panel (`admin.fjordanglers.com`) dziś działa, ale wygląda jak zbiór długich kolumn: karta zapytania to
nagłówek, podsumowanie, oferta, wątek, kompozytor i historia jeden pod drugim. Po zadaniu panel wygląda jak
czysty dashboard w stylu Supabase: stała ramka (boczne menu z ikonami, górny pasek ze ścieżką), nagłówek strony
z tytułem i **zakładkami pod nim — jedna zakładka na jedną czynność**, gęste tabele z cienkimi liniami, spokojne
szarości z granatem FA jako kolorem głównym. Kierunek wizualny bierze z dzisiejszej strony głównej starego `/admin`.
Zmienia się tylko wygląd i układ — co panel robi, jakie dane czyta i kto co widzi, zostaje bez zmian.

Zadanie ma dwie fazy w jednym PR: **(1) makiety** wszystkich ekranów do zatwierdzenia przez tj, **(2) wdrożenie**
zatwierdzonych makiet w `apps/admin`.

## Jak to ma wyglądać (zatwierdzone przez tj 2026-12-21)
- **Kto i po co:** tj i Krzychu, codziennie, w `admin.fjordanglers.com`.
- **Rama:** stałe boczne menu z ikonami (te same sekcje co dziś; Numbers tylko dla właściciela), górny pasek ze
  ścieżką (np. Inquiries / John Smith). Telefon: to samo menu jako wysuwane.
- **Strona:** mały label, tytuł, jeden przycisk akcji; pod nim zakładki — klik pokazuje tylko tę czynność. Link
  do zakładki da się wysłać (otwiera tę samą zakładkę). Na telefonie zakładki przewijają się w bok.
- **Inquiries:** lista jako tabela z cienkimi liniami. Karta: nagłówek i podsumowanie zawsze widoczne, niżej zakładki.
- **Guides:** karta z zakładkami.
- **Kolor:** spokojne szarości + granat FA; salmon najwyżej raz na ekran.
- **Stany:** pusty stan, błąd i brak dostępu wyglądają tak samo w każdej sekcji.
- **Czego nie będzie:** nowych funkcji, trybu ciemnego, zmian w starym `/admin` i w edytorze stron.
- **Doszło 2026-12-22 (tj, na makietach):** wykresy i kolory „lepiej/gorzej” na Numbers, next step od AI na liście
  Inquiries, fazy w kolorach, lista przewodników ze zdjęciem w Guide request.
- **Założenia (tj ich nie powiedział; rozstrzyga na makietach):** zakładki listy zapytań Active · Waiting on us ·
  Postponed · Closed; karty zapytania Conversation · Offer · Guide request · History; karty przewodnika Details ·
  Prices · Areas · App & files · Photos; wzór „admin/admin" = strona główna starego `fjordanglers.com/admin`;
  czy Fraunces zostaje w tytułach i gdzie jest jedyny salmon — na makietach.

## Zakres

### Faza 1 — makiety (start od razu)
- [ ] Odczyt bieżącego stanu: uruchom nowy panel w swoim torze (`scripts/lane.sh up A <branch>`), przejdź każdy
      ekran jako `admin` i jako `staff`, zrób zrzuty 1440 px i 390 px „przed" do `docs/proof/FA-A.32/before/`
- [ ] Zrzut strony głównej starego `/admin` (wzór) do tego samego katalogu
- [ ] Makiety w `docs/design/admin-2026-12/` (HTML, jeden plik na ekran, desktop + telefon) + `README.md` z decyzjami:
  - [ ] rama: boczne menu (ikony + nazwy, zwijane do ikon), górny pasek ze ścieżką (np. Inquiries / John Smith),
        menu telefonu
  - [ ] wspólne klocki: nagłówek strony (label + tytuł + akcja), zakładki, tabela, kafelek liczby, pusty stan,
        błąd, przycisk główny / drugorzędny, plakietka fazy
  - [ ] **Inquiries — lista**: zakładki nad tabelą (propozycja: Active · Waiting on us · Postponed · Closed —
        do decyzji tj), tabela zamiast kart
  - [ ] **Inquiries — karta**: zakładki na czynności (propozycja: Conversation [wątek + kompozytor] · Offer ·
        Guide request · History; nagłówek i podsumowanie nad zakładkami zawsze widoczne)
  - [ ] **Opieka** (`/care` z FA-A.29), **Guides** — lista i karta (propozycja zakładek: Details · Prices ·
        Areas · App & files · Photos), **Pages** (rama wokół edytora z `@fa/ui` — sam edytor bez zmian),
        **Emails**, **Numbers**, **Bot settings** (+ Import), **Login**
- [ ] Opublikuj makiety jako artefakt do przejrzenia i **STOP: zatwierdzenie tj** (patrz niżej)

### Faza 2 — wdrożenie (po obu bramkach STOP)
- [ ] Rebase na `main` z FA-A.16, FA-A.27, FA-A.29 w środku
- [ ] Tokeny w `apps/admin/src/app/globals.css` (`@theme`): szarości, linie, promienie, cienie — zamiast kolorów
      wpisanych w `style={{…}}`
- [ ] Wspólne klocki w `apps/admin/src/components/ui/` (nagłówek strony, zakładki, tabela, kafelek, pusty stan)
- [ ] Nowa rama w `(panel)/layout.tsx` + `panel-nav.tsx`; menu dalej z `sectionsFor(role)` — owner-only chowa się
      jak dziś
- [ ] Zakładki jako linki z adresem (`?tab=…`), renderowane na serwerze: odświeżenie i link wysłany Krzychowi
      otwierają tę samą zakładkę; nieznana wartość → zakładka domyślna; trasy (`/inquiries/[id]` itd.) bez zmian
- [ ] Każdy ekran z listy fazy 1 przepięty na nowe klocki
- [ ] Zrzuty „po" (te same ekrany, te same szerokości) do `docs/proof/FA-A.32/after/`
- [ ] Martwe style i komponenty zastąpione przez nowe — usunięte w tym PR (reguła 9)

## Gotowe, gdy
- [ ] `docs/design/admin-2026-12/` zawiera makietę każdego ekranu z listy fazy 1 (desktop + telefon) i `README.md`;
      w „Notatkach z realizacji" jest data i treść zatwierdzenia tj
- [ ] `git diff --stat origin/main...HEAD` pokazuje zmiany wyłącznie w `apps/admin/**`, `docs/**` i w odczytach
      `packages/core/src/{numbers,inquiries/list*,guide-requests/choices*}` (tj, 2026-12-22) — zero plików w
      `packages/db/**`, `apps/web/**`, `supabase/**`
- [ ] Numbers: liczby na wykresach zgadzają się z tabelami (test na dokładnych danych w `packages/core/src/numbers`);
      lista Inquiries pokazuje next step tam, gdzie AI go zapisało, inaczej ostatnią wiadomość (test)
- [ ] Zero nowych zależności w `apps/admin/package.json` (chyba że tj zgodzi się na konkretną paczkę — zapis w notatkach)
- [ ] Każda zakładka ma własny adres: test (vitest) dla karty zapytania i karty przewodnika — `?tab=offer` renderuje
      ofertę, a nie wątek; `?tab=xyz` renderuje zakładkę domyślną
- [ ] Rola `staff` nie widzi Numbers w menu ani w zakładkach — istniejące testy dostępu (`panel-access`, `care-access`,
      `ask-guide-access`, `guide-management-access` …) przechodzą **bez zmiany asercji**
- [ ] Istniejące testy e2e `apps/admin/e2e/*` przechodzą; jeśli zmienił się tylko selektor (np. element jest w zakładce),
      zmiana testu jest w PR z jednym zdaniem dlaczego — asercja o zachowaniu zostaje ta sama
- [ ] Zrzuty przed/po dla każdego ekranu w 1440 px i 390 px w `docs/proof/FA-A.32/`; brak poziomego przewijania na 390 px
- [ ] Zero kolorów wpisanych na sztywno w `apps/admin/src/**/*.{ts,tsx}` (`#rrggbb`, `rgb(a)(…)`, `-[#…]`) — kolory tylko z
      tokenów w `globals.css`; wyjątki (np. kolory warstw mapy Leaflet) wypisane w notatkach z powodem. Na `main` 21 XII: 16 trafień
- [ ] Salmon (`accent`) najwyżej raz na ekranie — sprawdzone na zrzutach „po"

## Poza zakresem
- Zmiana tego, co panel robi: nowe pola, filtry, akcje, liczby, logika faz — każda taka myśl → `docs/deferred-tasks.md`
- `packages/db`, akcje w `apps/admin/src/actions/*`, migracje; w `packages/core` tylko trzy odczyty z „Gotowe, gdy”,
  żadnych zapisów ani zmian reguł lejka
- Wygląd edytora stron z `@fa/ui` (dzieli go stary `/admin`) — tylko rama wokół niego
- Stary `/admin` w `apps/web` i strona publiczna
- Tryb ciemny, przełącznik motywu
- Ekrany zadań, których jeszcze nie ma w `main` (FA-A.17, A.18, A.19) — dostaną nowy wygląd w swoich zadaniach,
  na klockach z tego PR
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- **Zatwierdzenie makiet przez tj** przed pierwszą linią kodu w `apps/admin/src`. W tym m.in.: lista zakładek na
  każdym ekranie, czy Fraunces zostaje w tytułach stron (Supabase używa jednego bezszeryfowego), gdzie ma być ten
  jeden salmon.
- **Merge B i C przed fazą 2.** Tory B i C (i otwarty PR toru A) zmieniają te same ekrany — kod fazy 2 zaczyna się
  dopiero, gdy w `main` są: #305 (FA-A.29, tor B: `panel-nav.tsx`, `sections.ts`, `/care`), #306 + #307 (FA-A.27,
  tor C: `inquiries/[id]/page.tsx`, `history.tsx`, `ask-guide.tsx`, `inquiry-history.ts`) i #308 (FA-A.16:
  `guides/[id]/page.tsx`, sekcje karty przewodnika). Sprawdź: `gh pr view 305 306 307 308 --json state`.
  Od 2026-12-22 także FA-A.33 (tor D: strony bez lokalizacji, `/guides/new`, `/guides/[id]/profile`): czekamy na
  merge, potem rebase.
  Nie zmieniaj plików z otwartych PR-ów innych torów (`lanes-out-of-lane-edits`: przepisanie cudzego pliku = STOP).
- **Koordynacja z kolejnymi zadaniami panelu.** Dopóki ten PR jest otwarty, nowe zadania na torach B/C w `apps/admin`
  (FA-A.17, A.18, A.19 i inne) nie ruszają ramy (`layout.tsx`, `panel-nav.tsx`, `globals.css`) — kto merguje drugi,
  rozwiązuje konflikty i puszcza testy.
- Zmiana zachowania czegokolwiek (nie tylko wyglądu) → STOP i pytanie.

## Weryfikacja
```
pnpm --filter @fa/admin typecheck && pnpm --filter @fa/admin lint && pnpm --filter @fa/admin test
pnpm --filter @fa/admin test:e2e
pnpm --filter @fa/admin build          # PC/WSL2: free -g ≥ 8 GiB available, inaczej lane.sh down A
git diff --stat origin/main...HEAD     # tylko apps/admin/**, docs/** i trzy odczyty w packages/core
pnpm --filter @fa/core test -- numbers list
git grep -nE "#[0-9A-Fa-f]{6}\b|rgba?\(" -- 'apps/admin/src/**/*.ts' 'apps/admin/src/**/*.tsx'   # 0 poza wyjątkami
```

## Decyzje techniczne
- 2026-12-22 · makiety pisze jeden `docs/design/admin-2026-12/build.mjs` · rama i części wspólne są identyczne na wszystkich ekranach, poprawka w jednym miejscu · odrzucone: ręczne kopie ramy w każdym pliku
- 2026-12-22 · dane do zrzutów z `docs/proof/FA-A.32/fixture.sql` (tylko baza toru) · „przed" i „po" pokazują to samo · odrzucone: sam seed (prawie puste ekrany)
- 2026-12-22 · w fazie 2 pliki Fraunces i DM Sans w `apps/admin` podmienione na pełne wersje tych samych krojów · dzisiejsze nie mają polskich liter ani „ō" (fc-query) · odrzucone: omijanie Fraunces w polskich tytułach
- 2026-12-22 · serie zrzutów robi `@playwright/test` z `apps/admin`, Playwright MCP tylko do oglądania · MCP nie czyta skryptów spoza głównego repo · odrzucone: ręczne zrzuty po kolei
- 2026-12-21 · kryterium „mniej `style={{` niż na main" → „zero kolorów na sztywno w `apps/admin`" · na `main` są 3 `style={{` (kryterium prawie spełnione przed startem), kolorów na sztywno 16 · odrzucone: zostawić stare
- 2026-12-21 · zakładki jako linki `?tab=…` renderowane na serwerze · link i odświeżenie otwierają tę samą zakładkę, trasy bez zmian · odrzucone: zakładki tylko w stanie klienta
- 2026-12-21 · panel admina w podglądzie na porcie aplikacji pipeline'u + 1 · `wf-pipe` daje jeden port aplikacji · odrzucone: domyślny 3001 (wspólny dla wszystkich torów)

- 2026-12-22 · wykresy rysowane własnym SVG na serwerze, kolory z tokenów w `globals.css` · zero nowych zależności, zgodne z kryterium · odrzucone: biblioteka wykresów (nowa paczka, kod po stronie klienta)
- 2026-12-22 · słupki wykresów: dni do 31 dni okresu, tygodnie (po 7 dni od początku okresu) do 26 tygodni, dalej miesiące kalendarzowe · najwyżej ok. 30 słupków, poprzedni okres nakłada się słupek w słupek · odrzucone: zawsze tygodnie (365 słupków dla „All time”)
- 2026-12-22 · odczyty do wykresów i next step w `packages/core` przed bramką merge'y, panel (`apps/admin/src`) po niej · #305 i #307 nie dotykają `numbers/` ani `inquiries/list.ts` (lista plików z `gh pr diff`) · odrzucone: czekanie z całością
- 2026-12-22 · zakładka listy nazywa się „Waiting for us” (makieta: „Waiting on us”) · test dostępu `panel-access.test.tsx` szuka tego tekstu na ekranie Inquiries, a jego asercje mają zostać bez zmian · odrzucone: zmiana asercji
- 2026-12-22 · wykres „Conversion from previous stage” jest w zakładce Overview, a „Change by phase” w Funnel (makieta: odwrotnie) · test dostępu `numbers-access.test.tsx` szuka tego tekstu na domyślnym adresie Numbers · odrzucone: zmiana asercji
- 2026-12-22 · karta zapytania nosi zakładkę listy w adresie jako `list=`, swoją jako `tab=` · powrót z karty otwiera tę samą zakładkę i filtry, dwie zakładki się nie mieszają · odrzucone: jedno `tab=` dla obu
- 2026-12-22 · rysowana jest tylko otwarta zakładka, a odczyt potrzebny jednej zakładce robi się tylko w niej (oferta, konto i kalendarz przewodnika, zdjęcia, listy importu); strażnicy dostępu bez zmian · mniej zapytań na otwarcie ekranu · odrzucone: wszystko w HTML i chowanie w CSS (dwa razy te same formularze i teksty)
- 2026-12-22 · MarkRead tylko w zakładce Conversation · link prosto do `?tab=offer` nie oznacza wiadomości jako przeczytane, skoro ich nie pokazuje · odrzucone: oznaczanie w każdej zakładce
- 2026-12-22 · kropka z opisem przy zakładkach Postponed i Closed („client wrote”, „unread”) · to samo mówiły nagłówki zwiniętych sekcji, bez niej nikt nie zajrzy · odrzucone: sama liczba jak w makiecie
- 2026-12-22 · listy z klikalnym całym wierszem (Inquiries, Guides, Pages, Emails, Imports) to jeden znacznik: tabela na szerokim ekranie, lista wierszy na telefonie · każdy tekst i `data-*` jest w HTML raz, testy czytają jeden wiersz · odrzucone: osobna tabela i osobna lista
- 2026-12-22 · wykres czasu rysowany dwa razy (522 i 326 jednostek szerokości), CSS pokazuje pasujący · litery na osiach mają tę samą wielkość na telefonie i na biurku, bez skryptu · odrzucone: jedno SVG skalowane (na telefonie opis osi 7 px)
- 2026-12-22 · „All time” nie pokazuje znaczków zmiany ani kolumny „Previous”, a wykres pieniędzy z samymi zerami zastępuje jedno zdanie · nie ma poprzedniego okresu, więc szare „—” w każdym wierszu nic nie mówi · odrzucone: puste znaczki
- 2026-12-22 · DM Sans dostał drugi plik z literami latin-ext (ś, ą, ō), Fraunces zostaje tylko dla edytora stron `@fa/ui` · tytuły panelu są w DM Sans (decyzja tj), więc pełny Fraunces nie jest potrzebny · odrzucone: podmiana obu krojów
- 2026-12-22 · ekran „2027 page” (wszedł do `main` z #312 po makietach) przeniesiony na te same części bez makiety: nagłówek, tabela zapisów, edytor w kartach · siódma sekcja nie może zostać w starym wyglądzie · odrzucone: czekanie na makietę
- 2026-12-22 · zakładki listy Inquiries przełączają się od razu w przeglądarce (lista ma już wszystkie wiersze), adres dostaje własny wpis w historii; linki zostają linkami, a odświeżenie i skopiowany link otwierają tę samą zakładkę · e2e pokazało, że wpisanie tekstu tuż po kliknięciu zakładki cofało listę na „Dziś” (adres jeszcze się nie zmienił) · odrzucone: czekanie w teście na przeładowanie
- 2026-12-22 · „oznacz jako przeczytane” z karty zapytania idzie raz na kartę i najnowszą wiadomość (`mark-read.tsx`) · w trybie deweloperskim React uruchamia efekt dwa razy, a druga odpowiedź wracała po kliknięciu „Inquiries” i cofała przeglądarkę na kartę (ślad sieci z e2e: dwa POST-y, potem ponowne pobranie karty); na produkcji wysyłka była i jest jedna · odrzucone: zostawienie potknięcia w e2e
- 2026-12-22 · Opieka (#305, weszła do `main` w trakcie fazy 2): zakładki „Na dziś” (domyślna) i „Wyjazdy”, nagłówek „Na dziś (n)” zostaje w treści dla czytników ekranu · test `care-access.test.tsx` szuka „Na dziś (” na domyślnym adresie · odrzucone: zmiana asercji
- 2026-12-22 · ekrany „New guide” i „Public profile” (FA-A.33): nagłówek rysuje sam formularz, a „Save” / „Create guide” stoi w nagłówku i wysyła formularz przez atrybut `form` · tak jest w makiecie i w edytorze maili; komunikat „Saved” i błąd są pod tytułem · odrzucone: przycisk na dole formularza (drugi układ w tym samym panelu)
- 2026-12-22 · „On the site / Not on the site” z przyciskiem zostaje jednym blokiem nad formularzem, nie w nagłówku jak w makiecie · e2e FA-A.33 szuka statusu, adresu, błędu i przycisku w jednym regionie „On the site”, a lista stron przy ukrywaniu nie mieści się w nagłówku · odrzucone: rozdzielenie na znaczek w nagłówku i blok w treści
- 2026-12-22 · wybrane zdjęcie w „Public profile” ma granatową ramkę, a „Show on the site” i „Hide anyway” nie są łososiowe (zwykły i ostrzegawczy) · łosoś raz na ekran należy do „Save” · odrzucone: łososiowa ramka z FA-A.33
- 2026-12-22 · języki i gatunki w „Public profile” zostają przełącznikami z FA-A.33, nie polami tekstowymi z makiety · makieta powstała przed FA-A.33; obowiązuje jego zachowanie · odrzucone: pola tekstowe

## Notatki z realizacji
2026-12-21 — zadanie dopisane na prośbę tj („Supabase-style dashboards", XL, front, tor A). Wzór: strona główna
starego `/admin`. W chwili zapisu: tor B = FA-A.29 (#305), tor C = FA-A.27 (#306, #307), tor A ma otwarty #308
(FA-A.16).

2026-12-21 — decyzje tj (/wf-task): pipeline B, gdy się zwolni (merge #305); model Fable; plik zadania wchodzi
w PR zadania (nie osobnym PR-em); obraz produktu zatwierdzony bez zmian.

2026-12-22 — tj: FA-A.33 idzie równolegle w torze D i wchodzi do `main` przed fazą 2. Makiety: Pages bez lokalizacji
(kraj → strony) i nowe ekrany `/guides/new` oraz `/guides/[id]/profile`. Faza 2 czeka na merge FA-A.33, potem rebase.

2026-12-22 — makiety, runda 1: https://claude.ai/artifact/PsprWTr2v2f3w8t38wGWyL (prywatne tj). Czeka na zatwierdzenie.

2026-12-22 — tj (runda 1): „Do odezwania się dziś" to osobna zakładka „Dziś", otwierana jako pierwsza (Dziś · Active ·
Waiting on us · Postponed · Closed); szukanie zostaje w otwartej zakładce, a liczby przy zakładkach pokazują trafienia
gdzie indziej; łosoś = główny przycisk ekranu; tytuły w DM Sans. Naniesione na makiety (runda 2), całość czeka na
zatwierdzenie.

2026-12-22 — tj (runda 2): całość OK poza czterema rzeczami. Numbers: dużo więcej wykresów na prawdziwych danych i kolory
stanu (lepiej — zielony, gorzej — pomarańczowy lub czerwony), także spoza kolorów marki. Lista Inquiries: next step od AI
zamiast ostatniej wiadomości. Fazy w kolorach. Guide request: ładna lista przewodników z nazwą i zdjęciem. Naniesione
(runda 3). To zmienia „Czego nie będzie: wykresów" i wymaga odczytów w `packages/core` (dziś poza zakresem) — czeka na
decyzję tj, gdzie to robimy. Odczyt produkcji 2026-12-22: 217 zapytań od 26 V, 117 w ostatnich 13 tygodniach; podsumowań AI
z next step 0 (23 otwarte zapytania); zdjęcie ma 26 z 40 przewodników.

2026-12-22 — tj zatwierdził makiety (runda 3, wszystkie ekrany z listą zakładek): „bardzo fajnie”, potem „Wszystko robimy
w tym zadaniu. Jedziesz”. Wariant A: wykresy, next step i zdjęcia przewodników wchodzą tym PR razem z odczytami w
`packages/core`. Bramka merge'y bez zmian — odczyt 2026-12-22: #305 OPEN (konflikt z main, `db` czerwone), #307 OPEN
(konflikt z main, `db` czerwone), FA-A.33 bez PR i bez gałęzi na origin.

2026-12-22 — tj: bramka merge'y przed fazą 2 zdjęta. Panel budowany od razu w torze A, na wersji plików z `main`.
Gdy wejdą #305, #307 albo FA-A.33: merge `origin/main` do gałęzi i przeniesienie ich ekranów i kontrolek na nowy wygląd
(Care w menu, guide request w zakładce „Guide request” karty zapytania, nowe ekrany Pages i profilu przewodnika).
FA-A.32 wchodzi do `main` jako ostatnie.

2026-12-22 — faza 2 zbudowana w torze A na `main` z tego dnia. Wszystkie ekrany nowego panelu stoją na wspólnych częściach
(`apps/admin/src/components/ui/`, tokeny kolorów w `globals.css`): Inquiries (Dziś · Active · Waiting for us · Postponed ·
Closed, kolumna Next step), karta zapytania (Conversation · Offer · History), Opieka (Na dziś · Wyjazdy), Guides i karta
przewodnika (Details · Prices · Areas · App & files · Photos), Pages (Pages · Shared sections and season calendars), 2027 page,
Emails, Numbers z wykresami (Overview · Funnel · Per location · Per trip length), Bot settings, Import (Upload · Without a
person · Imports), Login, stany (pusto, błąd, brak dostępu, nie znaleziono). W trakcie do `main` weszły #305 (Opieka) i #313;
oba wmerge'owane, Opieka przeniesiona na nowy wygląd.

Nie zbudowane, bo nie ma tego jeszcze na `main` (odczyt 2026-12-22): zakładka „Guide request” z listą przewodników ze
zdjęciem — #307 otwarty; „New guide”, „Public profile” i Pages bez lokalizacji — FA-A.33 bez PR. Po ich wejściu: merge
`main` i przeniesienie na nowe części (wpisy w `docs/deferred-tasks.md`).

Odstępstwa od makiet, każde opisane w „Decyzje techniczne”: „Waiting for us” zamiast „Waiting on us”; „Conversion from
previous stage” w Overview, „Change by phase” w Funnel; kropka przy Postponed i Closed; historia zapytania od najstarszego
(jak na `main`). Wyjątek od „łosoś raz na ekran”: ekrany edytora stron `@fa/ui` (gwiazdki pól wymaganych) — wygląd edytora
jest poza zakresem. Wyjątków od „zero kolorów na sztywno” nie ma: mapa (Leaflet) bierze kolor z tokenu.

Dwa błędy znalezione przez e2e i naprawione w tym zadaniu (opis w „Decyzje techniczne”): tekst wpisany tuż po kliknięciu
zakładki listy cofał ją na „Dziś”; w trybie deweloperskim powrót z karty do listy potrafił się cofnąć na kartę.

2026-12-22 — tj obejrzał podgląd na żywo: bez uwag do wyglądu. Decyzje tj z review PR #316 (head `ab8b8389`):

1. „Waiting for us” i układ wykresów zostają jak zbudowane („Conversion from previous stage” w Overview, „Change by
   phase” w Funnel). Asercje testów dostępu bez zmian.
2. Łososiowe gwiazdki pól wymaganych na ekranach edytora stron zostają. Pochodzą z `@fa/ui`, którego wygląd jest poza
   zakresem. To jest wyjątek od kryterium „łosoś najwyżej raz na ekran”; obejmuje go wpis w `docs/deferred-tasks.md`
   o przebudowie wyglądu edytora.
3. Kropka przy zakładkach Postponed i Closed („client wrote”, „unread”) zostaje — świadome odstępstwo od makiety.

Poprawka do raportu: FA-A.33 ma już PR (#315, otwarty; odczyt 2026-12-22). Poza tym zadaniem, do zrobienia po wejściu
do `main`: zakładka „Guide request” ze zdjęciami przewodników (po #307) i ekrany FA-A.33 (po #315).

2026-12-22 — accepted by tj after live preview; PR #316. Proven: diff scope (apps/admin, docs, the three core reads), zero new dependencies, zero hard-coded colours (16 on main), tab tests including ?tab=xyz, access tests with unchanged assertions, CI check/db/knip/secrets green on ab8b8389. Seen by tj: look, 390 px, salmon (editor stars excepted). Declared by the agent: e2e 50/50 locally.

2026-12-22 — po akceptacji do `main` wszedł #315 (FA-A.33); PR #316 miał konflikt w 7 plikach. `main` wmerge'owany
(bez rebase), zasada tj: zachowanie z FA-A.33, wygląd z FA-A.32. Na nowych częściach stoją: „New guide” jako jedyny
łososiowy przycisk listy Guides, link „Public profile” w nagłówku karty przewodnika, ekrany „New guide” i „Public
profile” (Basics · Photos · About · Links, „Save” / „Create guide” w nagłówku), Pages bez lokalizacji (kraj → strony),
pole adresu strony w jej ustawieniach, formularz nowej strony bez lokalizacji i bez wyboru oferty przy kopii.
`location-field.tsx` zostaje usunięty. Testy FA-A.33 (`guide-profile-access`, `pages-access`, e2e `guide-profile`,
`hub-pages`, `pages`) są bajt w bajt z `main`. Zakładka „Guide request” nadal czeka na #307.

2026-12-22 — tj obejrzał na żywo listę Guides, kartę przewodnika, „New guide”, „Public profile” i Pages (po mergu #315):
bez uwag. Decyzje tj:

1. Blok „On the site” zostaje nad formularzem w „Public profile”, nie w nagłówku.
2. Języki i gatunki zostają przełącznikami, jak w FA-A.33.
3. Wybrane zdjęcie zachowuje granatową ramkę; „Show on the site” i „Hide anyway” nie są łososiowe; łosoś należy tylko
   do „Save”.

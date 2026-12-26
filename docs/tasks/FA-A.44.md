---
id: FA-A.44
title: Menu w grupach oraz Week, Finances i Ads w układzie Numbers
stage: A
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-admin
branch: feat/fa-a.44-menu-and-money-screens
pr: 360
depends_on: [FA-A.41]
blocked_by_questions: []
touches_db: false
touches_prod: false
estimate_h: 12
owner: tj
pipe: C
conflicts_with: [FA-A.41, FA-A.43]
---

# FA-A.44 — Menu w grupach oraz Week, Finances i Ads jak Numbers

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md`, `docs/05-agent-operations.md` §5, §9
- `apps/admin/src/components/numbers/{numbers-screen,charts,period-picker}.tsx` — wzór wyglądu i gotowe wykresy
- `apps/admin/src/components/money/` — trzy ekrany do przebudowy i ich formularze
- `packages/core/src/money/{read,screens,rules}.ts` — jedyne miejsce, w którym liczą się te liczby
- `apps/admin/src/lib/sections.ts`, `apps/admin/src/components/panel-nav.tsx` — menu; `sections.ts` czyta też `safe-next.ts`
- `apps/admin/e2e/money.spec.ts`, `docs/tasks/FA-A.40.md`, `docs/tasks/FA-A.41.md`

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Menu jest krótsze i pogrupowane, a Week, Finances i Ads wyglądają i czytają się jak Numbers.

## Jak to ma wyglądać
Zatwierdzone przez tj 2026-12-26.

**Menu**
```
Today · Inquiries · Opieka · Guides
Site    → Pages, 2027 page, Blog, Reviews
Mail    → Emails, Newsletter
Money   → Week, Finances, Ads, Numbers (tylko tj), Destinations, Quality
Bot settings
```
- Klik w grupę rozwija ją w menu. Grupa z otwartym ekranem jest rozwinięta, a panel pamięta pozostałe.
- Działa też na telefonie i w menu zwiniętym do ikon.
- Krzychu nie widzi Week, Finances, Ads ani Numbers.

**Trzy ekrany**: kafelki z liczbą i małym wykresem, pod nimi karty z wykresami, na dole szczegóły.

| | Kafelki | Wykresy | Niżej |
|---|---|---|---|
| Week | Inquiries, Offers, Paid, Ad spend, każdy vs tydzień wcześniej | trzy cele jako paski postępu; zapytania i oferty oraz reklamy z 12 tygodni | edycja celów |
| Finances | Earned, Costs, Left w tym roku, Open offers | zarobek i koszty po miesiącach; ile zostało; na co idą koszty | miesiące z wpłatami, otwarte oferty, opłaty stałe, koszty jednorazowe, zwroty do sprawdzenia |
| Ads | Spend, Inquiries, Bookings, Earned, Cost per booking | wydatki i zarobek, zapytania oraz koszt rezerwacji według krajów | tabela krajów, przypisanie kampanii |

Żadna dzisiejsza liczba ani funkcja nie znika, a sposób liczenia się nie zmienia. Tryb ofertowy, Guides i pozostałe ekrany bez zmian.

## Zakres
- [x] Odczyt bieżącego stanu: menu i ekrany po FA-A.41 i FA-A.43, wykresy z Numbers.
- [x] Menu w grupach, z zapamiętaniem rozwiniętych.
- [x] Szeregi do wykresów (12 tygodni, miesiące, kraje) liczone w `packages/core/src/money` tymi samymi regułami co dzisiejsze sumy.
- [x] Trzy ekrany z komponentów Numbers, bez nowej biblioteki wykresów; stare układy usunięte w tym samym PR.
- [x] Puste stany: brak celu, miesiąc bez wpłat, okres bez reklam, brak kursu.

## Gotowe, gdy
- [x] Test: dla tych samych danych każda liczba z dzisiejszych ekranów jest na nowych i ma tę samą wartość; suma słupków równa się liczbie na kafelku.
- [x] Test w przeglądarce: edycja celów, dodanie i wyłączenie opłaty stałej, koszt jednorazowy i przypisanie kampanii działają jak dziś.
- [x] Test w przeglądarce: grupy rozwijają się na komputerze, telefonie i w menu zwiniętym do ikon; po przeładowaniu zostają rozwinięte; każdy ekran da się otworzyć klawiaturą.
- [x] Red proof: staff nie widzi czterech ekranów właściciela w menu ani nie dostaje ich danych pod adresem.
- [x] Zrzuty 1440 px i 390 px każdego ekranu z danymi i pustego; nic nie wychodzi poza krawędź.
- [x] Komendy z „Weryfikacji” i CI zielone.

## Poza zakresem
- Szybkość wczytywania → FA-A.43.
- Zmiana definicji zarobku, kosztów i gotowości krajów.
- Wygląd Destinations i Quality → FA-A.41; tu tylko ich miejsce w menu.
- Tryb ofertowy i Guides (tj przejrzy je osobno).

Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- **STOP, podgląd:** przed prośbą o review działające menu i trzy ekrany na lokalnym serwerze; tj ogląda i akceptuje.
- Repo jest publiczne: prawdziwych kwot i imion klientów nie wpisujesz do testów, zrzutów, dokumentów ani PR.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
pnpm knip
pnpm --filter @fa/admin test:e2e
```

## Decyzje techniczne
- 2026-12-26 · Wykresy z `components/numbers/charts.tsx` · ten sam wygląd bez drugiego zestawu · odrzucone: biblioteka wykresów.
- 2026-12-26 · Po FA-A.41, bo oba zmieniają `sections.ts`, `panel-nav.tsx` i `packages/core/src/money`.
- 2026-12-26 · Które grupy menu są otwarte, pamięta ciasteczko `fa_nav_open` (nazwy grup po kropce) · serwer od razu rysuje właściwe menu · odrzucone: localStorage (menu przeskakiwałoby po wczytaniu). Wartość jest tylko porównywana ze znanymi nazwami.
- 2026-12-26 · Zamknięta grupa nie ma linków na stronie; grupa to zwykły przycisk z `aria-expanded` · klawiatura nie wchodzi w ukryte pozycje · odrzucone: ukrywanie stylem.
- 2026-12-26 · `computeYear()` liczy kafelki i wykresy z tych samych miesięcy co lista (`computeMonths()`) · nie mogą się rozjechać · odrzucone: osobne sumowanie roku.
- 2026-12-26 · `readAdsTable()` zastąpił niewystawiany `readAdsRows()`, który tylko czyta wiersze; sumy, serię i porównanie liczy dopiero `readAdsScreen()` po `requireOwner()` · Destinations dla staffu nie dostaje nowych liczb · odrzucone: dodatkowe pola we wspólnej funkcji.
- 2026-12-26 · `readWeek()` czyta reklamy od wcześniejszego z dwóch dni: początku 12 tygodni i początku trzech miesięcy · w niektóre dni jedno jest dłuższe, w inne drugie · odrzucone: stały zapas dni.
- 2026-12-26 · Kolory z palety Numbers: zapytania niebieski, oferty fiolet, zarobek i opłacone zielony, koszty i reklamy bursztyn, miesiąc na minusie czerwony pod linią zera · odrzucone: nowe kolory. Zielony z czerwonym oraz niebieski z fioletem są słabo rozróżnialne przy daltonizmie, dlatego stratę pokazuje położenie, a liczby są też w podpowiedzi, na kafelkach i w tabelach.
- 2026-12-26 · Kafelek Open offers nie ma małego wykresu · baza nie zna stanu otwartych ofert z przeszłości · odrzucone: wykres z danych, których nie ma.
- 2026-12-26 · Nazwy ciasteczek menu są w `lib/sections.ts`, nie przy menu · serwer nie rozpoznawał nazwy importowanej z pliku `'use client'`, więc także złożone menu nie było pamiętane po odświeżeniu (błąd był już na `main`) · odrzucone: wpisanie nazw drugi raz w układzie strony.
- 2026-12-26 · Stare liczby trzech ekranów są w teście wpisane na sztywno, skopiowane z wyniku starego kodu dla tych samych wymyślonych danych · test nie porównuje nowego kodu z nim samym.

## Notatki z realizacji
- 2026-12-26, tj: Numbers wygląda świetnie, Week, Finances i Ads fatalnie; odtworzyć je w formie Numbers. Menu: grupa rozwija się w menu.

**2026-12-26, tj, przy starcie (prompt):**
- Zadanie rusza dopiero po scaleniu FA-A.43, bo oba zmieniają menu i ekrany pieniędzy.
- Kafelki Earned, Costs i Left w Finances porównują się z tymi samymi dniami poprzedniego roku. Gdy nie ma z czym porównać, jest kreska (nasze dane zaczynają się w maju 2026).
- Wykresy w Finances obejmują tylko bieżący rok, do bieżącego miesiąca, także w styczniu. Wcześniejsze lata są na liście miesięcy.
- Wzrost kosztów ma kolor odwrotny niż wzrost zarobku: spadek jest zielony, wzrost do 20% pomarańczowy, większy czerwony. Dotyczy Ad spend, Costs, Spend i Cost per booking.

**2026-12-26, tj, odpowiedzi na pytania:**
- Finances w 2027 roku: procent pokazuje się także wtedy, gdy zeszłoroczne dane obejmują tylko część tych dni (od maja 2026). Kreska jest tylko wtedy, gdy w zeszłym roku nie ma nic.
- Grupa menu, która otworzyła się sama przy wejściu na ekran, zostaje otwarta po wyjściu z niego; zamyka ją dopiero klik.
- Pasek „Ads vs earnings” powyżej celu jest pełny i czerwony, do celu ma zwykły kolor.

**2026-12-26, tj, po podglądzie:**
- Podgląd obejrzany i przyjęty: menu, Week, Finances i Ads.
- Trzy wykresy w dwóch kolumnach: puste miejsce obok trzeciego zostaje.
- „Refunds to check” zostaje na dole Finances, tak jak teraz.

- 2026-12-26, tj, odbiór: PR #360 przyjęty. Udowodnione: te same liczby co na starych ekranach i sumy wykresów równe kafelkom, formularze, grupy menu, red proof dostępu, zrzuty, CI. Bez pełnego dowodu: żaden pojedynczy przebieg 147 testów w przeglądarce nie był cały zielony; każdy test przeszedł przynajmniej raz.

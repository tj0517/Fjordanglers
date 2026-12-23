---
id: FA-A.17
title: Lokalizacje tym samym torem — pola, propozycje AI, potwierdzanie
stage: A
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.17-locations
pr: 325
depends_on: [FA-A.15]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 6
owner: tj
---

# FA-A.17 — Lokalizacje

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (każda mutacja ma strażnika; każda zmiana stanu emituje zdarzenie)
- `docs/03-conventions.md`, `docs/02-data-model.md` — konwencje kodu, migracji i model danych
- `docs/05-agent-operations.md` §3 — bramki STOP przy migracjach
- tabele `countries`, `regions`, `waters`, `map_waters`, `agent_knowledge` (kind `destination`)
- FA-A.10, FA-A.11, FA-A.15 — ten sam mechanizm dla przewodników

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Dane o lokalizacjach (gdzie łowimy, kiedy, co, za ile) tym samym torem co przewodnicy: AI proponuje z rozmów, Krzychu potwierdza. Lokalizacje to druga zakładka w Guides.

## Jak to ma wyglądać
**Uzgodnione z tj 2026-12-23.** Panel po angielsku, dla ról `admin` i `staff`. Liczby na szkicu są przykładowe.
```
Guides   tabs: Guides | Locations              button: + New location
New Zealand                                     6/16 ✓   2 to confirm
   Taupō          first: Josh Hart              9/16 ✓   4 to confirm
   Lumsden        first: —                      0/16 ✓

← Taupō · New Zealand                          Last run 23.12   button: Extract from conversations
Guides    1. Josh Hart   2. Andy (backup)       button: Change
Where     Waters · Getting there
When      Season opens · Season closes · Best months · Closed periods
What      Species by season · Techniques · Wading or boat · Difficulty
Price     Day trip · Multi-day trip
Licence   Who buys it · Where · Price     "from New Zealand" (in grey)
Notes     Good for · Bad weather plan · Pitfalls
```
- **Lista:** kraj, a pod nim jego miejsca. Na początku pusta. „New location” dodaje kraj z 8 w `COUNTRIES` albo miejsce z własną nazwą pod krajem. Nie ma pola „region”: miejsce jest regionem.
- **Kraj i miejsce mają te same pola.** Puste pole miejsca pokazuje na szaro potwierdzoną wartość kraju, oznaczoną, że pochodzi z kraju; można ją dla miejsca nadpisać. Wartość odziedziczona nie liczy się jako potwierdzona.
- **Wartości jak na karcie przewodnika:** proponowane ze źródłem i cytatem oraz Confirm, Correct, Reject; potwierdzone z osobą i datą, do poprawienia albo wycofania; wpisana ręcznie jest od razu potwierdzona; kilka propozycji stoi obok siebie; źródło otwiera całą rozmowę. Bez „confirm all”.
- **Przewodnicy:** jeden pierwszy wybór i dowolna liczba zapasowych w ustalonej kolejności, na kraju albo miejscu. Ustawia się to tylko tutaj. Karta przewodnika tylko pokazuje, gdzie jest pierwszym wyborem albo zapasowym; jej pole tekstowe „First choice for locations” znika (licznik 43 → 42).
- **Cena** nie jest wpisywana ani proponowana przez AI. To **cena klienta** (cennik + 20%) z potwierdzonych cenników przewodników lokalizacji: 1 100 NZD u Josha to 1 320 NZD. Miejsce bierze swoich przewodników; kraj swoich i tych ze wszystkich swoich miejsc. Bez cennika pole jest puste.
- **Ask guide** (karta zapytania): przewodnicy miejsca, którego dotyczy zapytanie, na górze, pierwszy wybór przed zapasowymi; potem przewodnicy kraju; potem wszyscy inni. Każdy raz.
- **AI:** przycisk tylko na karcie, dla tego jednego kraju albo miejsca, z datą ostatniego przebiegu. Bez „wszystkie lokalizacje”.
- Lokalizację można ukryć z listy; jej historia zostaje.
- **Stany:** pusta karta mówi, że nie ma jeszcze danych; przebieg bez wyników to mówi; nieudany zapis zostawia wpisany tekst; gdy ktoś inny zdecydował pierwszy, pole to mówi i pokazuje bieżący stan.
- Nic się nie zmienia na stronie publicznej, w Pages ani w odpowiedziach bota. Bez rysowania na mapie.

## Zakres
- [x] Katalog 16 pól lokalizacji w kodzie; te same typy i sprawdzanie wartości co u przewodników.
- [x] Migracja (tylko dodaje, osobne tabele; osobny PR `db/fa-a.17-locations`, pierwszy): kraje i miejsca, wartości pól, przewodnicy w kolejności, dziennik przebiegów AI; zapis przez funkcje bazy z wpisem w `audit_log`.
- [x] Lista, karta, nowa lokalizacja, ukrywanie, wybór przewodników, cena wyliczana z cenników.
- [x] Ask guide i karta przewodnika na nowych danych; stare pole `first_choice_locations` znika.
- [x] Przebieg AI dla jednej lokalizacji, przez stronę jak w FA-A.15.
- [x] Dodane przez tj 2026-12-23: klik w dowolne miejsce wiersza na Inquiries i w Opiece otwiera zapytanie z tego wiersza, także w Safari (na produkcji każdy klik otwierał tę samą kartę). Osobny commit w PR z kodem.

## Gotowe, gdy
Jak FA-A.11 i FA-A.15, dla lokalizacji. Rozpisane w prompcie tj z 2026-12-23: ograniczenia bazy i dostęp z red proofs; decyzje na wartościach z osobą w `audit_log`; dziedziczenie z kraju; ceny bez mieszania pozycji, walut, liczby osób i długości; kolejność w Ask guide; przebieg AI z atrapą modelu (zmyślony cytat, nasza wiadomość, nieznany autor, rozmowa klienta, inne miejsce → 0 propozycji); `git grep first_choice_locations -- apps packages` pusty; e2e jako `staff`.

## Poza zakresem
- Strony lokalizacji na stronie www (CMS) — bez zmian.
- Bot i agent korzystający z tych danych → FA-A.19; instrukcje bota → FA-A.18.
- `agent_knowledge`, `countries`, `regions`, `waters`, `map_waters`: bez czytania, zapisu i sprzątania.
- Obszary na mapie, stary panel, przebieg dla wszystkich lokalizacji, przywracanie ukrytej lokalizacji.

## Bramki STOP
- Migracja na prod: tj merguje PR migracji, uruchamia i zatwierdza `deploy-db.yml`.
- Podgląd na żywo przed review PR z kodem.
- Pierwszy przebieg AI na prod uruchamia tj.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
```

## Decyzje techniczne
Wszystkie z 2026-12-23.
- Wspólne sprawdzanie wartości: `checkFactValue` / `factValueFromText` biorą definicję pola, a katalogi przewodników i lokalizacji są osobne · jedna reguła, dwa zestawy pól · odrzucone: kopia dla lokalizacji.
- Wspólny wiersz pola (`FactRow`), panel rozmowy i przycisk przebiegu dla obu kart · ten sam wygląd i te same komunikaty · odrzucone: osobne komponenty.
- **Reguła „ten fragment jest o tej lokalizacji"** (`isAboutLocation`; nowa po decyzji tj z 2026-12-23, runda 1): cytat nie nazywa żadnej innej lokalizacji znanej FA i albo sam nazywa tę, albo padła ona wcześniej w tej samej rozmowie lub w cytowanej wiadomości, kogokolwiek, a do tego miejsca żadna inna tam nie padła. Znane są też ukryte lokalizacje i wszystkie kraje; miejsce może stać obok swojego kraju; cytat, który nazywa tylko kraj, jest o kraju, nie o miejscu. Nazwa powtórzona w dwóch krajach potrzebuje swojego kraju w cytacie albo w tej części rozmowy. Całe słowa, bez wielkości liter i akcentów, dłuższa nazwa wygrywa · sprawdza kod, nie model · odrzucone: ocena modelu, baza przewodnika.
- W regule liczy się też temat maila. Lokalizacja nazwana tylko w cytowanej historii pod mailem nie wystarcza, ale inna nazwana tam już przeszkadza · w razie wątpliwości bez propozycji.
- Model dostaje przy każdej wiadomości znacznik, czy rozmowa dotąd mówi tylko o tej lokalizacji; strona liczy go sama z bazy · odrzucone: przysyłanie znacznika z panelu, dokładanie do promptu naszych wiadomości.
- Rozmowy znajdowane po nazwie w treści lub temacie; czytane są wiadomości przewodników od miejsca, w którym lokalizacja padła: najnowsze 600, po 100 na jedno wywołanie. Gdy jest ich więcej, karta mówi „older messages were not read" · odrzucone: indeks Voyage jak w FA-A.15.
- Klik w wiersz (Inquiries, Opieka): wiersz przekazuje kliknięcie swojemu linkowi (`components/ui/row-link.tsx`); Ctrl/Cmd i środkowy przycisk otwierają nową kartę · nie zależy od `position` na `<tr>` · odrzucone: link w każdej komórce (martwe odstępy na telefonie, pięć linków w wierszu), siatka zamiast tabeli (inny wygląd). Skutek: zanim skrypt strony się wczyta, działa tylko klik w nazwisko.
- Z maila przewodnika liczy się tylko część nad cytowaną historią (`withoutQuotedMail`, wydzielone z `mailCore`) · pod spodem często stoją nasze słowa · odrzucone: samo `direction = 'inbound'`.
- Osobna trasa strony `/api/location-facts-read` · inne dane wejściowe i inny zakres wiadomości niż trasa przewodnika · odrzucone: rozszerzenie `/api/guide-facts-read`.
- Linia ceny = nazwa pozycji (bez wielkości liter), obszar, długość, waluta, liczba osób · odrzucone: łączenie podobnych nazw.
- Ask guide: miejsce pasuje, gdy nazwa zawiera się w tym, co podaje zapytanie, i zgadza się kraj; sama nazwa kraju nie wskazuje miejsca („Iceland" to nie „South Iceland").
- Lista przewodników i ukrycie kraju niosą stan, który widziała osoba; inny stan w bazie = odmowa zamiast nadpisania.

## Notatki z realizacji
- 2026-12-16, tj: lokalizacje idą tym samym torem, jako druga zakładka w Guides.
- 2026-12-23, tj (O-63): 16 pól lokalizacji i układ karty jak wyżej; trudność L, Opus, effort high.
- 2026-12-23, tj: osobne tabele lokalizacji, tabele przewodników bez zmian; migracja jako osobny PR, pierwszy.
- 2026-12-23, tj: pierwszy wybór i zapasowych ustawia się tylko na lokalizacji; pole tekstowe na karcie przewodnika znika.
- 2026-12-23, tj: cena przypięta do obszaru przewodnika też jest na karcie, w osobnej linii z nazwą obszaru.
- 2026-12-23, tj: w Ask guide grupa kraju to przewodnicy przypisani do kraju, a po nich przewodnicy ze wszystkich jego miejsc.
- 2026-12-23, tj (runda 1): wygląd ekranów Locations i migracja przyjęte. Kod jeszcze nie.
- 2026-12-23, tj (runda 1): lokalizacja może paść w rozmowie, nie tylko w cytacie; karta ma mówić, gdy starsze wiadomości nie zostały przeczytane.
- 2026-12-23, tj (runda 1): naprawa kliknięć na liście zapytań i w Opiece wchodzi do tego zadania.
- 2026-12-23: przyczyna kliknięć potwierdzona w WebKit 26.0: na szerokim ekranie każdy wiersz otwierał ostatni, bez żadnych zmian w stronie; Chromium działał dobrze.
- 2026-12-23, tj: #321 zmergowany, `deploy-db.yml` puszczony; odczyt produkcji: migracja `20261223150000` jest, 4 tabele z RLS bez praw dla `anon` i `authenticated`, 15 funkcji tylko dla `service_role`.
- 2026-12-23, tj: poprawki rundy 1 przyjęte (klik w wiersz, reguła rozmowy, informacja o starszych wiadomościach).
- 2026-12-23, tj: odbiór, PR #325 przyjęty: 12 z 12 kryteriów udowodnionych; migracja na produkcji potwierdzona odczytem (4 tabele z RLS, 15 funkcji tylko dla service_role); klik w wiersz sprawdzony w Chromium i WebKit 26.0. Pierwszy przebieg AI na produkcji uruchamia tj, gdy będą tam rozmowy przypisane do przewodników.

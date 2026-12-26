---
id: FA-A.41
title: Destynacje i jakość — gotowość krajów, porównanie, popyt poza ofertą, problemy, wyniki przewodników, opinie
stage: A
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.41-destinations-and-quality (code; migracja niepotrzebna)
pr: #355
depends_on: [FA-A.38, FA-A.39, FA-A.40]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 10
owner: tj
pipe: C
conflicts_with: [FA-A.39]
---

# FA-A.41 — Destynacje i jakość

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md`, `docs/02-data-model.md`, `docs/05-agent-operations.md` §3, `docs/REBUILD_PLAN.md` §6–7
- `docs/tasks/FA-A.38.md` — problemy z wyjazdów i wysłane linki do opinii
- `docs/tasks/FA-A.39.md` — opinia powiązana z klientem
- `docs/tasks/FA-A.40.md` — zarobek, wydatki i kraj kampanii
- `packages/db/src/{landing-hub,hub-page-admin,landing-admin}.ts` — które strony krajów i wyjazdów są włączone
- `packages/core/src/offers/card-offer.ts` — odczyt potwierdzonych cenników przewodników

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Dwa ekrany, które odpowiadają na pytania: czego brakuje krajowi, żeby puścić na niego reklamy, który kraj idzie najlepiej, gdzie wejść dalej, oraz jak wypadają wyjazdy i kogo poprosić o opinię.

## Jak to ma wyglądać
Obraz zatwierdzony przez tj 2026-12-25. Dwie pozycje w menu, „Destinations” i „Quality”. tj i Krzychu widzą to samo.

**Destinations** (liczby przykładowe)
```
READY FOR ADS
             Guides    Price lists   Country page   Trip page
Iceland      6 / 3     1 / 3         live           live        Not ready: 2 price lists missing
Finland      3 / 3     0 / 3         live           none        Not ready: 3 price lists, trip page
```
- Kraj jest gotowy, gdy ma co najmniej 3 aktywnych przewodników, co najmniej 3 przewodników z potwierdzonym cennikiem, włączoną stronę kraju i co najmniej jedną włączoną stronę wyjazdu. Panel liczy to sam; nikt niczego nie odhacza.
- Braki są klikalne: prowadzą do przewodnika bez cennika albo do strony. Pokazane są też braki, które nie blokują, np. czwarty przewodnik bez cennika.
- Chile i Argentyna to razem Patagonia.
- „Compare”: zapytania, rezerwacje, zarobek i reklamy każdego kraju w wybranym okresie.
- „Asked for, not offered”: kraje, o które pytali klienci, a w których nie mamy przewodników, z liczbą zapytań. Gdy takich nie ma: „No inquiries for other countries.”

**Quality**
- „Ask for a review”: klienci po wyjeździe, komu wysłano link do Trustpilot, komu jeszcze nie, kto już zostawił opinię. Kliknięcie otwiera kartę klienta z gotową wiadomością.
- „Problems”: co się stało, u którego przewodnika, otwarte czy zamknięte. Otwarte na górze.
- „Guides”: przy każdym przewodniku liczba wyjazdów, problemów i opinii.
- „Reviews left”: ilu klientów po wyjeździe zostawiło opinię, jako „3 of 22” z procentem.

## Zakres
- [x] Odczyt bieżącego stanu: stan po FA-A.38, FA-A.39 i FA-A.40, prod przez SELECT dla każdego warunku gotowości.
- [x] Reguła gotowości kraju w `packages/core`, w jednym miejscu, z listą braków.
- [x] Porównanie krajów z liczb FA-A.40, bez drugiej definicji zarobku i wydatków.
- [x] Popyt poza ofertą z kraju wyjazdu na zapytaniu.
- [x] Jakość: lista próśb o opinię, problemy, wyniki przewodników, odsetek opinii.
- [ ] Migracja tylko wtedy, gdy odczyt pokaże, że czegoś nie da się policzyć z istniejących danych; w osobnym PR. — niepotrzebna
- [x] Ekrany przez `staffPage()`, pozycje w `sections.ts`.
- [x] Definicje liczb dopisane do `REBUILD_PLAN.md` §7; hasło „live destination” w `docs/00-glossary.md` zgodne z nową regułą.

## Gotowe, gdy
- [x] Test reguły na granicach: 2 i 3 przewodników, 2 i 3 cenniki, strona kraju wyłączona, brak strony wyjazdu; każdy przypadek daje właściwy werdykt i właściwy brak.
- [x] Red proof: cennik niepotwierdzony, nieaktualny albo nieaktywnego przewodnika nie zalicza warunku.
- [x] Stan każdego kraju na ekranie zgadza się z zapytaniem SELECT na prodzie, wklejonym w raporcie.
- [x] Test: zarobek i wydatek kraju w „Compare” = te same liczby w Ads (FA-A.40) dla tego samego okresu.
- [x] Test: zapytanie o kraj bez przewodników pojawia się w „Asked for, not offered”, a o Chile i Argentynę nie.
- [x] Test: opinia i problem bez przewodnika nie psują liczb; klient z opinią znika z listy próśb.
- [x] Red proof: konto przewodnika i wędkarza nie otworzy ekranów ani nie dostanie danych.
- [x] Komendy z „Weryfikacji” i CI zielone.

## Poza zakresem
- Dodawanie problemów i wysyłanie linku do opinii → FA-A.38. Wklejanie opinii → FA-A.39.
- Wolne terminy przewodników jako warunek gotowości (tj go nie wybrał).
- Włączanie i wyłączanie reklam według gotowości kraju.
- Uzupełnianie cenników; robi się je w Guides.
- Automatyczne ankiety po wyjeździe.

Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Jeśli potrzebna jest migracja: opis prostymi słowami i zgoda tj przed scaleniem. `db push` na prod wyłącznie przez `deploy-db.yml` (`workflow_dispatch`, uruchamia tj); agent go nie uruchamia. Najpierw migracja na prodzie, potem PR z kodem.
- Repo jest publiczne: kwot, imion klientów i treści problemów nie wpisujesz do testów, dokumentów ani PR.
- **STOP, podgląd:** przed prośbą o review działający ekran na lokalnym serwerze, tj ogląda go i akceptuje.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
pnpm knip
pnpm --filter @fa/admin test:e2e
supabase db diff --local   # diff pusty
```

## Decyzje techniczne
- 2026-12-25 · Gotowość liczy się przy każdym otwarciu ekranu i nie jest nigdzie zapisywana, więc nie może się zestarzeć.
- 2026-12-25 · Na dziś w bazie nie ma żadnego cennika przewodnika, więc na starcie wszystkie kraje będą „Not ready”. To poprawny wynik, nie błąd.
- 2026-12-25 · `depends_on` FA-A.40, bo porównanie krajów pokazuje zarobek i wydatki na reklamy.
- 2026-12-26 · Bez migracji: odczyt proda pokazał, że wszystko liczy się z istniejących danych. Odrzucone: tabela lub widok z gotowością kraju, bo mogłyby się zestarzeć.
- 2026-12-26 · Strona kraju to cel przekierowania adresu kraju z listy `page-moves.ts` albo strona huba. Odrzucone: wpisanie `/iceland/trips` na sztywno w regule.
- 2026-12-26 · Strona oferty liczy się tylko przy aktywnej ofercie, bo inaczej adres nic nie pokazuje; na prodzie dziś nie ma takiego przypadku. Odrzucone: sama flaga widoczności.
- 2026-12-26 · Wspólny odczyt tabeli Ads jest nieeksportowany, a obie funkcje nad nim sprawdzają rolę same (`requireOwner()` / `requireStaff()`). Odrzucone: drugie zapytanie z własną definicją.
- 2026-12-26 · Gotowa wiadomość z „Ask for a review” ma własny adres (`?message=review`) i własną funkcję na regule listy. Odrzucone: poluzowanie `readAfterTripMessage()`, bo zmieniłoby działanie Opieki.
- 2026-12-26 · Jedna opinia na klienta, także gdy ta sama jest w Reviews i w starym formularzu. Odrzucone: suma wierszy obu tabel.

## Notatki z realizacji

**2026-12-26 — odpowiedzi tj przy składaniu promptu (ważniejsze od treści zadania tam, gdzie są dokładniejsze):**
- Przewodnik aktywny, ale ukryty na stronie, liczy się jako aktywny.
- „Trip page” to tylko strony włączone w Pages. Wyjazd, który klient otworzy jeszcze w starym wyglądzie, a jego nowa strona jest wyłączona, się nie liczy: Szwecja i Finlandia mają dziś „none”.
- Cennik na przyszły sezon się liczy, po dacie końca nie.
- `/iceland` prowadzi do `/iceland/trips`, więc to jest strona kraju Islandii i nie liczy się drugi raz jako strona wyjazdu; pozostałe włączone strony Islandii tak.
- Dania ma wiersz ze swoimi brakami: jeden przewodnik, brak strony kraju.
- „Asked for, not offered” bierze kraj odczytany z rozmowy; gdy znane jest tylko „Other”, pisze „Other”.
- „Ask for a review” i „Reviews left” obejmują tylko wyjazdy od startu Opieki; 20 wcześniejszych (`predates_care`) nie ma ani na liście, ani w procencie. Zostaje dziś 2 klientów.
- Opinia liczy się, gdy jest w Reviews i ma powiązanego klienta; opinia z naszego starego formularza też.
- Wyjazd z zaliczką zwróconą w całości nie jest na liście osób do poproszenia.
- „Compare” z kwotami widzi też Krzychu.

**2026-12-26 — odpowiedzi tj w trakcie pracy:**
- „Asked for, not offered” liczy zawsze od początku, niezależnie od okresu wybranego w „Compare”.
- Klient z zaliczką zwróconą w całości nie liczy się w „Reviews left”: wypada z obu liczb.

**2026-12-26 — odpowiedzi tj po podglądzie na żywo (podgląd przyjęty):**
- Destinations i Quality obejrzane na działającym podglądzie, razem z brakami i kliknięciem klienta z odhaczonym kontaktem. Bez uwag: wygląd i działanie zostają.
- Serwer strony na porcie 3431, pozostałość po FA-A.39 w folderze tego pipeline'u, można było zatrzymać, żeby przeszły pełne testy w przeglądarce.
- „Guides” na Quality pokazuje każdego przewodnika, także z zerami, a „Reviews left” zostaje pod listą.
- „Compare” pokazuje tylko kraje. Zapytania bez znanego kraju do niego nie wchodzą, nie ma wiersza „Not assigned” i ekran o nich nie wspomina.

2026-12-26 — odbiór (PR #355): 8 z 8 kryteriów udowodnionych; stan 7 krajów potwierdzony ponownym SELECT-em na prodzie; podgląd na żywo przyjęty przez tj; CI zielone na 32d647e2.

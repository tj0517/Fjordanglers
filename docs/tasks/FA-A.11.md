---
id: FA-A.11
title: Ekran Guides — lista, karta, edycja, potwierdzanie wartości, cennik
stage: A
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.11-guides-screen
pr: 272
depends_on: [FA-A.10, FA-A.04]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 8
owner: tj
---

# FA-A.11 — Ekran Guides

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (każda mutacja ma strażnika; każda zmiana stanu emituje zdarzenie)
- `docs/03-conventions.md`, `docs/02-data-model.md` — konwencje kodu, migracji i model danych
- `docs/05-agent-operations.md` §3 — bramki STOP przy migracjach
- `apps/admin` — szkielet, menu i strażniki z FA-A.03 i FA-A.04
- FA-A.10 — katalog pól, tabele wartości i cennika, akcje

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Krzychu widzi każdego przewodnika z jego danymi i przeklikuje wartości: potwierdza, poprawia albo odrzuca, widząc skąd każda pochodzi. Tu też prowadzi cennik.

## Jak to ma wyglądać
**Zatwierdzone przez tj 2026-12-19.** Cały ekran po angielsku, jak reszta panelu. Cytaty z rozmów zostają w oryginale.

**Lista, `/guides`.** Tytuł „Guides”, szukanie po nazwie, filtr kraju, filtr statusu. Jeden wiersz na przewodnika: nazwa; kraj i baza; status współpracy; liczba potwierdzonych; liczba czekających.
```
Josh Hart     NZ · Taupō       active     24/43 ✓    3 to confirm
Andri         IS · Reykjavík   —          12/43 ✓    0 to confirm
```
- Domyślna kolejność: najwięcej czekających na górze.
- Niepotwierdzony kraj i baza pokazują proponowaną wartość na szaro, oznaczoną jako niepotwierdzona. Filtr kraju też je obejmuje.
- Status to status współpracy z nowych danych. Na początku pusty u wszystkich; nie wyliczamy go ze starego `guides.status`.
- Potwierdzone liczone z 43: wszystkie pola katalogu oprócz `agreement_proof` (plik, przychodzi z FA-A.16). Tego pola nie ma jeszcze na karcie.
- Czekające to wszystko, co czeka na Krzycha: proponowane wartości pól i proponowane pozycje cennika.

**Karta, `/guides/[id]`.** Grupy pól z katalogu jedna pod drugą, potem cennik.
- Wartość potwierdzona: wartość, „confirmed”, kto i kiedy. Można ją poprawić albo wycofać.
- Wartość proponowana: wartość, źródło i cytat oraz Confirm, Correct, Reject.
- Puste pole: można wpisać ręcznie. Wartość wpisana przez człowieka jest od razu potwierdzona.
- Źródło to na razie opis tekstowy (stara kolumna, rozmowa z cytatem albo wpisane przez człowieka). Linki do wiadomości przychodzą z FA-A.13.

**Cennik na karcie.** Pozycje z nazwą, walutą, datami ważności, źródłem, stanem i ceną dla każdej liczby wędkarzy (za całą grupę). Pozycję można dodać ręcznie (od razu potwierdzona), poprawić i rozszerzyć o kolejną liczbę wędkarzy; proponowaną potwierdzić, poprawić albo odrzucić; potwierdzoną wycofać. Każda cena ma podgląd z reguły FA-A.10: cena klienta, kwota dla przewodnika, zaliczka FA.

**Dwie ceny za to samo.** Josh ma potwierdzone „Full day” za 1 100 NZD, a Krzychu potwierdza nowe „Full day” za 1 200. Ekran pokazuje obie i pyta: zastąpić starą czy zostawić obie z różnymi datami. Zastąp: stara idzie do historii. Zostaw obie: ustawia daty tak, żeby się nie nakładały. To samo pytanie pada, gdy pozycja wpisana albo poprawiona ręcznie zderza się z potwierdzoną.

**Wycofanie.** Dla potwierdzonej wartości albo pozycji cennika, która już nie jest prawdą i nie ma znanego zastępstwa: znika z bieżących danych, zostaje w historii.

**Stany.**
- Karta bez danych: „No data yet. Waiting for the conversation import.” Pola nadal można wpisać.
- Dwie albo więcej różnych propozycji dla jednego pola: wszystkie widoczne obok siebie, Krzychu wybiera.
- Nieudany zapis: komunikat przy polu, nic z tego, co wpisał, nie znika.
- Ktoś inny zdecydował pierwszy: informacja przy polu i bieżący stan.

**Czego nie będzie:** obszarów na mapie, plików, opcji aplikacji przewodników, „potwierdź wszystko”, zakładki „Locations” (FA-A.17), dodawania nowego przewodnika. Stary panel i strona się nie zmieniają.

## Zakres
- [ ] Lista z wyszukiwarką, filtrami kraj/status, licznikiem potwierdzonych i czekających.
- [ ] Karta z grupami pól, akcjami potwierdź/popraw/odrzuć i źródłem (link do wiadomości w archiwum, gdy FA-A.13 jest gotowe; do tego czasu sam opis źródła).
- [ ] Edycja cennika: pozycje, ceny per liczba osób, waluta, ważność; podgląd ceny klienta wg reguły z FA-A.10.
- [ ] Dostęp: `requireStaff()`; testy dla `staff`, `admin`, `guide`.
- [ ] Dane z FA-A.10 czyta i zapisuje wyłącznie przez funkcje `@fa/db` po `requireStaff()`; tabele FA-A.10 nie mają polityk RLS dla sesji (decyzja FA-A.10).

## Gotowe, gdy
- [ ] Test e2e (Playwright, lokalnie): `staff` potwierdza propozycję → stan `confirmed`, zdarzenie z jego identyfikatorem, licznik na liście spada o 1.
- [ ] Test e2e: dodanie pozycji cennika z cenami dla 2 i 3 osób → zapis i podgląd ceny klienta zgodny z funkcją z FA-A.10.
- [ ] Red proof: sesja `guide` na `/guides` → „No access”.
- [ ] Zrzuty listy i karty (komputer + telefon) w `.fa-proofs/fa-a.11/` (lokalnie, nie commitowane).
- [ ] `pnpm turbo run typecheck lint test build` zielone.

## Poza zakresem
- Mapa → FA-A.12. Pliki, umowa z dowodem, opcje z aplikacji → FA-A.16. Lokalizacje → FA-A.17.

## Bramki STOP
- Brak zatwierdzonego obrazu ekranu przez tj → nie startuj.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
pnpm --filter admin test:e2e
```

## Decyzje techniczne
- 2026-12-19 · Brak „potwierdź wszystko” · tj chce, żeby każda wartość była przeklikana; masowe potwierdzanie omija sens zadania.
- 2026-12-19 · Zderzenie cen blokuje ograniczenie w bazie (`EXCLUDE`, rozszerzenie `btree_gist`) · działa też dla funkcji z FA-A.10 i przy dwóch osobach naraz · odrzucono: sprawdzenie tylko w nowej funkcji albo w oknie ekranu.
- 2026-12-19 · Jedna funkcja `guide_price_entry_save` dodaje, potwierdza i poprawia pozycję razem z odpowiedzią na zderzenie · wszystko w jednej transakcji · odrzucono: osobne wywołania dla starej i nowej pozycji.
- 2026-12-19 · Trzecia nowa operacja, `guide_field_add`, dla wartości wpisanej ręcznie · „zaproponuj” i „potwierdź” to dwie transakcje i mogłyby po cichu zastąpić wartość potwierdzoną chwilę wcześniej przez kogoś innego.
- 2026-12-19 · Wycofana wartość ma stan `superseded` bez następcy · nie zmienia istniejących ograniczeń, a kto wycofał, jest w `audit_log` · odrzucono: nowy stan `withdrawn`.
- 2026-12-19 · Liczniki listy z pełnego stronicowania po `id`, do pustej strony · działa bez tej migracji i bez względu na limit API · odrzucono: widok w bazie (kod wjeżdża na produkcję przed migracją).
- 2026-12-19 · Schematy zod wejścia w `@fa/db/shared/guides/screen-input` · panel nie dostaje nowej zależności.
- 2026-12-19 · Kwota z przecinkiem albo kropką i trzema cyframi („1,100”) jest odrzucana z podpowiedzią · dla jednych to 1100, dla innych 1,1.
- 2026-12-19 · Nazwa na liście i karcie to potwierdzona `name`, a bez niej `guides.full_name` · poprawka Krzycha ma być widoczna.
- 2026-12-19 · E2e zawsze startuje własny serwer panelu · obcy serwer mógłby być podpięty do innej bazy.

## Notatki z realizacji
- 2026-12-19, tj: przy dwóch cenach za to samo Krzychu wybiera na miejscu (zastąp albo zostaw obie z datami, które się nie nakładają).
- 2026-12-19, tj: niepotwierdzony kraj i baza na liście są na szaro.
- 2026-12-19, tj: potwierdzoną wartość można wycofać.
- 2026-12-19, tj: ekran jest po angielsku.
- 2026-12-19, tj po podglądzie na żywo: ekran OK, bez zmian.
- 2026-12-19, tj po podglądzie: po potwierdzeniu jednej z dwóch sprzecznych propozycji druga dalej czeka — tak ma być.
- 2026-12-19, tj po podglądzie: opis źródła zostaje jak jest, razem z identyfikatorem wiadomości, dopóki FA-A.13 nie przyniesie linków.
- 2026-12-19, tj: kolejność wdrożenia — klucz serwisowy w Vercelu (tylko Production), merge PR #272, migracja FA-A.11 przez `deploy-db.yml`, zasiew FA-A.10, potem konto Krzycha.
- 2026-12-19, odbiór, PR #272: wszystkie kryteria udowodnione (CI zielone na `bb768722`, red proofs, zrzuty, odczyt produkcji). Testy e2e panelu tylko lokalnie, 9 z 9; build strony tylko w CI. Kroki na produkcji jeszcze niewykonane.

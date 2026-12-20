---
id: FA-A.14
title: Baza wektorowa z rozmów (nowy dostawca embeddingów dopuszczony przez tj 17.12)
stage: A
status: review
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.14-vector-store
pr: [295, 294]
depends_on: [FA-A.13]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 7
owner: tj
---

# FA-A.14 — Baza wektorowa z rozmów

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (każda mutacja ma strażnika; każda zmiana stanu emituje zdarzenie)
- `docs/03-conventions.md`, `docs/02-data-model.md` — konwencje kodu, migracji i model danych
- `docs/05-agent-operations.md` §3 — bramki STOP przy migracjach
- FA-A.13 — tabele archiwum
- dokumentacja Supabase `pgvector` i dostawcy embeddingów (aktualna, z sieci — ceny i modele się zmieniają)

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Przeszukiwanie archiwum rozmów po znaczeniu: „co Josh pisał o sezonie”, „jakie ceny podawał Seba dla 2 osób”. To daje FA-A.15 wsad do wyciągania pól, a botowi (FA-A.19) szerszy kontekst.

## Jak to ma wyglądać
Zatwierdzone przez tj 2026-12-20. Napisy po angielsku, jak reszta panelu.
- Kto: tj (`admin`) i Krzychu (`staff`) sprawdzają, czy archiwum da się przeszukiwać. Samo wyszukiwanie działa tylko po stronie serwera (dla FA-A.15 i bota); w panelu nie ma pola wyszukiwania.
- Bot settings → Import (`/bot-settings/import`): jedna linia „Conversations indexed: X/Y” dla całego archiwum.
- Karta przewodnika (`/guides/[id]`): ta sama linia, licząca tylko rozmowy tego przewodnika.
- Indeksowanie rusza samo zaraz po każdym imporcie: nowe wiadomości idą do Voyage bez klikania, a licznik jest pełny, gdy import się skończy.
- Przycisk „Index now” na stronie Import indeksuje wszystko, co jeszcze nie jest zindeksowane. Nim rusza pierwsze pełne indeksowanie istniejącego archiwum i nim nadrabia się resztę po awarii. Widzą go i mogą użyć `staff` i `admin` (każdy, kto widzi Import).
- Gdy Voyage zawiedzie (nie działa, klucz wygasł): sam import się udaje; pod licznikiem (np. 300/412) widać komunikat „Indexing failed: …” z datą; następne uruchomienie (kolejny import albo „Index now”) nadrabia resztę.
- Puste archiwum: „0/0”.
- Bez: pola wyszukiwania, podglądu fragmentów, wyboru dostawcy.
- Założenia zatwierdzone razem z obrazem: pominięta rozmowa znika z indeksu razem z treścią; przepięcie rozmowy do innej osoby od razu zmienia wynik filtra osoby, bez ponownego wysyłania tekstu do Voyage.

## Zakres
- [ ] Migracja: rozszerzenie `vector`, tabela fragmentów (fragment tekstu, wektor, odnośnik do wiadomości archiwum, osoba, kanał, zakres dat), indeks HNSW.
- [ ] Dzielenie rozmów na fragmenty: okna kolejnych wiadomości jednej rozmowy (z autorem i datą w tekście), nie pojedyncze wiadomości.
- [ ] Klient dostawcy embeddingów w `@fa/core` za interfejsem (łatwa wymiana dostawcy); klucz w zmiennej środowiskowej.
- [ ] Indeksowanie przyrostowe: po każdym imporcie tylko nowe wiadomości; ponowne uruchomienie nic nie dubluje.
- [ ] Funkcja wyszukiwania (RPC albo zapytanie w `@fa/db`): tekst + filtr osoby/kanału → fragmenty z odnośnikami do wiadomości.
- [ ] Szacunek kosztu pełnego indeksowania na podstawie liczby wiadomości z prod (SELECT, wkleja tj) — w raporcie.

## Gotowe, gdy
- [ ] Test na próbkach z FA-A.13: zapytanie o cenę zwraca fragment z ceną w pierwszych 3 wynikach.
- [ ] Red proof przyrostowości: drugie uruchomienie bez nowych wiadomości → 0 wywołań dostawcy (licznik w teście).
- [ ] Red proof RLS: klient z kluczem publicznym → 0 wierszy fragmentów.
- [ ] `pnpm turbo run typecheck lint test build` zielone; `db reset`, `db diff --local` czyste.

## Poza zakresem
- Wyciąganie pól → FA-A.15. Użycie w bocie → FA-A.19.

## Bramki STOP
- Klucz dostawcy i zmienne w Vercelu ustawia tj — agent przygotowuje instrukcję.
- Pierwsze pełne indeksowanie na prod uruchamia tj, po zobaczeniu szacunku kosztu.
- `db push` na prod wyłącznie przez `deploy-db.yml`.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
supabase db reset && supabase db diff --local
```

## Decyzje techniczne
- 2026-12-17 · tj dopuszcza nowego zewnętrznego dostawcę do embeddingów; treść rozmów trafia do niego, sama baza zostaje w Supabase.
- 2026-12-19 · Dostawca: Voyage AI (model wielojęzyczny z rodziny voyage-3.5, np. `voyage-3.5`), wskazywany przez Anthropic do embeddingów; orientacyjnie ok. 0,06 USD za mln tokenów, z pulą darmowych tokenów na start (agent sprawdza aktualne ceny na docs.voyageai.com/docs/pricing i podaje w raporcie) · rozmowy są po angielsku, polsku i hiszpańsku · odrzucono: OpenAI embeddings (drugi duży dostawca bez przewagi przy tej skali).
- 2026-12-19 · pgvector w Supabase, bez osobnej bazy wektorowej · jedna baza, RLS i kopie zapasowe jak reszta.

- 2026-12-20 · Model `voyage-4` (decyzja tj, zastępuje `voyage-3.5` z 2026-12-19) · ta sama cena 0,06 USD/mln, 200 mln tokenów gratis, zalecany przez Voyage · odrzucono voyage-3.5 (starszy, bez darmowych tokenów) i voyage-4-lite (słabsze dopasowanie).
- 2026-12-20 · Okna kolejnych wiadomości pakowane od pierwszej, do 3000 znaków; następne okno powtarza ostatnią wiadomość poprzedniego, gdy ma do 1000 znaków; wiadomość dłuższa niż 2400 znaków dzielona na numerowane części · nowa wiadomość na końcu zmienia tylko ostatnie okno, więc import wysyła do Voyage ogon rozmowy · odrzucono okna o stałej liczbie wiadomości (maile mają do 20 tys. znaków) i nakładanie po znakach.
- 2026-12-20 · Skrót fragmentu = sha256(model, wersja dzielenia, id wiadomości, tekst) · ten sam tekst pod tym samym modelem nigdy nie idzie drugi raz; zmiana modelu lub dzielenia sama przeindeksowuje · odrzucono znacznik „zindeksowane” na wiadomości.
- 2026-12-20 · Stan indeksu per (rozmowa, model), status ostatniego uruchomienia per model · licznik „X/Y” liczy rozmowę jako zindeksowaną, gdy jej wiadomości i dokumenty zgadzają się z liczbami, z których pocięto fragmenty; testy każdego pliku pracują pod własną nazwą modelu i nie nadpisują sobie stanu · odrzucono jeden globalny wiersz.
- 2026-12-20 · Osoba i kanał tylko z `archive_conversations` przez join; usunięcie rozmowy kasuje fragmenty kaskadą · przepięcie działa od razu bez Voyage · odrzucono kopię osoby we fragmencie.
- 2026-12-20 · `voyage-4`, 1024 wymiary, odległość kosinusowa, indeks HNSW, `hnsw.iterative_scan = relaxed_order` w funkcji wyszukiwania · filtr osoby nie ucina wyników indeksu · `truncation: false`, bo fragment jest dużo krótszy niż kontekst modelu, a błąd jest lepszy niż ciche ucięcie.
- 2026-12-20 · Indeksowanie wołane na końcu `importArchiveFile(input, deps)` w `@fa/core`; klucz przychodzi jako `ArchiveIndexDeps` z `apps/admin/src/lib/core-deps.ts` (§2a); `VOYAGE_API_KEY` w `dbEnvSchema`, bo panel czyta env przez `@fa/db/env` · odrzucono wywołanie w akcji (testy importu nie sprawdzałyby awarii).
- 2026-12-20 · Awaria Voyage zapisuje krótki powód (status HTTP, brak klucza) — nigdy tekst archiwum; „Index now” odpowiada „ok” także przy awarii dostawcy, bo powód pokazuje strona pod licznikiem · odrzucono drugi komunikat przy przycisku.
- 2026-12-20 · Bez zdarzeń w `inquiry_events`: indeksowanie nie zmienia stanu żadnego zapytania (archiwum FA-A.13 też ich nie emituje) · stan i awaria są w `archive_index_state` / `archive_index_status`.
- 2026-12-20 · Wektory do testu rankingu nagrywa sam test (`ARCHIVE_RANKING_RECORD=1`) zamiast osobnego skryptu · nagrane i sprawdzane są dokładnie te same teksty, plik kluczowany skrótem tekstu · odrzucono skrypt, który musiałby powtarzać cięcie i mógłby się rozjechać.
- 2026-12-20 · Migracja osobnym PR-em (#295), kod na nim (#294), jak w FA-A.13 (#285, #288) · `deploy-db.yml` wdraża migracje na prod tylko z `main`, a merge kodu od razu wdraża panel, więc karta przewodnika i Import padałyby, dopóki tabel nie ma na produkcji · odrzucono jeden PR z migracją i kodem.

## Notatki z realizacji
- 2026-12-17, tj: „baza wektorowa musi być w K1, bo z niej uzupełniane są dane”.
- 2026-12-20, tj: indeksowanie rusza samo po każdym imporcie; „Index now” na stronie Import do pierwszego pełnego indeksowania i nadrabiania, widoczny dla staff i admin; awaria Voyage nie psuje importu i pokazuje komunikat pod licznikiem.
- 2026-12-20, tj: model `voyage-4` zamiast `voyage-3.5` (cennik Voyage z 2026-11-25: 3.5 to starszy model bez darmowych tokenów; voyage-4 w tej samej cenie, pierwsze 200 mln tokenów za darmo).
- 2026-12-20, tj: klucz Voyage w pliku poza repo tylko do jednorazowego nagrania wektorów testu rankingu (próbki FA-A.13 i trzy pytania); opt-out z trenowania i zmienna w Vercelu po stronie tj, przed pierwszym „Index now” na produkcji.
- 2026-12-20: karta przewodnika pokazuje tylko linię licznika (komunikat o awarii i przycisk tylko na stronie Import), zgodnie z zatwierdzonym obrazem.
- 2026-12-20, tj: podgląd na żywo obejrzany — po wgraniu czatu WhatsApp Import pokazuje „Conversations indexed: 0/1” i „Indexing failed: VOYAGE_API_KEY is not set · 20 Dec 2026”; bez uwag.
- 2026-12-20, tj (review #294): migracja wydzielona do #295; kolejność: merge #295 → `deploy-db.yml` (zatwierdza tj) → odczyt produkcji → merge #294.

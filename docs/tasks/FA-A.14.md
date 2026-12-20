---
id: FA-A.14
title: Baza wektorowa z rozmów (nowy dostawca embeddingów dopuszczony przez tj 17.12)
stage: A
status: in_progress
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.14-vector-store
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

## Notatki z realizacji
- 2026-12-17, tj: „baza wektorowa musi być w K1, bo z niej uzupełniane są dane”.
- 2026-12-20, tj: indeksowanie rusza samo po każdym imporcie; „Index now” na stronie Import do pierwszego pełnego indeksowania i nadrabiania, widoczny dla staff i admin; awaria Voyage nie psuje importu i pokazuje komunikat pod licznikiem.
- 2026-12-20, tj: model `voyage-4` zamiast `voyage-3.5` (cennik Voyage z 2026-11-25: 3.5 to starszy model bez darmowych tokenów; voyage-4 w tej samej cenie, pierwsze 200 mln tokenów za darmo).

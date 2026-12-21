---
id: FA-A.15
title: AI wyciąga wartości pól przewodnika z rozmów, ze źródłem; kolejka do potwierdzenia
stage: A
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.15-guide-facts-extraction
pr: [299, 297]
depends_on: [FA-A.10, FA-A.14]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 8
owner: tj
---

# FA-A.15 — AI wyciąga dane przewodnika z rozmów

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (każda mutacja ma strażnika; każda zmiana stanu emituje zdarzenie)
- `docs/03-conventions.md`, `docs/02-data-model.md` — konwencje kodu, migracji i model danych
- `docs/05-agent-operations.md` §3 — bramki STOP przy migracjach
- FA-A.10 — katalog pól, akcja „zaproponuj”; FA-A.14 — wyszukiwanie fragmentów
- `apps/web/src/lib/ai/*` (po FA-A.06: `@fa/core`) — jak dziś wywołujemy Claude (model, klucz, testy z atrapą)
- skill `claude-api` — aktualne modele i ustrukturyzowane wyjście

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Krzychu nie wpisuje danych, tylko przeklikuje propozycje. AI czyta rozmowy przewodnika i dla każdego pola z katalogu proponuje wartość z cytatem i odnośnikiem do wiadomości. Bez cytatu nie ma propozycji — agent nigdy nie zgaduje.

## Jak to ma wyglądać
Na karcie przewodnika (FA-A.11) przycisk „Wyciągnij z rozmów” i data ostatniego przebiegu. Propozycje pojawiają się przy polach jak każda inna propozycja, ze źródłem: „WhatsApp 07.09: «we start early Nov»”. Na liście Guides rośnie licznik „do potw.”.

## Zakres
- [ ] Przebieg dla jednego przewodnika: dla każdej grupy pól wyszukanie fragmentów (FA-A.14) → wywołanie Claude z ustrukturyzowanym wyjściem (pole, wartość, cytat, id wiadomości, data) → zapis przez akcję „zaproponuj” z FA-A.10.
- [ ] Walidacja: cytat musi występować dosłownie w treści wskazanej wiadomości; inaczej propozycja odrzucona przed zapisem.
- [ ] Cennik: propozycje pozycji cennika (nazwa, liczba osób, cena, waluta, data źródła).
- [ ] Nigdy nie nadpisuje wartości potwierdzonej; propozycja różna od potwierdzonej trafia jako konflikt (widoczny w A.11).
- [ ] Nie odtwarza propozycji wcześniej odrzuconej (ta sama wartość i źródło).
- [ ] Przebieg dla wszystkich przewodników (kolejka, po kolei), uruchamiany ręcznie; koszt przebiegu w logu.

## Gotowe, gdy
- [ ] Test z atrapą modelu: odpowiedź z cytatem, którego nie ma w wiadomości → 0 propozycji (red proof „nie zgaduje”).
- [ ] Test: istniejąca wartość potwierdzona + inna propozycja → konflikt, potwierdzona bez zmian.
- [ ] Test: odrzucona propozycja nie wraca przy drugim przebiegu.
- [ ] Przebieg na lokalnych próbkach z FA-A.13 daje propozycje z odnośnikami (zrzut karty w `docs/proofs/FA-A.15/`).
- [ ] `pnpm turbo run typecheck lint test build` zielone.

## Poza zakresem
- Lokalizacje → FA-A.17. Bot korzystający z danych → FA-A.19. Automatyczne potwierdzanie czegokolwiek.

## Bramki STOP
- Pierwszy przebieg dla wszystkich przewodników na prod uruchamia tj (koszt modelu).

## Weryfikacja
```
pnpm turbo run typecheck lint test build
```

## Decyzje techniczne
- 2026-12-19 · Dosłowny cytat jako warunek propozycji · przekłada regułę tj „agent nigdy nie zgaduje” na sprawdzalny warunek w kodzie.
- 2026-12-21 · Zapis przebiegu w nowej tabeli, migracja jako osobny PR najpierw · data ostatniego przebiegu i koszt potrzebują miejsca w bazie · odrzucone: wyliczanie z propozycji.
- 2026-12-21 · Claude wywoływany przez stronę jak w FA-A.26 · panel nie ma klucza Anthropic · odrzucone: klucz w panelu.
- 2026-12-21 · Model ekstrakcji Claude Sonnet 5.5 z ustrukturyzowanym wyjściem · koszt i trafność przy ekstrakcji · odrzucone: Opus dla każdej grupy.
- 2026-12-21 · Bez `--not-with FA-A.26` przy pipeline · nakładające się pliki rozwiązywane przy merge; czekanie na #296 wstrzymałoby rdzeń · odrzucone: czekanie przed startem.
- 2026-12-21 · Koszt jako `cost_micros` (milionowe USD, liczba całkowita) + `cost_currency` · przebieg bez propozycji kosztuje ułamki centa, w centach byłby zerem · odrzucone: centy.
- 2026-12-21 · Reguła dosłowności cytatu: NFC, każdy ciąg białych znaków = jedna spacja, trim; wielkość liter, interpunkcja i cyfry muszą się zgadzać; cytat ≥ 3 znaki · Unicode i łamanie linii z eksportów nie mogą odrzucać prawdziwych cytatów · odrzucone: porównanie bez wielkości liter, dopasowanie rozmyte.
- 2026-12-21 · Walidacja w panelu (`@fa/core`), strona tylko woła model · panel ma bazę i `checkFieldValue`; odpowiedź modelu nie jest zaufana · odrzucone: walidacja na stronie.
- 2026-12-21 · Wiadomość z cytatu czytana ponownie z bazy z warunkiem `guide_id` · id podane przez model nie może wskazać rozmowy innego przewodnika · odrzucone: zaufanie id z odpowiedzi.
- 2026-12-21 · 11 części (grupy pól + cennik), po 8 fragmentów / 120 wiadomości, 4 naraz · mieści się w limicie 300 s strony · odrzucone: jedno wywołanie na całego przewodnika.
- 2026-12-21 · Błąd jednej części nie zatrzymuje pozostałych; przebieg `failed` z opisem „N of M parts failed” · to, co znalezione, zostaje zapisane · odrzucone: wszystko albo nic.
- 2026-12-21 · Przewodnik bez zaindeksowanej rozmowy: bez wyszukiwania i bez wywołania modelu, przebieg zapisany z kosztem 0 · nie płacimy za embedding zapytań do pustego indeksu.
- 2026-12-21 · Fake przy providers-fake zwraca zero propozycji · dema nie wymyślają danych przewodnika.
- 2026-12-21 · „Wszyscy” sterowane z przeglądarki, przewodnik po przewodniku · zakres wyklucza joby/cron; zamknięcie strony zatrzymuje, zrobione zostaje · odrzucone: kolejka.
- 2026-12-21 · `readGuideMessages` pomija id, które nie są UUID · stare źródła mają dowolny tekst w `source_ref`; zapytanie padało z 22P02.
- 2026-12-21 · Jedno wywołanie Voyage na przebieg (wszystkie zapytania naraz) · lokalny przebieg z prawdziwym kluczem: 11 zapytań naraz → 429 · odrzucone: ponawianie z odstępem.
- 2026-12-21 · Pozycja cennika z tego samego cytatu tej samej wiadomości jest znana pod każdą nazwą i w każdym stanie (sprawdzenie w warstwie danych, bez migracji) · model nazywa tę samą cenę różnie; reguła bazy porównuje nazwy · odrzucone: zmiana reguły bazy po wdrożeniu migracji.
- 2026-12-21 · Na 429 od Voyage: czekanie (Retry-After, inaczej 20 s; najwyżej 30 s naraz) i ponowienie, najwyżej 3 razy; potem błąd 429 jak dotąd · klucz na najniższym limicie Voyage odpowiada 429 po kilku wywołaniach na minutę; „wszyscy” robi jedno wywołanie na przewodnika · ≤ 90 s czekania mieści się w 300 s strony · odrzucone: dłuższe czekanie (20/40/60 s) — „Index now” mógłby przekroczyć 300 s.

## Notatki z realizacji
- 2026-12-16, tj: AI wypełnia wartości, admin (Krzychu) przeklikuje każdą.
- 2026-12-21, tj: przycisk „wszyscy przewodnicy” na liście Guides, dla staff; prawdziwy Claude i Voyage do lokalnego dowodu; źródło otwiera całą rozmowę w panelu bocznym nad kartą, dla całego staff; A.14 przyjęte; obraz z „What it should look like” w prompcie zatwierdzony.
- 2026-12-21, tj: klucze dodane w pipeline B; #297 zmergowany i wdrożony (deploy-db.yml na c7196bea); VOYAGE_API_KEY na Vercel (fjordanglers-admin) doda tj; do deferred: port 3421, preview strony bez klucza Supabase, prod bez przypisanych i zaindeksowanych rozmów.
- 2026-12-21, tj: ta sama reguła dla pól co dla cennika: wartość pola odczytana już z tego samego cytatu tej samej wiadomości, w dowolnym stanie (proponowana, potwierdzona, odrzucona), nie jest proponowana ponownie z inną wartością. Inna wartość z innej wiadomości czeka obok potwierdzonej jak dotąd.
- 2026-12-21, tj: podgląd obejrzany i przyjęty: karta Jon Seed z propozycją cennika, źródło otwiera całą rozmowę w panelu bocznym z podświetloną wiadomością 10:15, przebieg „wszyscy” na liście Guides.
- 2026-12-21, tj: ponawianie przy 429 od Voyage (testy: 429 dwa razy, potem odpowiedź → done; zawsze 429 → koniec z powodem). VOYAGE_API_KEY na Vercel (fjordanglers-admin) i pierwszy przebieg „wszyscy” na prod to STOP-y tj, otwarte, nie blokują merge.
- 2026-12-21, tj: accepted after review of #299 on c0a9bd66 — preview seen, 429 retry proven by tests (no live 429 occurred), CI green. Open on tj: VOYAGE_API_KEY on Vercel fjordanglers-admin; assign and index prod conversations; first all-guides prod run.

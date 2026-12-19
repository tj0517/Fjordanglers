---
id: FA-A.10
title: Dane przewodnika — stałe pola, cennik (pozycje × liczba osób, opcjonalny obszar), potwierdzenie każdej wartości
stage: A
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.10-guide-facts
pr: 266
depends_on: [FA-A.02]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 8
owner: tj
---

# FA-A.10 — Dane przewodnika: stałe pola, cennik, potwierdzanie

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (każda mutacja ma strażnika; każda zmiana stanu emituje zdarzenie)
- `docs/03-conventions.md`, `docs/02-data-model.md` — konwencje kodu, migracji i model danych
- `docs/05-agent-operations.md` §3 — bramki STOP przy migracjach
- `packages/db` — warstwa danych po FA-A.02 (tu trafiają nowe zapytania)
- tabela `guides` (dziś m.in. `commission_rate`, `pricing_model`, `gear_text`, `cancellation_policy`, `boat_*`, `languages`, `accepted_payment_methods`, `response_time_hours`, `terms_accepted_at`), `guide_private`, `experience_prices` — przeczytać definicje z migracji
- `apps/web/src/lib/ai/knowledge.ts` — jak agent dziś bierze wiedzę o przewodniku (`agent_knowledge`, kind `guide`)

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Jedno miejsce w bazie na dane o przewodniku, w którym każda wartość ma stan: propozycja (z rozmowy albo ze starego pola), potwierdzona przez człowieka albo odrzucona — razem ze źródłem. Z tych danych liczy się oferta i z nich bot podaje fakty. Ceny przewodnika żyją jako cennik: pozycje z cenami dla kolejnych liczb osób, opcjonalnie przypięte do obszaru.

## Jak to ma wyglądać
Bez ekranu — ekran to FA-A.11. Model danych wynika z ustaleń tj 17.12:

**Pola twarde** (każda wartość potwierdzana osobno):
| Grupa | Pola |
|---|---|
| Kto | nazwa, firma, kraj, region, baza, języki |
| Status współpracy | aktywny / zapasowy / kandydat / poza sezonem / nieaktywny; lokalizacje, dla których jest pierwszym wyborem |
| Kontakt | kanały, preferowany kanał, szybkość odpowiedzi |
| Umowa | nie wysłana / wysłana / zaakceptowana, data, kanał, dowód (plik — FA-A.16), dane strony: nazwa, adres, numer |
| Rozliczenie | zaliczka wymagana przez przewodnika, formy płatności, zasady anulacji |
| Zakres | co w cenie, co poza ceną, maks. liczba osób |
| Licencja | kto kupuje, czy przewodnik pomaga, orientacyjna cena |
| Odbiór | skąd, zasięg, godzina |
| Sezon | otwarty od, zamknięty od, najlepszy okres |

**Pola opisowe** (tekst, jedno potwierdzenie na pole): wody, gatunki, techniki wg sezonu, brodzenie czy łódź, trudność, dla początkujących, plan dnia, sprzęt klienta, plan B na pogodę, nocleg, ograniczenia i pułapki.

**Cennik** (nazwa „Cennik”, nie „offers” — to słowo zajęte przez oferty dla klientów):
```
CENNIK · Josh Hart
Full day · obszar: Taupō / Tūrangi · NZD
  2 os. 1 100    3 os. 1 200    [+ liczba osób]
  ważne od 09.2026 · źródło: WhatsApp 07.09   [potwierdź]
```
Pozycja: nazwa, obszar (opcjonalnie, FA-A.12), waluta, ceny dla kolejnych liczb osób, ważność od–do, źródło, stan.

**Jedna reguła ceny:** każda cena w cenniku to kwota, od której FA odlicza 10% i do której dolicza 20%. Pola „model rozliczenia” i „stawka netto” nie wchodzą do nowych danych.

## Zakres
- [ ] Odczyt stanu: kolumny `guides`/`guide_private` i ich wypełnienie na prod (SELECT count per kolumna, wkleja tj albo planer) — do raportu.
- [ ] Katalog pól w kodzie (`packages/core`, np. `guides/fields.ts`): klucz, grupa, typ (tekst, liczba, wybór, data, lista, plik), twarde/opisowe. Jedno źródło prawdy dla ekranu (A.11), AI (A.15) i bota (A.19).
- [ ] Migracja: tabela wartości pól (przewodnik, klucz pola, wartość, stan `proposed|confirmed|rejected`, rodzaj źródła, odnośnik do źródła, cytat, kto i kiedy potwierdził); jedna potwierdzona wartość na pole; historia zmian zostaje.
- [ ] Migracja: cennik — pozycje i ceny per liczba osób (kwoty w groszach/centach, waluta ISO), `area_id` nullable bez klucza obcego do czasu FA-A.12 albo z kluczem, jeśli A.12 idzie pierwsze — decyzja agenta w raporcie.
- [ ] RLS: odczyt i zapis tylko `admin` i `staff` (strażniki z FA-A.04); żadnego dostępu z klucza publicznego.
- [ ] Warstwa danych w `@fa/db` i akcje w `@fa/core`: zaproponuj, potwierdź, popraw (= potwierdzenie z nową wartością), odrzuć; każda akcja emituje zdarzenie z osobą.
- [ ] Funkcja ceny w `@fa/core`: z ceny cennika → kwota dla przewodnika (−10%), cena klienta (+20%), zaliczka FA — z testami na przykładach z tabeli tj (Seba 670 USD, Josh 1 100 NZD).
- [ ] Zasiew propozycji ze starych kolumn `guides` (jednorazowo, stan `proposed`, źródło „stare pole”) — skrypt, uruchamia tj.

## Gotowe, gdy
- [ ] Red proof: próba zapisania drugiej potwierdzonej wartości tego samego pola → błąd ograniczenia (wynik wklejony).
- [ ] Red proof RLS: klient z kluczem publicznym i sesja `guide` → 0 wierszy z obu tabel.
- [ ] Testy akcji: potwierdzenie emituje zdarzenie z identyfikatorem osoby; odrzucona propozycja nie wraca przy ponownym zasiewie tej samej wartości.
- [ ] Testy funkcji ceny na przykładach z opisu.
- [ ] `supabase db reset` przechodzi, `db diff --local` pusty, typy bez dryfu; `pnpm turbo run typecheck lint test build` zielone.

## Poza zakresem
- Ekran → FA-A.11. Obszary na mapie → FA-A.12. AI wyciągające wartości → FA-A.15. Pliki i umowa z dowodem → FA-A.16.
- Usunięcie albo zmiana starych kolumn `guides` (`commission_rate`, `pricing_model`…) — stary panel i strona dalej z nich czytają → deferred.
- Ustalenie, ile dostaje konkretny przewodnik — tj 17.12: „ustalimy w panelu”.

## Bramki STOP
- `db push` na prod wyłącznie przez `deploy-db.yml` (zatwierdza tj).
- Zasiew na prod uruchamia tj.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
supabase db reset && supabase db diff --local
```

## Decyzje techniczne
- 2026-12-19 · Wartości pól jako wiersze (pole × przewodnik), nie kolumny w `guides` · każda wartość potrzebuje własnego stanu, źródła i cytatu, a lista pól będzie rosła · odrzucono: kolumny + osobna tabela stanów (dwa miejsca do synchronizacji).
- 2026-12-19 · Katalog pól w kodzie, nie w bazie · lista pól zmienia się przez PR razem z ekranem i promptem AI.
- 2026-12-19 · Czwarty stan `superseded` · historia odróżnia wartość zastąpioną od odrzuconej i pamięta, kto ją potwierdził · odrzucono: osobną tabelę historii.
- 2026-12-19 · Wiersz się nie zmienia poza stanem; poprawka to nowy potwierdzony wiersz ze wskazaniem na poprzedni (`corrects_id`), a poprawiona propozycja staje się odrzucona · widać, co AI zaproponowało i co wpisał człowiek, a zasiew nie wraca ze starą wartością · odrzucono: nadpisywanie wartości.
- 2026-12-19 · Zapis przez funkcje bazy (`SECURITY INVOKER`, EXECUTE tylko `service_role`), audyt w tej samej transakcji · wzorzec repo (`guide_request_*`), nie potrzeba `SECURITY DEFINER` · odrzucono: `audit_trigger_fn` (bierze osobę z sesji, a klient serwisowy jej nie ma) i zapis audytu osobnym zapytaniem (wzorzec `landing.ts` gubi wpis przy awarii).
- 2026-12-19 · Jeden wiersz audytu na każdy zmieniony wiersz, więc potwierdzenie zastępujące starszą wartość daje dwa · pełna historia po `record_id`.
- 2026-12-19 · Poza brakiem polityk także `REVOKE ALL` dla `anon` i `authenticated` · surowsza opcja; sesja dostaje „permission denied” zamiast pustej listy · odrzucono: samo RLS (deferred FA-M.09 opisuje to ryzyko).
- 2026-12-19 · Po potwierdzeniu jednej propozycji pozostałe dla tego pola dalej czekają · o każdej wartości decyduje człowiek.
- 2026-12-19 · Ta sama wartość nie jest proponowana ponownie, gdy czeka albo jest potwierdzona; odrzucona wraca tylko z innej wiadomości, a ze starej kolumny nigdy · zgodne z FA-A.15 („ta sama wartość i źródło”).
- 2026-12-19 · `choice` tylko tam, gdzie tj podał wartości (status, umowa), tak/nie i lista krajów; reszta to tekst albo lista · bez wymyślania zamkniętych odpowiedzi.
- 2026-12-19 · Początek i koniec sezonu jako dzień i miesiąc bez roku · sezon wraca co rok.
- 2026-12-19 · `area_id` bez klucza obcego · FA-A.12 jeszcze nie istnieje i go doda.
- 2026-12-19 · Usunięcie przewodnika usuwa jego dane (`ON DELETE CASCADE`) · tak działa reszta tabel przewodnika; wpisy audytu zostają.
- 2026-12-19 · Pół centa zaokrąglane w górę w obu procentach, zaliczka jako różnica · suma zgadza się z konstrukcji.
- 2026-12-19 · „Tylko serwer” przez import `../server` (`next/headers`), bez paczki `server-only` · build odrzuca taki import w kodzie przeglądarki, a nie dochodzi zależność.
- 2026-12-19 · Zasiew czyta tylko kolumny o tym samym znaczeniu co pole; kolumny niejednoznaczne czekają na odpowiedź tj (niżej).

## Notatki z realizacji
- 2026-12-17, tj: AI wypełnia, Krzychu przeklikuje każdą wartość; cennik z cenami per liczba osób, opcjonalnie per obszar; jedna reguła ceny (−10% / +20%).
- 2026-12-19, agent: pytania do tj, otwarte. Zasiew pomija te kolumny do czasu odpowiedzi: (1) `status` / `is_hidden` a status współpracy; (2) `terms_accepted_at` a umowa; (3) `cancellation_policy`, `accepted_payment_methods`, `default_balance_payment_method` — prawie wszędzie wartość domyślna kolumny; (4) `invite_email` a kontakt. Osobno (5): dwie potwierdzone pozycje cennika o tej samej nazwie i obszarze, ważne w tym samym czasie. Treść pytań w PR.
- 2026-12-19, tj: review OK (PR #266) — all acceptance criteria proven, CI green on 8832d11. Prod migration and seed not run yet; questions 1–5 open with tj.
- 2026-12-19, tj (przy FA-A.11): odpowiedź na pytanie 5 — przy dwóch potwierdzonych cenach za to samo Krzychu wybiera na miejscu: zastąpić starą albo zostawić obie z datami, które się nie nakładają. Pytania 1–4 dalej otwarte.

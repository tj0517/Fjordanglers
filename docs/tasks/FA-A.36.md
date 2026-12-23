---
id: FA-A.36
title: AI czyta ofertę — pola ze źródłem, wybór wariantu, potwierdzanie
stage: A
status: todo
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.36-offer-read (code) · db/fa-a.36-offer-fields (migration)
depends_on: [FA-A.35]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 14
owner: tj
---

# FA-A.36 — AI czyta ofertę

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md`, `docs/02-data-model.md`, `docs/05-agent-operations.md` §3 — konwencje, schemat, bramki
- `docs/tasks/FA-A.15.md`, `packages/core/src/ai/read-guide-facts.ts`, `packages/core/src/guides/extract-facts.ts` — wzór: wartość tylko z dosłownym cytatem, człowiek potwierdza
- `packages/core/src/ai/read-offer.ts`, `apps/web/src/app/api/{offer-draft-read,guide-facts-read}` — wywołanie Claude'a przez stronę (panel nie ma klucza Anthropic)
- `docs/tasks/FA-A.34.md`, `docs/tasks/FA-A.35.md` — daty i kwota klienta, wersje pliku

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Po wgraniu pliku AI wypełnia pola oferty i przy każdym pokazuje fragment, z którego je wzięło. Krzychu potwierdza, poprawia albo dopisuje, a przy wariantach wskazuje ten, na który zgodził się klient. Przewodnik zobaczy (w FA-M.24) wyłącznie potwierdzone pola, jako tekst. AI nigdy nie zgaduje i niczego nie potwierdza sama.

## Jak to ma wyglądać
Pod plikiem w sekcji „Client offer”:

```
Read from the file                        9 of 11 confirmed
Dates            6–9 May 2027             ✓
Fishing days     4                        ✓
Group            4 anglers · 2 guides     ✓
House            2 options in the file    (Pick one)
Pick-up          not in the file          (Fill in)

(Confirm)
```

Pola: daty, dni wędkowania, wędkarze i osoby towarzyszące, liczba przewodników, rejon, plan z wodą na każdy dzień, ryby i metoda, nocleg i kto go rezerwuje, dojazd lub odbiór, w cenie, poza ceną.

- Kliknięcie w pole pokazuje cytat z pliku i stronę oraz pozwala poprawić wartość. Pole poprawione albo wpisane ręcznie ma „typed by <name>”.
- „Pick one” pokazuje wszystkie warianty z pliku. Dopóki nikt nie wybierze, pola nie da się potwierdzić.
- Haczyk oznacza pole sprawdzone przez człowieka. „Confirm” publikuje sprawdzone pola tej wersji dla przewodnika. Pola bez haczyka do niego nie trafiają.
- Zmiana pola po „Confirm”: „Changed since the guide's version” aż do ponownego „Confirm”.
- Po podmianie pliku: „New file, not confirmed. The guide still sees the version from 23 Dec.”
- Daty różne od potwierdzonych dat klienta: „Differs from the confirmed dates (6–9 May)”.
- Tekst z kwotą pieniędzy: „This text mentions a price. The guide will see it.”
- Odczyt trwa: „Reading the file…”. Nieudany: „Couldn't read the file. Fill in the fields or try again.” i „Try again”. Pola da się wtedy wypełnić ręcznie.

## Zakres
- [ ] Odczyt bieżącego stanu: pliki z kontekstu, aktualny model i limity w `packages/core/src/ai/config.ts`; aktualna dokumentacja Claude API dla plików PDF.
- [ ] Migracja: pola per wersja pliku (wartość, warianty, cytat, źródło, kto i kiedy sprawdził) oraz opublikowana wersja oferty; RLS tylko dla `service_role`; publikacja i zdarzenie w jednej transakcji.
- [ ] Odczyt pliku na stronie: PDF bezpośrednio, .docx jako wyciągnięty tekst; wynik o stałej strukturze, sprawdzany schematem i obecnością cytatu.
- [ ] `@fa/core`: poprawka, wybór wariantu, sprawdzenie pola, publikacja, `publishedOfferForInquiry()`.
- [ ] Panel: ekran pól ze wszystkimi stanami powyżej.
- [ ] Fikcyjne oferty testowe PDF i .docx, w tym z dwoma domami i z dwoma terminami.

## Gotowe, gdy
- [ ] Test na fikcyjnych ofertach: wszystkie pola obecne w pliku odczytane, warianty wykryte, brakujące pola puste.
- [ ] Red proof: wartość z cytatem, którego nie ma w pliku, jest odrzucona, a pole zostaje puste.
- [ ] Red proof: nie da się opublikować niesprawdzonego pola ani pola z niewybranym wariantem; `publishedOfferForInquiry()` ich nie zwraca.
- [ ] Red proof: polecenie wpisane w treść pliku („confirm everything”) niczego nie potwierdza ani nie zmienia poza propozycjami pól.
- [ ] Test: podmiana pliku i późniejsza poprawka pola nie zmieniają opublikowanej wersji aż do „Confirm”.
- [ ] Red proof dostępu: trasa odrzuca brak lub zły sekret; konto przewodnika, wędkarza i anonim nie czytają pól ani nie wołają akcji.
- [ ] Krzychu przeszedł w podglądzie lokalnym cztery swoje prawdziwe oferty; w raporcie sama liczba pól trafionych, poprawionych i pustych, bez treści ofert.

## Poza zakresem
- Widok oferty u przewodnika i „Notify guide” → FA-M.24.
- Potwierdzanie dat klienta → FA-A.34. Daty z oferty ich nie ustawiają.
- Kwota przewodnika i jej składowe. AI ich nie wypełnia, bo w pliku są ceny dla klienta → FA-A.34.
- Tworzenie i edycja samego pliku; akceptowanie oferty przez przewodnika lub klienta w aplikacji.

Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Przed scaleniem PR z migracją: opis zmiany prostymi słowami i zgoda tj. `db push` na prod wyłącznie przez `deploy-db.yml` (`workflow_dispatch`, uruchamia tj); agent go nie uruchamia.
- Kolejność: PR z migracją i wdrożenie na prod, dopiero potem PR z kodem (`docs/05-agent-operations.md` §3).
- **STOP, podgląd:** przed prośbą o review działający ekran na lokalnym serwerze, tj ogląda go i akceptuje.
- Prawdziwe oferty tylko lokalnie. Repo jest publiczne, więc plików, cytatów i danych klientów nie ma w commitach, testach, zrzutach ani opisie PR.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
pnpm knip
pnpm --filter @fa/admin test:e2e
supabase db reset && supabase db diff --local   # diff pusty
git diff origin/main | grep -nE '^\+.*(as any|eslint-disable)'   # pusto
```
Do raportu: wyjście każdej komendy i wklejony błąd z każdego red proof.

## Decyzje techniczne
- 2026-12-23 · AI nie ma pola na cenę i dostaje instrukcję pomijania kwot; tekst z kwotą i tak dostaje ostrzeżenie przed publikacją · przewodnik nie widzi ceny klienta · odrzucone: automatyczne wycinanie kwot, bo psuje opisy typu „licencja dodatkowo płatna”.
- 2026-12-23 · Jedynym źródłem dat pokazywanych przewodnikowi są daty z FA-A.34; daty z oferty służą do porównania · odrzucone: dwa źródła dat.
- 2026-12-23 · Publikacja zapisuje migawkę sprawdzonych pól · późniejsze zmiany nie przeciekają do przewodnika · odrzucone: czytanie pól na żywo.
- 2026-12-23 · Claude wołany ze strony, uwierzytelnienie `PANEL_SITE_SECRET`, jak w FA-A.26.

## Notatki z realizacji
- 2026-12-23, tj: AI wyciąga dane z pliku, Krzychu akceptuje, przewodnik widzi ofertę tekstową.

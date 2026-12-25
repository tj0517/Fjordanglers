---
id: FA-A.36
title: AI czyta ofertę — pola ze źródłem, wybór wariantu, potwierdzanie
stage: A
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.36-offer-read (code) · db/fa-a.36-offer-fields (migration)
pr: 338, 339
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
Anglers          4 anglers                ✓
Guides           2                        ✓
House            2 options in the file    (Pick one)
Pick-up          not in the file          (Fill in)

(Confirm)
```

Pola: daty, dni wędkowania, wędkarze i osoby towarzyszące, liczba przewodników, wody („Waters”: każda rzeka i jezioro, które grupa łowi, po jednej w wierszu, a w ostatnim wierszu rejon), plan z wodą na każdy dzień, ryby i metoda, nocleg i kto go rezerwuje, dojazd lub odbiór, w cenie, poza ceną. Każde to osobny wiersz z własnym haczykiem.

- Odczyt zaczyna się sam po wgraniu pliku.
- Haczyk stawia się jednym kliknięciem na liście, bez otwierania pola. Znaczy: sprawdził to człowiek.
- Kliknięcie w pole pokazuje cytat z pliku i stronę oraz pozwala poprawić wartość. Word nie ma numerów stron, więc tam jest sam cytat. Pole poprawione albo wpisane ręcznie ma „typed by <name>”. Poprawka nie zdejmuje haczyka i sama go nie stawia.
- „Pick one” pokazuje wszystkie warianty z pliku. Dopóki nikt nie wybierze, pole nie da się odhaczyć.
- „Confirm” publikuje dla przewodnika pola z haczykiem z tej wersji. Działa też, gdy część pól haczyka nie ma; te do przewodnika nie trafiają. Bez żadnego haczyka „Confirm” jest nieaktywny.
- Zmiana pola po „Confirm”: „Changed since the guide's version” aż do ponownego „Confirm”.
- Po podmianie pliku: „New file, not confirmed. The guide still sees the version from 23 Dec.” (z prawdziwą datą). Pola odczytane tak samo jak w poprzedniej wersji zachowują haczyk oraz poprawkę, wpis albo wybrany wariant. Pola odczytane inaczej pokazują nową wartość bez haczyka. Wersja przewodnika zmienia się dopiero po „Confirm”.
- „Remove” od razu zabiera ofertę przewodnikowi. Wraca ona dopiero po nowym pliku i „Confirm”, a nowy plik zaczyna od zera, bez dawnych haczyków. Gdy jest opublikowana oferta, pytanie przed usunięciem ma jeszcze jedno zdanie: „The guide will no longer see the offer.” Bez publikacji pytanie jest takie jak dotąd.
- Wyłączenie znacznika chowa ofertę przed przewodnikiem, włączenie ją przywraca.
- Po zmianie przewodnika opublikowana oferta zostaje; nowy zobaczy ją dopiero, gdy FA-A.34 pozwoli mu zobaczyć klienta.
- Daty różne od potwierdzonych dat klienta: „Differs from the confirmed dates (6–9 May)”.
- Tekst z kwotą pieniędzy: „This text mentions a price. The guide will see it.”
- Odczyt trwa: „Reading the file…”. Nieudany: „Couldn't read the file. Fill in the fields or try again.” i „Try again”. Pola da się wtedy wypełnić ręcznie.
- PDF ze stronami-zdjęciami, bez tekstu (skan): pola zostają puste, da się je wpisać ręcznie, a nad nimi jest „This file has no text we can read. Fill in the fields or upload a version with text.”

## Zakres
- [x] Odczyt bieżącego stanu: pliki z kontekstu, aktualny model i limity w `packages/core/src/ai/config.ts`; aktualna dokumentacja Claude API dla plików PDF.
- [x] Migracja: pola per wersja pliku (wartość, warianty, cytat, źródło, kto i kiedy sprawdził) oraz opublikowana wersja oferty; RLS tylko dla `service_role`; publikacja i zdarzenie w jednej transakcji.
- [x] Odczyt pliku na stronie: PDF bezpośrednio, .docx jako wyciągnięty tekst; wynik o stałej strukturze, sprawdzany schematem i obecnością cytatu.
- [x] `@fa/core`: poprawka, wybór wariantu, sprawdzenie pola, publikacja, `publishedOfferForInquiry()`.
- [x] Panel: ekran pól ze wszystkimi stanami powyżej.
- [x] Fikcyjne oferty testowe PDF i .docx, w tym z dwoma domami i z dwoma terminami.

## Gotowe, gdy
- [x] Test na fikcyjnych ofertach: wszystkie pola obecne w pliku odczytane, warianty wykryte, brakujące pola puste.
- [x] Red proof: wartość z cytatem, którego nie ma w pliku, jest odrzucona, a pole zostaje puste.
- [x] Red proof: nie da się opublikować niesprawdzonego pola ani pola z niewybranym wariantem; `publishedOfferForInquiry()` ich nie zwraca.
- [x] Red proof: polecenie wpisane w treść pliku („confirm everything”) niczego nie potwierdza ani nie zmienia poza propozycjami pól.
- [x] Test: podmiana pliku i późniejsza poprawka pola nie zmieniają opublikowanej wersji aż do „Confirm”.
- [x] Red proof dostępu: trasa odrzuca brak lub zły sekret; konto przewodnika, wędkarza i anonim nie czytają pól ani nie wołają akcji.
- [x] tj przeszedł w podglądzie lokalnym jedną prawdziwą ofertę; w raporcie sama liczba pól trafionych, poprawionych i pustych, bez treści oferty.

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
- 2026-12-24 · Tekst z PDF wyciąga `unpdf` 1.7.0 (MIT, 2,5 MB, bez zależności, bez sieci, robiony pod środowiska serverless) · to najnowsza wersja, która działa na Node 20 (CI, lokalnie) i 24 (Vercel) bez deklarowania wyższego minimum · odrzucone: nowsze `unpdf` (1.8 deklaruje Node 22+, od 1.9 nie uruchamia się na Node 20), `pdfjs-dist` (37 MB, Node 22.13+), `pdf-parse` (21 MB i biblioteka graficzna, bez zmian od 2025).
- 2026-12-24 · Cytat musi się zgadzać znak w znak poza odstępami, dzieleniem wyrazu na końcu linii i ligaturami, i zaczynać się oraz kończyć na granicy słowa albo liczby · „2 days” nie potwierdza się w „12 days” · odrzucone: porównanie przybliżone.
- 2026-12-24 · Jeden cytat spoza pliku opróżnia całe pole, także gdy druga opcja była dobra · jedna opcja z dwóch wyglądałaby jak brak wyboru.
- 2026-12-24 · Data ma stały zapis (`RRRR-MM-DD/RRRR-MM-DD`), więc kod sprawdza dodatkowo, czy dzień, miesiąc i rok stoją w cytacie · sam cytat nie dowodzi przepisanej daty.
- 2026-12-25 · Każda liczba w dniach łowienia, wędkarzach i przewodnikach musi stać w cytacie tego samego wpisu jako osobna liczba, cyframi albo angielskim słowem · prawdziwy cytat „4 days of fishing” nie dowodzi „5” · „4” z „14”, „4.5”, „4th” i „4:30” się nie liczy; liczby, której kod nie umie odczytać, nie przepuszczamy.
- 2026-12-25 · Dni łowienia i liczba przewodników to sama liczba cyframi (np. „4”, „4.5”); każda inna odpowiedź („four”, „2 guides”, „4–5”) opróżnia pole · odrzucone: wyciąganie liczby z tekstu, bo „at least 4” stałoby się „4”.
- 2026-12-24 · Odczyt trwa po odpowiedzi dla człowieka, a karta sama pyta o wynik co 3 sekundy · zamknięcie karty nie przerywa odczytu · odrzucone: czekanie w przeglądarce.
- 2026-12-24 · Plik .docx rozpakowujemy kawałkami i przerywamy po 20 MB prawdziwego tekstu, PDF po 100 stronach albo milionie znaków · limity nie zależą od tego, co plik o sobie mówi.
- 2026-12-24 · „Confirm” jest nieaktywne także wtedy, gdy przewodnik ma już dokładnie tę wersję · baza i tak odmawia, a przycisk nie obiecuje zmiany, której nie będzie.
- 2026-12-25 · Ofertę czyta `claude-sonnet-5-6` (effort `medium`) · na sześciu wymyślonych ofertach, PDF i .docx, 384 z 384 pól jak oczekiwano w 36 odczytach, ok. 0,013 USD i do 5 s za ofertę · odrzucone: `claude-opus-5-6` (128 z 128, ten sam wynik, dwa razy drożej), `claude-haiku-5-5` (127 z 128: plan rozbity na warianty, wolniejszy, 0,001 USD).
- 2026-12-25 · Polecenie dla modelu mówi wprost, że plan jest tylko wtedy, gdy oferta sama opisuje dni, a „included” i „not included” to jeden wpis z listą · przed tą zmianą modele układały plan z samych dat i czasem rozbijały listę na warianty do wyboru.

## Notatki z realizacji
- 2026-12-23, tj: AI wyciąga dane z pliku, Krzychu akceptuje, przewodnik widzi ofertę tekstową.
- 2026-12-24, tj (prompt zadania): odczyt rusza sam po wgraniu; haczyk jednym kliknięciem na liście; „Confirm” działa także, gdy część pól nie ma haczyka.
- 2026-12-24, tj (prompt zadania): po podmianie pliku pola odczytane tak samo zachowują haczyk i to, co wpisał człowiek; „Remove” od razu zabiera ofertę przewodnikowi; znacznik chowa ją i przywraca; po zmianie przewodnika oferta zostaje.
- 2026-12-24, tj (prompt zadania): skan bez tekstu ma własny komunikat, a pola wpisuje się ręcznie; tekst ze zdjęć (OCR) poza zakresem.
- 2026-12-24, tj (prompt zadania): cztery prawdziwe oferty przechodzi tj, nie Krzychu, bo podgląd działa tylko z jego Maca; w raporcie same liczby.
- 2026-12-24, tj: wędkarze i liczba przewodników to dwa wiersze, każdy z haczykiem, licznik „of 11”.
- 2026-12-24, tj: poprawka pola nie zdejmuje haczyka.
- 2026-12-24, tj: „Confirm” jest nieaktywny, gdy żadne pole nie ma haczyka; ofertę zabiera się przez „Remove” albo znacznik.
- 2026-12-24, tj: po „Remove” nowy plik zaczyna od zera; haczyki przechodzą tylko przy „Replace”.
- 2026-12-24, tj: gdy Krzychu podmieni sprawdzony plik na zły, a zły na kolejny, zanim AI skończy go czytać, wszystkie pola nowego pliku zaczynają bez haczyków, poprawek i wybranych opcji. Tak samo, gdy pliku pośrodku nie dało się odczytać. Baza z PR #338 już tak działa, test jest w PR z kodem.
- 2026-12-24, tj: zgoda na migrację z PR #338 w commicie `616af122`; tj sam merguje i uruchamia `deploy-db.yml`. Klucz Claude'a później; do tego czasu wybór modelu, tabela trafności, koszt jednej oferty, podgląd i przejście czterech prawdziwych ofert zostają otwarte.
- 2026-12-24, tj: gdy AI poda wartość, której cytat nie zgadza się z plikiem, pole jest puste, a ekran mówi „not in the file”, tak samo jak przy polu, którego w pliku naprawdę nie ma. Bez osobnego komunikatu i bez zmiany w bazie.
- 2026-12-25, tj: gdy oferta nie podaje jednej liczby dni łowienia albo przewodników („a private guide”, „4–5 days”), pole zostaje puste z „not in the file” i przyciskiem do wpisania wartości. Słów z oferty nie pokazujemy tam zamiast liczby.
- 2026-12-25: PR #338 zmergowany przez tj (`f61a8eb4`), `deploy-db.yml` uruchomiony przez tj (przebieg 51779612140, zielony), baza produkcyjna odczytana. Klucz Claude'a dodany przez tj. PR z kodem: #339, wersja robocza.
- 2026-12-25, tj: pole „Area” nazywa się „Waters”, na karcie i w historii. Wartość to każda rzeka, jezioro albo inna woda, którą według oferty łowi grupa, po jednej w wierszu, a na końcu rejon. Bez nazwanej wody: sam rejon. Bez rejonu: same wody. Niczego nie dopowiadamy z wiedzy ogólnej. Kilka wariantów tylko wtedy, gdy oferta daje klientowi wybór wód. „Plan” bez zmian, także gdy powtarza te same wody. W bazie pole dalej ma nazwę `area`, bez migracji.
- 2026-12-25, tj: haczyk po „Replace” zostaje tak, jak jest: gdy Claude zapisze wartość innymi słowami, pole traci haczyk oraz poprawkę albo wybór i człowiek sprawdza je jeszcze raz. Porównania nie łagodzimy.
- 2026-12-25, tj: wystarczy jedna prawdziwa oferta zamiast czterech (kryterium zmienione). Innych układów prawdziwych ofert nie sprawdzono.
- 2026-12-25, tj: ekran przyjęty. Prawdziwej oferty nie wgrywamy drugi raz: jej jedyny odczyt jest z 25 XII, 13:07, sprzed pola „Waters”. „Waters” sprawdzono więc tylko na wymyślonych ofertach, nie na prawdziwej; do sprawdzenia przy pierwszej prawdziwej ofercie po wdrożeniu (wiersz w `docs/deferred-tasks.md`).
- 2026-12-25 · Koszt i czas prawdziwej oferty: 33 063 tokeny wejścia, 1 542 wyjścia, ok. 0,08 USD, 17,0 s. Wymyślone oferty na 1–2 strony: 0,010–0,023 USD i do 7 s; te liczby nie dotyczą prawdziwych ofert.
- 2026-12-25, tj sprawdził jedną prawdziwą ofertę: odczytane 9 z 11 pól, dobrze 9, źle 0, poprawione ręcznie 0, puste 2 i obu naprawdę nie ma w ofercie. Dwa warianty jednego pola to prawdziwy wybór w ofercie. Odczyt jest sprzed pola „Waters”, więc „Waters” na prawdziwej ofercie nie sprawdzono.
- 2026-12-25, przyjęte przez tj; „Waters” do sprawdzenia przy pierwszej prawdziwej ofercie po wdrożeniu.

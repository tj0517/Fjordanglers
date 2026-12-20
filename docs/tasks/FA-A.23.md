---
id: FA-A.23
title: Karta zapytania — wątek ze wszystkich kanałów, podsumowanie, ręczna poprawka fazy
stage: A
status: done
difficulty: M
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.23-inquiry-card   # PR 2 (code); PR 1 (migration only): feat/fa-a.23-inquiry-card-db
pr: 289   # PR 2 (code); PR 1 (migration only): 287
depends_on: [FA-A.22]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 5
owner: tj
---

# FA-A.23 — Karta zapytania

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (strażnik przy każdej mutacji; zdarzenie przy każdej zmianie stanu; pieniądze w centach)
- `docs/01-architecture.md` §4 (maszyna stanów), `docs/03-conventions.md`, `docs/05-agent-operations.md`
- `@fa/core`: `messages/*`, `inquiries/history.ts`; `unmatched_messages`; FA-A.20, FA-A.21

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Cała rozmowa z klientem i z przewodnikiem o tym zapytaniu w jednym miejscu, z podsumowaniem AI i możliwością ręcznej poprawki fazy.

## Jak to ma wyglądać
**Uzgodnione z tj 2026-12-20.** Teksty interfejsu po angielsku, podsumowania AI po polsku.
```
← Inquiries
John P.                              Phase: Collecting info (select)
john@example.com · phone             Handed over (tick, only when Paid)
NZ · 2 anglers · 3 days

Summary
One sentence
• agreed  • missing  • next step
-------------------------------------------------------------
Inquiry form             12 Dec, 14:02   text
(mail icon) You          12 Dec, 15:10   text
(mail icon) Client       13 Dec, 09:41   text
(mail icon) You to guide 13 Dec, 10:05   text
-------------------------------------------------------------
History (collapsed: what, who, when)
```
- **Otwieranie:** klik w wiersz listy otwiera kartę; powrót zachowuje filtry.
- **Wątek:** od najstarszej, pełny tekst, długie wiadomości zwinięte poza ostatnią. Ikona kanału i autor (Client, You, You to guide, Guide) przy każdej; tekst formularza pierwszy. Bez szkiców (FA-A.24) i bez tego, co do nikogo nie dotarło.
- **Faza:** wybór pokazuje tylko ruchy dozwolone z obecnej fazy. Lost pyta o powód (istniejąca lista) i opcjonalny komentarz; Postponed o datę powrotu; Cancelled o potwierdzenie; Paid o kwotę, walutę i datę wpłaty — zapis rejestruje zaliczkę i wyłącza aktywny link. Gdy zaliczka już jest, Paid nie ma formularza.
- **Data powrotu:** na odłożonym zapytaniu do zmiany w miejscu. Zostaje Postponed; historia pokazuje starą datę, nową i osobę. Znacznik „client wrote” bez zmian.
- **Handed over:** tylko w Paid, bez cofania; pokazuje kto i kiedy.
- **Klient płaci stary link, gdy zapytanie jest Postponed:** samo przechodzi do Paid, z jakiejkolwiek fazy je odłożono; data powrotu znika.
- **Kropka „nieprzeczytane”:** zapala ją nowe zapytanie albo wiadomość od klienta lub przewodnika, nasza nigdy. Gaśnie po otwarciu, osobno dla każdej osoby. W dniu uruchomienia nic się nie świeci, nowa osoba zaczyna bez kropek. Działa też w Postponed i Closed, a nagłówek zwiniętej sekcji mówi, że w środku jest coś nieprzeczytanego.
- **Filtr Unread** obok „Waiting for us”; łączy się z innymi i zostaje w adresie.
- **Stany:** brak podsumowania = brak sekcji; nieznane fakty pominięte, bez pustych etykiet i kresek; nieudany odczyt to błąd, nigdy pusta karta; nieznane zapytanie to „not found”.
- **Telefon:** ta sama treść, jedno pod drugim.

## Zakres
- [x] PR 1, sama migracja: gdzie system zapisuje, co kto przeczytał; RLS i uprawnienia w tej samej migracji, tylko service role; typy z lokalnej bazy. Numer późniejszy niż FA-A.12 i FA-A.13.
- [x] Odczyt karty w `@fa/core` obok `list.ts` (server-only, strażnik u wołającego), ze wspólnym kodem faktów, autorów i statusów wiadomości; rzuca, gdy czegoś nie da się odczytać.
- [x] Strona karty w `apps/admin` przez `staffPage()`; wiersze listy ją otwierają.
- [x] Akcje serwerowe (`requireStaff()` + zod na `unknown`): faza przez `transition()`, zaliczka przez `recordPastPayment()`, data powrotu, Handed over przez `markHandedOver()`, oznaczenie przeczytania tylko za siebie.
- [x] Zwykła zmiana fazy odmawia `paid` bez zarejestrowanej zaliczki; akcja zaliczki sprawdza na serwerze, że Paid jest osiągalne z obecnej fazy.
- [x] Panel nie dostaje klucza Stripe: link wyłącza podpisane wywołanie strony (`PANEL_SITE_SECRET`). Gdy się nie da, nic nie jest zapisane, a osoba widzi dlaczego.
- [x] Zmiana daty powrotu w silniku: te same reguły daty, compare-and-set, własne zdarzenie ze starą i nową datą; nieudane zdarzenie cofa zmianę.
- [x] `transitionToPaid()`: zaliczka na zapytaniu odłożonym z dowolnej fazy kończy się w Paid; `transition()` i ręczny wybór nadal odmawiają Postponed → Paid.
- [x] Zmiany fazy z panelu niosą te same fakty do lejka co w starym panelu, bez nowej zmiennej środowiskowej.
- [x] Przeczytane tylko po prawdziwym otwarciu karty, nigdy po prefetchu, i tylko do najnowszej pokazanej wiadomości.
- [x] Kropka, dopisek w nagłówku i filtr na liście; nadal jeden odczyt listy, poprawny powyżej 1000 wiadomości i 1000 znaczników.
- [x] Dwa wiersze FA-A.20 w `docs/deferred-tasks.md` rozstrzygnięte (data powrotu; wpłata w trakcie odłożenia).

## Gotowe, gdy
- [x] E2e: wiersz otwiera kartę; powrót zachowuje filtry.
- [x] E2e: ręczna zmiana fazy zapisuje `status.changed` z id osoby; wybór pokazuje dokładnie `nextStatuses()`.
- [x] Red proof: niedozwolony ruch wysłany wprost do akcji odrzucony, bez zapisu i zdarzenia; tak samo Lost bez powodu, Postponed bez daty lub z przeszłą.
- [x] Paid z kwotą, walutą i datą: zaliczka w groszach z kursem tego dnia, oba zdarzenia, brak aktywnego linku. Red proofs: samo `paid` bez zaliczki; zaliczka z fazy bez drogi do Paid; nieudane wyłączenie linku niczego nie zmienia.
- [x] Data powrotu: nadal Postponed, zdarzenie ze starą datą, nową i osobą. Red proofs: data z przeszłości; nieudane zdarzenie przywraca starą.
- [x] Wpłata przez Stripe na zapytaniu odłożonym z każdej fazy przed płatnością kończy się w Paid bez daty powrotu. Red proof: ręcznie Postponed → Paid odrzucone. Ścieżka zapytanie → oferta → zaliczka nadal przechodzi.
- [x] Handed over: w Paid z osobą i czasem, faza bez zmian; odmowa poza Paid i za drugim razem.
- [x] Testy wątku: kolejność, ikona i autor dla maila, WhatsApp i Instagrama, wiadomości przewodnika, szkice i nieudane pominięte, długie zwinięte poza ostatnią (dane syntetyczne).
- [x] Testy kropki: nowe zapytanie; wiadomość klienta i przewodnika tak, nasza nie; otwarcie gasi jednej osobie; wiadomość w trakcie otwartej karty zostaje nieprzeczytana; nic na starcie i dla nowej osoby; prefetch niczego nie gasi; Unread łączy się z innym filtrem.
- [x] Red proof dostępu: przewodnik, wędkarz i anonim nie dostają karty ani żadnej akcji, nie czytają i nie piszą znaczników przez API.
- [x] Nieudany odczyt pokazuje błąd; karta bez podsumowania, kraju i długości nie ma pustych etykiet.
- [x] Zrzuty w ignorowanym przez git `.fa-proofs/FA-A.23/`, nie w repo (tj, 2026-11-29).
- [x] Typecheck, lint, test, build, knip zielone; `supabase db reset` i `supabase db diff --local` czyste; CI `check`, `knip`, `db`, `secrets` zielone na obu PR-ach.

## Poza zakresem
- Pisanie i wysyłka wiadomości, szkice, SMS → FA-A.24 (baza nie zna jeszcze kanału SMS, więc nie ma jego ikony).
- Liczniki ciszy, przypomnienia, automatyczny powrót odłożonych → FA-A.25. Oferty i linki → FA-A.26. Prośby do przewodnika → FA-A.27. Archiwum rozmów → FA-A.13.
- Nieprzypięte maile, ekrany starego panelu, włączenie `AI_PHASE_ENABLED`.
- Zaliczka ze starego linku, gdy zapytanie nie jest ani odłożone, ani w Awaiting payment: bez zmian, wpis w `docs/deferred-tasks.md`.

## Bramki STOP
- Zanim PR 1 zostanie zmergowany i migracja pójdzie na produkcję: zgoda tj. Migracje FA-A.12 i FA-A.13 muszą być tam pierwsze. `deploy-db.yml` uruchamia tj.
- PR 2 nie jest mergowany, zanim migracja nie będzie na produkcji.
- Podgląd na żywo przed prośbą o review.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
pnpm knip
pnpm --filter @fa/admin test:e2e
supabase db reset && supabase db diff --local
git diff origin/main | grep -nE '^\+.*(as any|eslint-disable)'
```

## Decyzje techniczne
- 2026-12-20 · dwie tabele: `inquiry_read_starts` (od kiedy liczymy danej osobie) i `inquiry_read_marks` (dokąd przeczytała) · start zapisuje się przy pierwszym otwarciu listy, więc dzień uruchomienia i nowa osoba działają tak samo, bez zgadywania daty wdrożenia · odrzucone: data uruchomienia w migracji (wiadomości między migracją a wdrożeniem świeciłyby się pierwszego dnia).
- 2026-12-20 · nieprzeczytane liczone po `messages.created_at` (kiedy dotarło do nas), nie po `occurred_at` · wiadomość przypięta później ze starszą datą też ma się zaświecić.
- 2026-12-20 · nowy typ zdarzenia nie wymaga zmiany w bazie: `inquiry_events.type` jest tekstem bez listy dozwolonych wartości.
- 2026-12-20 · link wyłącza nowa trasa strony `POST /api/deposit-link-off` z tym samym podpisem co `cms-refresh` · przyjmuje tylko link, który trzyma wskazane zapytanie, więc nawet z podpisem nie da się nią wyłączyć niczego innego · odrzucone: klucz Stripe w panelu.
- 2026-12-20 · wpłata na odłożonym z Awaiting payment idzie dwoma krokami jak dotąd, z wcześniejszej fazy od razu `postponed → paid` · historia nie twierdzi, że zapytanie czekało na płatność, gdy nie czekało · tabela przejść bez zmian, więc ręczny ruch nadal jest odrzucany.
- 2026-12-20 · każda akcja odsyła fazę (albo datę), którą osoba widziała · gdy ktoś zmienił ją w międzyczasie, nic się nie zapisuje i karta pokazuje stan aktualny.
- 2026-12-20 · fakty do lejka: panel zawsze czyta też to, co odczytało AI, bez przełącznika `AI_PHASE_ENABLED` · przy wyłączonym przełączniku nic ich nie zapisuje, więc nie trzeba drugiej zmiennej środowiskowej.
- 2026-12-20 · przeczytanie zapisuje efekt w przeglądarce, nie render strony · prefetch też renderuje, a efektu nie uruchamia.

## Notatki z realizacji
- 2026-12-20, tj: historia na karcie pokazuje dosłownie wszystko, razem z wiadomościami i decyzjami bota.
- 2026-12-20, tj: w Completed ptaszek Handed over jest widoczny jako zaznaczony i zablokowany, z osobą i datą; jeśli nikt go nie zaznaczył przed Completed, nie ma nic.
- 2026-12-20, tj: kropka przy nowym zapytaniu świeci każdemu, także osobie, która wpisała je ręcznie.
- 2026-12-20, tj: odbiór — przyjęte. PR #287 (migracja) i #289 (kod); 13 z 13 kryteriów udowodnionych, podgląd obejrzany bez uwag, zgoda na migrację na produkcji.
- 2026-12-20, tj: tekst błędu przy nieudanym wyłączeniu linku zostaje bez zmian.
- 2026-12-20, tj: wpłata ze starego linku, gdy zapytanie jest w Lost, ma sama przenosić je do Paid — osobne zadanie po FA-A.23.

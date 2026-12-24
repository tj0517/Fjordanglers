---
id: FA-A.35
title: Plik oferty na karcie klienta — znacznik, PDF albo Word, historia, dołączanie do odpowiedzi jednym kliknięciem
stage: A
status: done
difficulty: M
model: sonnet
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.35-client-offer-file (code) · db/fa-a.35-client-offer-file (migration)
pr: 331, 332
depends_on: [FA-A.34]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 7
owner: tj
---

# FA-A.35 — Plik oferty na karcie klienta

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md`, `docs/02-data-model.md`, `docs/05-agent-operations.md` §3 — konwencje, schemat, bramki
- `docs/tasks/FA-A.16.md`, `supabase/migrations/20261221160000_fa_a16_guide_files.sql` — wzór: prywatny bucket, podpisany upload, wpis i zdarzenie w jednej transakcji
- `packages/core/src/messages/attachments.ts`, `packages/db/src/shared/message-attachments.ts` — załączniki odpowiedzi, limity, sprawdzanie typu po bajtach
- `apps/admin/src/components/inquiries/{offer,composer,card-tabs}.tsx` — zakładka Offer i pole odpowiedzi

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Krzychu zaznacza na karcie, że klient ma własną ofertę, i wgrywa jej plik. tj dołącza ten plik do odpowiedzi jednym kliknięciem. Bez znacznika wyjazd jest klasyczny i nic się nie zmienia. Przewodnik nie dostaje pliku ani teraz, ani później.

## Jak to ma wyglądać
W zakładce Offer, pod ceną i linkiem do zaliczki, a nad „Ask guide”, w każdej fazie zapytania:

```
CLIENT OFFER
(x) This client has a custom offer
    Smith_Iceland_Offer.pdf · Krzysztof · 23 Dec, 14:10    (Replace) (Remove)
    Previous files (1)
```

- Znacznik to checkbox, domyślnie wyłączony. Po włączeniu, bez pliku: „No file yet” i „Upload PDF or Word”.
- „Replace” dokłada nową wersję, a poprzednia zostaje w „Previous files” z autorem i datą.
- „Remove” pyta o potwierdzenie i wycofuje bieżący plik; przechodzi on do „Previous files”.
- Kliknięcie nazwy otwiera plik, także w „Previous files”.
- Wyłączenie znacznika chowa sekcję pod nim i niczego nie kasuje. Po ponownym włączeniu plik wraca.
- Zły typ: „Only PDF or Word (.docx) files.” Za duży: „The file can be at most 25 MB.”

W polu odpowiedzi w zakładce Conversation, gdy odpowiedź idzie e-mailem:

```
(Attach offer) (Attach file)
Smith_Iceland_Offer.pdf · 18.2 MB   (Remove)
cabin.jpg · 1.4 MB                  (Remove)
```

- „Attach offer” jest tylko wtedy, gdy znacznik jest włączony i jest bieżący plik. Jedno kliknięcie dodaje plik do odpowiedzi i niczego nie wysyła. „Remove” zdejmuje go tylko z tej odpowiedzi; oferta zostaje na karcie.
- „Attach file” jest przy e-mailu zawsze, z typami, limitami i komunikatami starego panelu: najwyżej 10 plików i 25 MB razem, z plikiem oferty włącznie.
- Przy SMS-ie nie ma żadnego z przycisków. Pliki dołączone przed przełączeniem na SMS blokują wysyłkę zdaniem starego panelu: „Files go only with an e-mail to the client. Remove them or switch back.”
- Jeśli po „Attach offer” plik oferty podmieniono albo wycofano, albo wyłączono znacznik, „Send” niczego nie wysyła i mówi: „The offer file has changed. Attach it again.” Tekst i pozostałe pliki zostają.
- Jeśli dostawca poczty odrzuci wiadomość, tekst i dołączone pliki zostają, gotowe do ponownego „Send”.
- Wysyłka nadal wymaga „Generate draft”. Wysłanie oferty nie zmienia samo fazy.

W rozmowie, pod wiadomością z plikami: nazwa i rozmiar każdego. Kliknięcie otwiera dokładnie ten plik, który dostał klient, także po podmianie oferty. PDF i zdjęcia otwierają się w nowej karcie, Word i Excel się pobierają. Pliki wysłane ze starego panelu wyglądają tak samo.

Zakładka History pokazuje, kto włączył albo wyłączył znacznik, kto dodał, podmienił albo wycofał plik, i kiedy.

## Zakres
- [ ] Odczyt bieżącego stanu: pliki z kontekstu, polityki obecnych bucketów, droga odpowiedzi z panelu przez stronę do dostawcy, prod przez SELECT.
- [ ] Migracja: znacznik oferty na zapytaniu, tabela wersji plików, prywatny bucket (PDF i .docx, 25 MiB na plik), RLS i polityki tylko dla `service_role`, funkcje zapisu z dokładnie jednym zdarzeniem w tej samej transakcji; odmowa zmiany opartej na pliku, który nie jest już bieżący.
- [ ] Osobny PR z migracją (`db/fa-a.35-client-offer-file`): migracja, wygenerowane typy, test dostępu.
- [ ] `@fa/core` / `@fa/db`: znacznik, wgranie, podmiana, wycofanie, krótkotrwały podpisany link; typ sprawdzany po zawartości.
- [ ] Panel: sekcja „Client offer” z historią plików, akcje z `requireStaff()`, nowe zdarzenia opisane w zakładce History.
- [ ] Pole odpowiedzi: „Attach offer” i „Attach file”, przez akcję panelu i `/api/inquiry-reply` do `sendCardReply()`. Wersja oferty jest sprawdzana i kopiowana na serwerze przy wysyłce.
- [ ] Rozmowa: pliki wiadomości, otwierane krótkotrwałym linkiem.
- [ ] Po wdrożeniu migracji: odczyt proda i `main` wciągnięty do gałęzi z kodem.

## Gotowe, gdy
- [x] Test w przeglądarce: znacznik → PDF → podmiana na .docx → oba widoczne → „Attach offer” → Send e-mailem → plik zapisany z wiadomością ma tę samą sumę SHA-256 co bieżący plik oferty.
- [x] Test w przeglądarce: odpowiedź z ofertą i jeszcze jednym plikiem; oba są pod wiadomością w rozmowie, a po podmianie oferty link nadal otwiera plik, który poszedł.
- [x] Red proof: oferta dołączona, potem podmieniona, wycofana albo znacznik wyłączony → nic nie wychodzi, szkic zostaje szkicem, jest komunikat jak wyżej.
- [x] Red proof: plik o zmienionym rozszerzeniu (także .xlsx i zwykły .zip nazwane .docx), .md i plik ponad 25 MB odrzucone przez serwer, bez wiersza w bazie i bez obiektu w storage; także plik, którego zapowiedziany rozmiar był nieprawdą.
- [x] Red proof dostępu: konto przewodnika, wędkarza i anonim nie czytają pliku ani tabeli i nie uruchamiają funkcji; akcje panelu odmawiają każdemu poza staff i admin.
- [x] Red proof: `/api/inquiry-reply` odrzuca ścieżkę załącznika i wersję oferty z innego zapytania oraz pliki przy SMS-ie.
- [x] Test bazy: każda zmiana zapisuje dokładnie jedno zdarzenie w tej samej transakcji; błąd zdarzenia cofa zmianę.
- [x] Test: klient bez znacznika nie ma „Attach offer”, a odpowiedź bez plików działa jak przedtem. „Attach file” jest u każdego klienta.
- [x] Komendy z „Weryfikacji” zielone, CI zielone na ostatnim commicie obu PR.

## Poza zakresem
- Odczyt pliku, pola oferty i ich potwierdzanie → FA-A.36.
- Cokolwiek u przewodnika i „Notify guide” → FA-M.23, FA-M.24.
- Google Docs, .md, stary .doc i kreator ofert w panelu (decyzja tj).
- Masowe wgranie ofert obecnych klientów; Krzychu robi to ręcznie.

Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Przed scaleniem PR z migracją: opis zmiany prostymi słowami i zgoda tj. `db push` na prod wyłącznie przez `deploy-db.yml` (`workflow_dispatch`, uruchamia tj); agent go nie uruchamia.
- Kolejność: PR z migracją i wdrożenie na prod, dopiero potem PR z kodem (`docs/05-agent-operations.md` §3).
- **STOP, podgląd:** przed prośbą o review działający ekran na lokalnym serwerze, tj ogląda go i akceptuje.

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
- 2026-12-23 · Osobny prywatny bucket, a do odpowiedzi kopia po stronie serwera do `message-attachments` · wysłana wiadomość zachowuje to, co poszło, także po podmianie oferty · odrzucone: wspólny plik dla obu.
- 2026-12-23 · Podmiana tworzy nową wersję, nic nie jest nadpisywane · FA-A.36 potwierdza konkretną wersję.
- 2026-12-23 · Sekcja jest dostępna w każdej fazie · oferta powstaje przed wpłatą.
- 2026-12-23 · Limit 25 MB, jak suma załączników wiadomości · prawdziwe oferty mają do około 19 MB.
- 2026-12-23 · Word poznawany po spisie części w środku pliku, nie po pierwszych bajtach · przemianowany arkusz albo zip zaczyna się tak samo · odrzucone: sprawdzanie jak przy załącznikach.
- 2026-12-23 · Wersja oferty jest sprawdzana przed kopią i jeszcze raz po niej · zmiana w trakcie wysyłania też ją zatrzymuje · odrzucone: jedno sprawdzenie na początku.
- 2026-12-23 · Gdy nic nie wyszło, kopia oferty jest usuwana; gdy odmówi operator poczty, zostaje przy nieudanej wiadomości · nie zostają pliki bez wiadomości · odrzucone: zostawianie kopii.
- 2026-12-23 · Panel wysyła nowe pola tylko, gdy są pliki · odpowiedź bez plików działa także, gdy nowa jest dopiero jedna z aplikacji · odrzucone: puste pola zawsze.
- 2026-12-23 · Blokada bucketa jest w teście sprawdzana w spisie zasad bazy, a jej red proof zrobiony ręcznie · tworzenie zasad w teście blokuje się z innymi testami.
- 2026-12-23 · Odmowy plików testowane na bucketach w pamięci i osobno na prawdziwym · w CI nie ma Storage API, a odmowy mają być tam sprawdzane.

## Notatki z realizacji
- 2026-12-23, tj: znacznik „jest oferta” i plik; bez znacznika klasyczny deal i przewodnik nie widzi oferty.
- 2026-12-23, tj: formaty PDF i Word, bez Google Docs; dołączanie wgranego pliku jednym kliknięciem.
- 2026-12-23, tj: w nowym panelu do odpowiedzi można dołączyć dowolny plik, nie tylko ofertę.
- 2026-12-23, tj: wysłane pliki otwierają się z rozmowy.
- 2026-12-23, tj: zmieniony plik oferty zatrzymuje wysyłkę.
- 2026-12-23, tj: migracja z PR #331 zatwierdzona przy `c7dc8069`, razem ze zmianą na produkcji; tj scala i uruchamia `deploy-db.yml` sam. Każda zmiana migracji wymaga nowej zgody.
- 2026-12-23, tj: podgląd obejrzany i przyjęty bez zmian przy `25d9cd01`, razem z brzmieniem wpisów w History i pytaniem przy „Remove”.
- 2026-12-23, tj: w nazwach plików litery są zamieniane, nie gubione („Ørsta – Łosoś.pdf” dochodzi jako „Orsta Losos.pdf”); dodatek do tego zadania, obejmuje też „Attach file” i stary panel.
- 2026-12-24: #331 scalony i wgrany przez tj (`deploy-db.yml`, ręcznie, na `cea17a67`); produkcja odczytana, wyniki w opisie #332.
- 2026-12-24, odbiór tj: PR #331 i #332, 9 z 9 kryteriów udowodnione; migracja 20261223200000 na produkcji sprawdzona odczytem, CI zielone na af81a571, ekrany przyjęte na żywym podglądzie. Prawdziwy mail z załącznikiem przez Resend nie był sprawdzony przed scaleniem; tj sprawdza go po scaleniu na testowym zapytaniu.

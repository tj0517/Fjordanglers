---
id: FA-A.35
title: Plik oferty na karcie klienta — znacznik, PDF albo Word, historia, dołączanie do odpowiedzi jednym kliknięciem
stage: A
status: todo
difficulty: M
model: sonnet
model_approved:
effort: medium
agent: fa-core
branch: feat/fa-a.35-client-offer-file (code) · db/fa-a.35-client-offer-file (migration)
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
W zakładce Offer, pod ceną i linkiem do zaliczki, w każdej fazie zapytania:

```
CLIENT OFFER
[x] This client has a custom offer
    Smith_Iceland_Offer.pdf · Krzysztof · 23 Dec, 14:10    (Replace) (Remove)
    Previous files (1)
```

- Znacznik jest domyślnie wyłączony. Po włączeniu, bez pliku: „No file yet” i „Upload PDF or Word”.
- „Replace” dokłada nową wersję, a poprzednia zostaje w „Previous files” z autorem i datą. „Remove” pyta o potwierdzenie i wycofuje bieżący plik, historia zostaje.
- Wyłączenie znacznika chowa sekcję i niczego nie kasuje. Po ponownym włączeniu plik wraca.
- Zły typ: „Only PDF or Word (.docx) files.”, za duży: „The file can be at most 25 MB.”
- W polu odpowiedzi do klienta, gdy jest bieżący plik: przycisk „Attach offer”. Jedno kliknięcie dodaje plik do załączników i nic nie wysyła. Przy SMS-ie przycisku nie ma.

## Zakres
- [ ] Odczyt bieżącego stanu: pliki z kontekstu, polityki obecnych bucketów, przepływ załączników w odpowiedzi.
- [ ] Migracja: znacznik oferty na zapytaniu, tabela wersji plików, prywatny bucket (PDF, .docx, 25 MB), RLS i polityki tylko dla `service_role`, funkcje zapisu ze zdarzeniem w tej samej transakcji.
- [ ] `@fa/core`: włączenie i wyłączenie znacznika, wgranie, podmiana, wycofanie, podpisany link do podglądu; typ sprawdzany po bajtach.
- [ ] Panel: sekcja „Client offer” i historia plików, akcje z `requireStaff()`.
- [ ] „Attach offer” w polu odpowiedzi, obecną ścieżką załączników.

## Gotowe, gdy
- [ ] Test w przeglądarce: znacznik → PDF → podmiana na .docx → oba w historii → „Attach offer” → odpowiedź ma w załączniku bieżący plik o tej samej sumie kontrolnej.
- [ ] Red proof: plik o zmienionym rozszerzeniu, .md i plik ponad 25 MB odrzucone przez serwer, bez wpisu w bazie.
- [ ] Red proof dostępu: konto przewodnika, wędkarza i anonim nie czytają pliku ani tabeli i nie wołają akcji.
- [ ] Test: każda zmiana ma dokładnie jedno zdarzenie w tej samej transakcji; błąd zdarzenia cofa zmianę.
- [ ] Test: klient bez znacznika — karta i odpowiedź działają jak przedtem, bez „Attach offer”.
- [ ] Komendy z „Weryfikacji” i CI zielone.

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

## Notatki z realizacji
- 2026-12-23, tj: znacznik „jest oferta” i plik; bez znacznika klasyczny deal i przewodnik nie widzi oferty.
- 2026-12-23, tj: formaty PDF i Word, bez Google Docs; dołączanie wgranego pliku jednym kliknięciem.

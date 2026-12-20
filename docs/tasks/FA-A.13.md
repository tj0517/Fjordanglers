---
id: FA-A.13
title: Import rozmów — eksporty WhatsApp, Instagram, Messenger, maile, iMessage, profile; przypięcie do ludzi
stage: A
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.13-conversation-import-db, feat/fa-a.13-conversation-import
pr: 285, 288
depends_on: [FA-A.04]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 10
owner: tj
---

# FA-A.13 — Import rozmów do archiwum

Treść zaktualizowana 2026-12-20 według promptu tj z tego dnia (nowszy od pierwszej wersji pliku).

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md`, `docs/01-architecture.md`, `docs/02-data-model.md` — konwencje, warstwy, schemat
- `docs/05-agent-operations.md` §3 i §5, `docs/ops/db-push-checklist.md` — bramki STOP, raport, droga migracji na produkcję
- `supabase/migrations/20260917104503_add_messages.sql`, `20261004000000_guide_contacts.sql`, `20261219130000_fa_a04_staff_role.sql`
- `packages/db/src/auth/guards.ts`, `apps/admin/src/lib/panel-page.tsx`, `packages/db/src/cms/landing-write.ts`
- `whatsapp-bridge/import-history.mjs`, `import-emails.mjs` — dawne importery, tylko wzorzec parsowania; nie uruchamiać
- `docs/tasks/FA-A.14.md`, `docs/tasks/FA-A.15.md` — czego potrzebują od archiwum

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Wszystkie rozmowy z przewodnikami i klientami w jednym archiwum w bazie, każda przypięta do osoby:
przewodnik, klient albo nieznany. Wsad do FA-A.14 i FA-A.15. Osobno od `messages`, które się nie zmienia.

## Jak to ma wyglądać
**Zatwierdzone przez tj 2026-12-20.** Krzychu (`staff`) i tj (`admin`), Bot settings → Import
(`/bot-settings/import`, link na stronie Bot settings; menu zostaje przy pięciu sekcjach). Napisy po angielsku.

1. Wgranie pliku: WhatsApp (.txt, .zip), Instagram (.zip, JSON), Messenger (.zip, JSON), eksport skrzynki,
   plik iMessage ze skryptu na Macu, profil przewodnika (.md).
2. Każdy import pokazuje nazwę pliku, kanał, liczbę wiadomości (i rozmów, gdy jest ich więcej), osobę
   i ile rozmów nie ma osoby.
3. Wszystko z pliku zapisuje się od razu; nierozpoznane jako nieznane.
4. Nazwa pasująca do dokładnie jednej osoby przypina się sama, także samo imię („Josh” → Josh Hart).
   Pasuje do kilku (przewodnicy i klienci razem) → czeka na liście.
5. Niżej lista rozmów bez osoby: nazwa, daty, ostatnie wiadomości, „Assign to…” (przewodnik, klient, pomiń).
6. Pominięcie usuwa treść rozmowy na stałe; wraca tylko po ponownym wgraniu pliku.
7. Przypisanie można później zmienić, także to zrobione przez panel.
8. Rozmowy grupowe nigdy nie przypinają się same.
9. Zdjęcia i głosówki zostawiają tylko ślad.

**Stany:** ten sam plik drugi raz → 0 nowych wiadomości; nieznany format → komunikat, nic nie zapisane;
częściowy błąd → raport, które rozmowy weszły; pusta lista mówi, że nie ma czego przypisać.
Bez czytnika całych rozmów i bez cofania całego importu.

## Zakres
- [ ] Migracja: importy, rozmowy, wiadomości, dokumenty; RLS tylko dla roli serwisowej; prywatny bucket jako
      miejsce tymczasowe; kopia maili z `messages` bez szkiców.
- [ ] Parsery za jednym wspólnym formatem: WhatsApp, Instagram, Messenger, skrzynka (.mbox, zip z .eml), profil .md.
- [ ] iMessage: skrypt na Maca tj czytający `chat.db` tylko do odczytu i zapisujący jeden plik; instrukcja.
- [ ] Dopasowanie: telefon E.164 → e-mail → konto Instagram → nazwa.
- [ ] Deduplikacja; ponowny import nie rusza ręcznego przypisania.
- [ ] Strona Import: `staffPage()`, każda akcja zaczyna od `requireStaff()`; ślad kto wgrał, przypisał, pominął, bez treści.

## Gotowe, gdy
- [ ] Testy parserów na wymyślonych próbkach każdego formatu (≥ 2 formaty dat WhatsApp, wiadomość wieloliniowa, grupa, znaki spoza ASCII).
- [ ] Red proof deduplikacji: drugi import → 0 wierszy; dwie takie same wiadomości w minucie zostają dwie; dłuższy eksport dodaje tylko nowe.
- [ ] Nakładanie maili: kopia z `messages` i ten sam mail ze skrzynki dają jeden wiersz, także bez Message-ID.
- [ ] Dopasowanie: numer z `guide_contacts`, imię do jednej osoby, imię do dwóch czeka, grupa czeka, ręczne przypisanie przeżywa ponowny import.
- [ ] Pominięcie: 0 wierszy treści w każdej tabeli, także w `audit_log`; surowego pliku nie ma.
- [ ] Red proof dostępu: klucz publiczny, sesja `guide` i `angler` → 0 wierszy i brak dostępu do pliku; akcje odmawiają `guide`; `staff` importuje.
- [ ] Nieznany format: nic nie zapisane. Częściowy błąd: raport wymienia, co weszło.
- [ ] `messages` identyczne przed i po migracji lokalnie.
- [ ] `pnpm turbo run typecheck lint test build` zielone; `db reset`, `db diff --local` czyste; typy wygenerowane.
- [ ] CI zielone na ostatnim commicie obu PR-ów.

## Poza zakresem
- Wektory → FA-A.14. Wyciąganie pól → FA-A.15. Instrukcje bota → FA-A.18.
- Import ciągły, IMAP, skrzynka na zrzuty ekranu, transkrypcja głosówek, czytanie zdjęć.
- Wiersze WhatsApp z `messages` i `unmatched_messages` (wejdą z eksportów).
- Konto `staff` na produkcji i wgrywanie prawdziwych eksportów: robią tj i Krzychu.

## Bramki STOP
- Migracja: po zielonym PR opis dla tj i czekanie; merge i `deploy-db.yml` robi tj. PR z kodem nie wcześniej niż migracja na produkcji.
- Podgląd na żywo przed review.
- Eksport o innym formacie niż udokumentowany: STOP i struktura bez treści.
- Prawdziwe rozmowy nie trafiają do repo, testów, logów CI, zrzutów ani raportu.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
supabase db reset && supabase db diff --local
```

## Decyzje techniczne
- 2026-12-19 · Archiwum jako osobne tabele, nie `messages` · `messages` napędza silnik zapytań i fazy; tysiące historycznych wiadomości bez zapytania rozjechałyby liczby i wątki.
- 2026-12-19 · Formaty i sposób wgrywania rozstrzyga technika (tj 17.12) — eksporty natywne platform, bez pośredników.
- 2026-12-20 · Klient = najstarsze zapytanie z danym e-mailem · klienci nie mają własnej tabeli · odrzucono nową tabelę klientów (poza zakresem).
- 2026-12-20 · Rodzaj osoby to kolumna wyliczana z `guide_id` / `inquiry_id` · usunięcie przewodnika lub zapytania samo odkłada rozmowę na listę „bez osoby” · odrzucono osobne pole, które mogłoby się rozjechać.
- 2026-12-20 · Klucz deduplikacji: id kanału, a bez niego skrót minuty, treści i „ma załącznik” z licznikiem · działa między eksportem z iPhone'a i Androida i po zmianie nazwy kontaktu · odrzucono autora w kluczu.
- 2026-12-20 · Profil .md jest rozmową kanału `profile` z treścią w `archive_documents` · jedna lista i jedno przypisywanie · odrzucono osobny tor dla dokumentów.
- 2026-12-20 · Pominięcie usuwa wiersz rozmowy, a nie zostawia znacznika · ponowne wgranie ma ją przywracać · odrzucono „pominięte” jako stan.
- 2026-12-20 · Przeglądarka pakuje sam tekst eksportu do zip, bucket przyjmuje tylko zip do 50 MiB · eksport z mediami ma gigabajty, a funkcja na Vercelu i limit pliku w Storage tego nie przyjmą · odrzucono wysyłanie całego eksportu.
- 2026-12-20 · `fflate` (zip w przeglądarce i na serwerze, strumieniowo) i `postal-mime` (czytanie maili) · obie bez własnych zależności, licencje MIT / MIT-0 · odrzucono własny parser MIME i zip.
- 2026-12-20 · Surowy plik znika zaraz po wczytaniu do pamięci, przed parsowaniem; porzucone wgrania sprząta następne wgranie po 15 minutach · błąd w połowie nie zostawia pliku · odrzucono usuwanie na końcu.
- 2026-12-20 · Mail bez Message-ID rozpoznaje kopię po stronie, adresie, czasie (2 dni) i treści bez cytatu · 837 z 1233 skopiowanych maili nie ma Message-ID · odrzucono porównanie samego Message-ID.
- 2026-12-20 · Blokada pomijania maili z zapytań sprawdza klucz `src:` w warstwie danych przed usunięciem · takie wiersze tworzy tylko kopia z migracji, więc nic nie zmieni się między sprawdzeniem a usunięciem · odrzucono zmianę funkcji w bazie (nowa migracja).

## Notatki z realizacji
- 2026-12-17, tj: K1 rusza od kompletu, wszystkie kanały wgrywają tj i Krzychu.
- 2026-12-20, tj: wszystko z eksportu zapisuje się od razu, także rozmowy prywatne; tj wie, że Krzychu widzi je na liście, a po FA-A.14 ich tekst trafi do zewnętrznego dostawcy wyszukiwania.
- 2026-12-20, tj: nazwa pasująca do jednej osoby przypina się sama.
- 2026-12-20, tj: maile biorą się z bazy i z eksportu skrzynki.
- 2026-12-20, tj: Import jest w Bot settings.
- 2026-12-20, tj: pominięcie usuwa treść.
- 2026-12-20, tj: zdjęcia i głosówki zostawiają tylko ślad.
- 2026-12-20, tj: napisy na stronie Import po angielsku, jak reszta panelu.
- 2026-12-20, tj: mail z kilkoma osobami idzie do głównej osoby (nadawca, a przy naszych mailach pierwszy adresat).
- 2026-12-20, tj: maile od automatów też się zapisują.
- 2026-12-20, tj: przed pominięciem panel dopytuje, ile wiadomości zniknie.
- 2026-12-20, tj: migracja (#285) przyjęta na produkcję, ale po #282; oba wdrożenia jednym uruchomieniem `deploy-db.yml`.
- 2026-12-20: migracja na produkcji; odczyt: 1233 maile z 1233, 188 rozmów, 0 bez osoby. Podgląd ekranu czeka na tj.
- 2026-12-20, tj: podgląd ekranu obejrzany, bez uwag.
- 2026-12-20, tj: nazwa pliku zostaje na liście importów po pominięciu.
- 2026-12-20, tj: rozmowa przypięta samą nazwą nie dostaje dodatkowego oznaczenia; tj wie, że prywatna rozmowa może trafić do klienta lub przewodnika o tym samym imieniu i nie widać tego na liście bez osoby.
- 2026-12-20, tj: rozmów z mailami skopiowanymi z zapytań nie da się pominąć, można tylko zmienić osobę.
- 2026-12-20, odbiór tj: przyjęte, PR #285 (migracja, na produkcji) i #288 (kod). Dowody: testy parserów, deduplikacji, dopasowania, pomijania i dostępu, CI zielone na `78dee7db` (7 testów magazynu plików tylko lokalnie), odczyt produkcji 1233 z 1233 maili i 188 rozmów, podgląd na żywo bez uwag. Otwarte po wdrożeniu: pierwszy prawdziwy eksport (jeden mały czat) wgrywa tj; konto `staff` Krzycha na produkcji.

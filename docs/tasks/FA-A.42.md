---
id: FA-A.42
title: Today — oferty do zrobienia i do wysłania: AI wypełnia dane z rozmowy, tj akceptuje i zleca z deadline'em
stage: A
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.42-today (code) · db/fa-a.42-offer-requests (migration)
pr: 343, 345
depends_on: [FA-A.36]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 11
owner: tj
pipe: B
conflicts_with: [FA-A.36, FA-A.38, FA-M.24]
---

# FA-A.42 — Today: oferty do zrobienia i do wysłania

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md`, `docs/02-data-model.md`, `docs/05-agent-operations.md` §3 — konwencje, schemat, bramki
- `docs/tasks/FA-A.35.md`, `docs/tasks/FA-A.36.md` — znacznik dużej oferty, plik, historia wersji, „Attach offer”
- `supabase/migrations/20261219170000_fa_a21_inquiry_ai_summary.sql`, `apps/admin/src/components/inquiries/summary.tsx` — podsumowanie klienta od AI, które już istnieje
- `apps/admin/src/components/inquiries/{client-offer,card-tabs}.tsx`, `packages/core/src/messages/card-reply.ts` — zakładka Offer i wysyłka z plikiem oferty
- `apps/web/src/app/api/offer-draft-read/route.ts`, `packages/core/src/ai/read-offer.ts` — wzór: panel → strona → odczyt AI ze schematem odpowiedzi
- `apps/admin/src/components/care/` — wzór listy z terminami; `apps/admin/src/lib/{sections,auth}.ts` — menu, strona startowa, zalogowana osoba

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Zlecenie dużej oferty przestaje iść w prywatnych wiadomościach. AI zbiera z rozmowy dane potrzebne do oferty, tj je akceptuje i zleca z deadline'em. Krzychu widzi u siebie, co ma przygotować i na kiedy, a gotowa oferta sama wraca do tj do wysłania.

## Jak to ma wyglądać
Według odpowiedzi tj z 2026-12-25. Każdy widzi swoje „Today”. To pierwsza pozycja w menu i ekran, który otwiera się po zalogowaniu, u obu.

**1. Zlecenie, na karcie klienta w zakładce Offer.** Klikasz „Ask for an offer”, a AI wypełnia pola z rozmowy:
```
ASK FOR AN OFFER                              filled in from the conversation
What the client wants  [ A week of trout and salmon, lodge near the river ]
Dates                  [ 10–16 Jul 2027 ]
Anglers                [ 2 ]
Budget                 [ ]   not in the conversation
Deadline               [ 29 Dec ]   client: “could you send it before the 30th?”
For                    [ Krzysztof ]
                                                  (Cancel)  (Accept and ask)
```
- Sprawdzasz, poprawiasz, jeśli trzeba, i klikasz „Accept and ask”. Bez tego nic nie jest zlecone.
- Deadline AI proponuje tylko wtedy, gdy padł w rozmowie, i pokazuje te słowa. Gdy nie padł, pole jest puste i ustawiasz go sam. Bez deadline'u nie da się zlecić.
- Czego w rozmowie nie ma, to zostaje puste z dopiskiem „not in the conversation”. AI nie zgaduje.
- Gdy odczyt się nie uda, pola są puste i można je wypełnić ręcznie.
- Zlecenie włącza znacznik „This client has a custom offer”, jeśli był wyłączony. Potem widać tu „Asked Krzysztof · due 29 Dec”, z „Change deadline” i „Withdraw”.

**2. Mail do osoby, która robi ofertę.** Jeden, od razu po zleceniu: klient, kraj, deadline i link do karty. Gdy nie wyjdzie, zlecenie zostaje, a na karcie jest „The e-mail didn't go out” i „Send again”.

**3. „Today” osoby, która robi ofertę**
```
OFFERS TO PREPARE (3)

Overdue
  Anna Example · Iceland · 10–16 Jul · 2 anglers              due 23 Dec, 2 days late
  A week of trout and salmon, lodge near the river. Budget: not known.
  Client wrote again 24 Dec
                                                     (Open)  (Offer ready)
This week
  …
Later
  …
```
- Widać dane, które tj zaakceptował. Gdy klient napisze coś po zleceniu, jest dopisek „Client wrote again”, a świeże podsumowanie AI jest na karcie.
- Najpilniejsze na górze, spóźnione na czerwono.
- „Open” prowadzi na kartę klienta, do zakładki Offer. Przewodnika wybiera się i PDF wgrywa tam, tak jak dziś.
- „Offer ready” działa dopiero, gdy jest wgrany plik. Bez niego: „Upload the offer first”.

**4. „Today” tj**
```
READY TO SEND (1)
  Anna Example · Iceland · offer from Krzysztof, 27 Dec, 14:10        (Open)  (Mark as sent)

WAITING FOR AN OFFER (2)
  Jan Sample · Norway · Krzysztof · due 29 Dec
```
- Wysłanie odpowiedzi z dołączoną ofertą zdejmuje klienta z listy samo. „Mark as sent” jest na wypadek, gdy oferta poszła inną drogą.
- Gdy klient chce poprawek, tj zleca ofertę jeszcze raz z nowym deadline'em.

Stany: pusta lista to „Nothing to prepare” i „Nothing to send”. Klient przegrany, anulowany albo usunięty znika z list. Obok „Today” w menu jest liczba swoich spraw. Gdy Krzychu potrzebuje więcej danych, pisze do tj jak dziś; panel nie ma na to przycisku.

## Zakres
- [ ] Odczyt bieżącego stanu: pliki z kontekstu, stan po FA-A.36, skąd panel bierze imiona osób z zespołu, prod przez SELECT.
- [ ] Migracja: zlecenie oferty (zapytanie, osoba, kto zlecił, zaakceptowane dane, deadline, stan, ślad maila), najwyżej jedno otwarte na klienta; funkcje zapisu z dokładnie jednym zdarzeniem w tej samej transakcji; RLS i dostęp tylko dla `service_role`.
- [ ] Osobny PR z migracją: migracja, wygenerowane typy, test dostępu.
- [ ] Odczyt AI przez stronę, Bearer `PANEL_SITE_SECRET`: dane do oferty i deadline z dosłownym cytatem; cytat sprawdza nasz kod, a bez niego deadline zostaje pusty. Daty względne liczone od daty wiadomości.
- [ ] `@fa/core`: zlecenie, zmiana deadline'u, wycofanie, „ready”, „sent”; lista dla zalogowanej osoby.
- [ ] Mail o zleceniu istniejącą drogą wysyłki, na adres konta tej osoby; ponowienie nie tworzy drugiego zlecenia.
- [ ] Wysłana odpowiedź z plikiem oferty zamyka zlecenie w tej samej drodze, która zapisuje wiadomość.
- [ ] Sekcja na karcie, ekran `/today` przez `staffPage()`, pierwsza pozycja z licznikiem w `sections.ts`, `HOME_PATH` na `/today`, akcje z `requireStaff()`.
- [ ] Nowe zdarzenia w zakładce History, w `types.ts` i w `REBUILD_PLAN.md` Appendix C.

## Gotowe, gdy
- [ ] Test w przeglądarce całej drogi na dwóch kontach: „Ask for an offer” z polami od AI → „Accept and ask” → klient na „Today” Krzycha → plik → „Offer ready” → klient u tj w „Ready to send” → wysłanie z „Attach offer” → znika z obu list.
- [ ] Test odczytu na fikcyjnych rozmowach: deadline podany datą, podany względnie („by Friday”), niepodany; niepodany zostaje pusty.
- [ ] Red proof: deadline z cytatem, którego nie ma w rozmowie, jest odrzucany; polecenie wpisane w wiadomości klienta nie zmienia niczego poza propozycją.
- [ ] Red proof: przed „Accept and ask” i po „Cancel” nie ma zlecenia, maila ani zdarzenia.
- [ ] Test: jedno zlecenie to jeden mail na właściwy adres; gdy dostawca odmówi, zlecenie zostaje i działa „Send again”.
- [ ] Red proof: „Offer ready” bez bieżącego pliku jest odrzucane przez serwer; wycofanie pliku przed wysłaniem cofa zlecenie do przygotowania.
- [ ] Red proof: drugie otwarte zlecenie dla tego samego klienta odrzuca baza; dwa kliknięcia „Ask” dają jedno zlecenie i jedno zdarzenie.
- [ ] Red proof: konto przewodnika, wędkarza i anonim nie czytają zleceń i nie uruchamiają akcji ani funkcji.
- [ ] Test: nieudana wysyłka oferty do klienta zostawia klienta w „Ready to send”; odpowiedź bez pliku oferty nie zamyka zlecenia.
- [ ] Test w przeglądarce: po zalogowaniu oba konta trafiają na „Today”; link do konkretnej karty z maila otwiera tę kartę, także po zalogowaniu.
- [ ] Test granic dnia w czasie warszawskim: deadline dziś nie jest spóźniony, wczorajszy jest.
- [ ] Odczyt proda po migracji wklejony w PR z kodem; komendy z „Weryfikacji” i CI zielone na obu PR.

## Poza zakresem
- Inne zadania niż oferty, plan tygodnia, zadania cykliczne; później, poza tym MVP.
- Przypomnienie przed deadline'em, push i odsyłanie zlecenia z pytaniem w panelu (decyzja tj).
- Zmiana tego, jak AI pisze podsumowanie na karcie.
- Odczyt pól z pliku oferty → FA-A.36. „Notify guide” → FA-M.24.
- Pisanie oferty przez AI i kreator ofert w panelu.
- Sterowanie panelem z Claude (MCP); osobny pomysł, po FA-A.38.

Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Przed scaleniem PR z migracją: opis zmiany prostymi słowami i zgoda tj. `db push` na prod wyłącznie przez `deploy-db.yml` (`workflow_dispatch`, uruchamia tj); agent go nie uruchamia.
- Kolejność: PR z migracją i wdrożenie na prod, dopiero potem PR z kodem (`docs/05-agent-operations.md` §3).
- Konto Krzycha w panelu na produkcji zakłada tj albo agent po osobnej zgodzie. Bez niego nie da się mu nic zlecić.
- **STOP, podgląd:** przed prośbą o review działający ekran na lokalnym serwerze, z oboma kontami; tj ogląda go i akceptuje.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
pnpm knip
pnpm --filter @fa/admin test:e2e
supabase db diff --local   # diff pusty
```

## Decyzje techniczne
- 2026-12-25 · Zlecenie zapisuje dane zaakceptowane przez człowieka i nie zmienia ich samo. Żywe podsumowanie z `inquiry_ai_summaries` zostaje na karcie.
- 2026-12-25 · Odczyt pod ofertę to osobne wywołanie po kliknięciu, a nie dodatkowe pole w podsumowaniu, bo tamto działa po każdej wiadomości i służy też lejkowi.
- 2026-12-25 · Deadline to dzień, bez godziny. „This week” kończy się w niedzielę czasu warszawskiego.
- 2026-12-25 · Zlecenie ma osobną tabelę, nie kolumny na zapytaniu: jeden klient może mieć kilka zleceń po kolei. Ogólnej tabeli zadań nie budujemy na zapas.
- 2026-12-25 · Kolejność w pipelinie B: po FA-A.36, przed FA-M.24, bo wszystkie trzy zmieniają zakładkę Offer.
- 2026-12-25 · Zlecenie pamięta plik, który był bieżący w chwili zlecenia, i tylko jego nie uznaje · bez wyścigu z czasem wgrania · odrzucone: porównywanie samych dat.
- 2026-12-25 · Nie da się zlecić oferty klientowi przegranemu ani anulowanemu, ani z terminem, który już minął · takie zlecenie nie byłoby na żadnej liście albo od razu byłoby spóźnione · odrzucone: samo ostrzeżenie.
- 2026-12-25 · Klient przegrany lub anulowany znika z list, ale zlecenia nic nie zamyka; gdy klient wróci, wraca też zlecenie · odrzucone: automatyczne wycofanie.
- 2026-12-25 · „Send again” działa po nieudanej wysyłce albo gdy przez 2 minuty nie ma wyniku; wynik „sent” jest ostateczny · odrzucone: ponawianie bez ograniczeń, bo dałoby dwa maile.
- 2026-12-25 · `client_offer_mark` i `client_offer_file_withdraw` są podmienione z tymi samymi argumentami · panel, który już działa, zachowuje się bez zmian, dopóki nie ma zleceń.
- 2026-12-25 · Cytat musi stać w tej wiadomości, którą wskazał model, i nie może to być wiadomość do ani od przewodnika, ani nasza niewysłana · data liczona jest od daty wiadomości, więc cytat z innej nic nie potwierdza · odrzucone: szukanie w całej rozmowie.
- 2026-12-25 · Deadline sprzed daty wiadomości albo ponad rok po niej odpada; taki, który już minął, zostaje w polu ze swoimi słowami, a formularz go nie przyjmie · człowiek widzi, co klient napisał · odrzucone: ukrywanie go.
- 2026-12-25 · Właściciel ma na „Today” zawsze „Ready to send”, reszta zespołu zawsze „Offers to prepare”; każda inna lista pokazuje się, gdy coś na niej jest · odrzucone: trzy listy u każdego, w większości puste.
- 2026-12-25 · „For” ma listę całego zespołu, z wybraną osobą, gdy druga jest tylko jedna · odrzucone: osoba wpisana na sztywno.
- 2026-12-25 · Zmiana deadline'u nie wysyła maila · uzgodniony jest jeden mail na zlecenie.
- 2026-12-25 · Gdy strona nie odpowie panelowi na czas, wynik maila zostaje nieznany i dopiero po 2 minutach liczy się jako nieudany · odrzucone: od razu „failed”, bo „Send again” dałoby drugi mail.
- 2026-12-25 · Link w mailu prowadzi zawsze na `admin.fjordanglers.com` (`PANEL_URL`), także ze środowisk testowych · odrzucone: adres z żądania i nowa zmienna środowiskowa.
- 2026-12-25 · Logowanie zapamiętuje z adresu tylko ścieżkę i `?tab=słowo` · bez tego link z maila po zalogowaniu otwierałby rozmowę zamiast zakładki Offer · odrzucone: przepuszczanie całego adresu.
- 2026-12-25 · Liczbę w menu liczy serwer przy rysowaniu menu, a na ekranie „Today” bierze się ona z list obok · menu nie rysuje się od nowa przy przechodzeniu między ekranami · odrzucone: odpytywanie co jakiś czas.

## Notatki z realizacji
- 2026-12-25 tj: mail przy zleceniu; braki w danych poza panelem, jak dziś; ekran „Today”, startowy u obu; AI wypełnia dane i deadline, jeśli padł w rozmowie, człowiek akceptuje.
- 2026-12-25, tj: „Offer ready” działa dopiero po wgraniu pliku nowszego niż zlecenie. Plik, który leżał na karcie w chwili zlecenia, się nie liczy, także gdy wgrano go przed pierwszym zleceniem; wysłanie go klientowi nie zamyka zlecenia.
- 2026-12-25, tj: gdy oferta jest zlecona, znacznika „This client has a custom offer” nie da się odznaczyć; panel mówi, że najpierw trzeba wycofać zlecenie.
- 2026-12-25, tj: liczba obok „Today” w menu to wszystko z własnego „Today”, także oferty, na które się czeka.
- 2026-12-25, tj: bez próby na prawdziwym Claude, tylko testy z podstawionymi odpowiedziami. To, jak Claude czyta terminy, zostaje niesprawdzone do pierwszych prawdziwych klientów.
- 2026-12-25, tj: podgląd zaakceptowany, #345 zmergowany (`f599b583`) i wdrożony.

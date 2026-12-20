---
id: FA-A.26
title: Szkic oferty z rozmowy, Create Link, zapis danych oferty pod statystyki
stage: A
status: in_progress
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.26-offer-draft-link
depends_on: [FA-A.23, FA-A.10]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 8
owner: tj
---

# FA-A.26 — Szkic oferty i Create Link

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (strażnik przy każdej mutacji; zdarzenie przy każdej zmianie stanu; pieniądze w centach)
- `docs/01-architecture.md` §4 (maszyna stanów), `docs/03-conventions.md`, `docs/05-agent-operations.md`
- `docs/adr/0004-money-in-cents-frozen-fx.md`; `@fa/core` po FA-A.06: `ai/draft-deposit-link.ts`, `inquiries/deposit*.ts`, Stripe
- FA-A.10 — cennik i funkcja ceny (−10% / +20%)
- kolumny ofert w `inquiries` (`offer_*`, `deposit_*`, `internal_deal_total_eur`)

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Z karty zapytania człowiek tworzy szkic oferty z rozmowy i cennika przewodnika, sprawdza go i jednym kliknięciem tworzy link do zaliczki. AI czyta tylko fakty; każdą kwotę liczy kod. Dane oferty (lokalizacja, przewodnik, liczba osób, wartość wyjazdu, zaliczka) zapisują się tak, żeby FA-A.28 mogło je policzyć.

## Jak to ma wyglądać
Zatwierdzone przez tj 2026-12-20. Sekcja na karcie zapytania, teksty interfejsu po angielsku (w nawiasach przyciski):
```
Offer                                    (Draft offer)
Guide: Josh Hart · Full day × 3 days · 2 anglers · 10–12 Feb
Client price 3,960 NZD · Deposit 990 NZD · To the guide 2,970 NZD
(Edit)                                   (Create Link)
```
- **Szkic:** pojawia się dopiero po kliknięciu, nigdy sam. AI czyta z wątku przewodnika, pozycję cennika, liczbę osób i daty; kwoty liczy system. Czego nie wiadomo, zostaje puste do wyboru przez człowieka. Jedno zapytanie ma jedną bieżącą ofertę.
- **Kilka dni:** cena za dzień × liczba dni. Jeśli cennik ma pozycję na cały wyjazd tej długości, wygrywa ta pozycja.
- **Brak potwierdzonej ceny:** wyraźny komunikat i pole na cenę przewodnika za cały wyjazd. Działa na nią reguła −10% / +20%. Zostaje tylko w tej ofercie, nie trafia do cennika.
- **Popraw (Edit):** przewodnik, pozycja, osoby, daty i cena klienta. Przy zmienionej cenie klienta przewodnik dostaje tyle samo, a zaliczka zmienia się o różnicę (Josh, jeden dzień: cena klienta 1 250 zamiast 1 320 → przewodnik 990, zaliczka 260). Cena, przy której zaliczka wychodzi zero lub mniej, jest odrzucana.
- **Create Link:** pokazuje link z przyciskiem Copy i ustawia fazę Awaiting payment. Nie tworzy wiadomości. Działa też z faz przed Offer presented; historia pokazuje wtedy każdą zmianę fazy po drodze. Niedostępny przy Postponed i po wpłacie.
- **Zmiana po utworzeniu linku:** nowa kwota wyłącza stary link; nowy link wymaga ponownego Create Link. Po wpłacie oferta jest tylko do odczytu.
- **Błędy:** brak danych, odłożone zapytanie, nieobsługiwana waluta (link działa w EUR, USD, ISK i NZD) albo błąd Stripe dają komunikat i żadnego linku.

## Zakres
- [ ] Odczyt stanu: offers, offer_options, kolumny zaliczki w inquiries, tabele cennika i fazy — w kodzie, w migracjach i na prodzie (tylko schemat i liczby).
- [ ] Szkic: wynik AI sprawdzony schematem; przewodnik i pozycja muszą pasować do istniejących rekordów; kwoty z AI ignorowane. Liczą się tylko potwierdzone pozycje cennika ważne w dniu wyjazdu. Niepewne dopasowanie zostaje puste.
- [ ] Kwoty tylko przez `splitGuidePrice()`; kilka dni, wpisana cena i zmieniona cena klienta w jednej przetestowanej czystej funkcji wokół niej.
- [ ] Zapis oferty w istniejących offers / offer_options, zgodnie z dzisiejszym znaczeniem `price_cents`; z kwotą przewodnika, zaliczką, osobami, datami i lokalizacją. Stare oferty nigdy nie są usuwane.
- [ ] Zaliczka w inquiries ustawiana z oferty: całe centy, waluta, kurs EUR zamrożony w tej chwili. Bez kursu nie ma zapisu.
- [ ] Zmiana schematu: osobny, pierwszy PR z samą migracją (gałąź feat/fa-a.26-offer-draft-link-db), z RLS i uprawnieniami w tej samej migracji i z wygenerowanymi typami.
- [ ] Create Link: panel nie ma klucza Stripe; woła stronę z `PANEL_SITE_SECRET` jak deposit-link-off; strona używa `createDepositLink()` bez szkicu wiadomości. Stary panel zachowuje swoje zachowanie, ze szkicem wiadomości.
- [ ] Kwota czytana z zapisanej oferty na serwerze, nigdy z żądania. Osoba, która kliknęła, jest aktorem zdarzeń.
- [ ] Faza tylko przez `transition()`, po dozwolonych krokach; link i faza nie mogą się po cichu rozjechać.
- [ ] Równoległe kliknięcia dają jeden aktywny link; nieudany zapis nowego linku wyłącza go i pokazuje błąd (zamyka wiersz FA-A.06 w deferred-tasks).
- [ ] Edycja zmieniająca kwotę najpierw wyłącza stary link; jeśli to się nie uda, nic się nie zapisuje.
- [ ] Akcje serwera: `requireStaff()`, zod na `unknown`, jedna funkcja @fa/core; nieaktualne dane odrzucane jak w reszcie karty. Każda zmiana emituje zdarzenie.

## Gotowe, gdy
- [ ] Test: Josh, 1 100 NZD, jeden dzień → klient 1 320, zaliczka 330, przewodnik 990. Trzy dni → 3 960 / 990 / 2 970. Pozycja na cały wyjazd wygrywa z ceną dzienną.
- [ ] Red proof: pozycja niepotwierdzona, odrzucona albo nieaktualna → brak ceny w szkicu, z komunikatem i polem ceny.
- [ ] Red proof: wynik AI z kwotą, nieznanym przewodnikiem albo nieznaną pozycją → kwota ignorowana, pole puste.
- [ ] Test: wpisana cena przewodnika idzie tą samą regułą i nic nie dodaje do cennika.
- [ ] Test: cena klienta 1 250 → przewodnik 990, zaliczka 260. Red proof: 990 lub mniej odrzucone.
- [ ] Red proof: dwa równoległe Create Link → jeden aktywny link i jedno zdarzenie `payment.link_sent`.
- [ ] Test: Create Link z każdej fazy, w której jest dostępny, kończy w Awaiting payment z każdą zmianą fazy w historii. Red proof: odmowa przy Postponed i po wpłacie, bez linku i bez zapisu.
- [ ] Test: zmieniona kwota wyłącza stary link, następne kliknięcie tworzy nowy. Red proofs: nieudane wyłączenie zostawia ofertę, zaliczkę i link bez zmian; nieudany zapis nowego linku wyłącza ten link.
- [ ] Red proof: nieobsługiwana waluta, brak danych, brak kursu EUR i błąd Stripe — komunikat i brak linku.
- [ ] Red proof dostępu: przewodnik, wędkarz i anonim nie czytają oferty i nie wołają akcji; trasa strony odrzuca brak lub zły sekret; kwota dodana do żądania nie ma wpływu.
- [ ] Test: `status.changed` niesie wartość oferty w centach, walutę i zamrożony kurs; lokalizację, przewodnika, osoby, wartość i zaliczkę oferty da się odczytać jednym zapytaniem.
- [ ] Ścieżka zapytanie → oferta → zaliczka w starym panelu działa; webhook zaliczki przenosi zapytanie z linkiem z nowego panelu do Paid.
- [ ] Test w przeglądarce na karcie: szkic, edycja, Create Link, Copy.
- [ ] Typecheck, lint, test, build i knip zielone; `supabase db reset` przechodzi, `supabase db diff --local` pusty.
- [ ] CI `check`, `knip`, `db`, `secrets` zielone na ostatnim commicie każdego PR.

## Poza zakresem
- Pisanie i wysyłka wiadomości z karty, szkice wiadomości, SMS → FA-A.24. Przypomnienia → FA-A.25; prośba do przewodnika → FA-A.27; ekran Numbers → FA-A.28.
- Oferty PDF, rabaty za kilka dni, kilka wariantów oferty naraz. Stripe Connect i przelew części przewodnika (wstrzymane). Ceny na stronie (inna reguła); ekrany starego panelu; uzupełnianie cenników.

## Bramki STOP
- Przed scaleniem PR z migracją albo wdrożeniem jej na prod: opis zmiany prostymi słowami i zgoda tj. tj uruchamia deploy-db.yml. PR z kodem nie jest scalany przed migracją na prodzie.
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

## Notatki z realizacji
- 2026-12-17, tj: każda cena w cenniku to kwota, od której odliczamy 10% i do której doliczamy 20%.
- 2026-12-20, tj: obraz ekranu i kryteria powyżej zatwierdzone (prompt zadania z 2026-12-20). Preflight bez serwera MCP `stripe` (brak `STRIPE_RESTRICTED_KEY`, zadanie go nie potrzebuje); Stripe w testach tylko przez fałszywego klienta.
- 2026-12-20, tj (odpowiedzi na pytania agenta): (1) pozycja cennika dostaje pole „ile dni obejmuje” na ekranie Guides (domyślnie 1 = cena za dzień); pozycja na cały wyjazd tej długości wygrywa z ceną dzienną × dni. (2) Create Link dostępny także z Lost — zapytanie wraca przez Offer presented do Awaiting payment, historia pokazuje każdy krok. (3) Po Create Link oferta ma stan Accepted (stary panel pokazuje ją jak własne zaakceptowane oferty).

---
id: FA-A.40
title: Pieniądze — przegląd tygodnia z celami, finanse miesiąc po miesiącu, reklamy według krajów
stage: A
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.40-money (code) · db/fa-a.40-money (migration)
pr: #342 (migration) · #346 (code) · fix/fa-a.40-week-icon (icon, close)
depends_on: [FA-A.28, FA-A.32]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 15
owner: tj
pipe: C
conflicts_with: []
---

# FA-A.40 — Pieniądze: tydzień, finanse, reklamy

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne, zwłaszcza 6 (centy, zamrożony kurs) i 7 (rezerwacja = opłacona zaliczka)
- `docs/03-conventions.md`, `docs/02-data-model.md`, `docs/05-agent-operations.md` §3, `docs/REBUILD_PLAN.md` §6–7
- `packages/core/src/numbers/`, `apps/admin/src/components/numbers/` — okresy, kwoty w euro, wykresy
- `apps/web/src/actions/{finances,ads,weekly}.ts`, `apps/web/src/lib/metrics/`, `apps/web/src/lib/ads/campaigns.ts` — dzisiejsze ekrany starego panelu
- `apps/web/src/app/api/webhooks/stripe-deposit/route.ts`, `packages/core/src/stripe/` — wpłaty
- `apps/web/src/app/api/cron/sync-google-ads/route.ts`, `packages/core/src/eur-rate.ts` — wydatki na reklamy, kursy

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
W poniedziałek rano tj widzi, czy firma dowozi cel, ile naprawdę zostało i który kraj zarabia na swoje reklamy.

## Jak to ma wyglądać
Obraz zatwierdzony przez tj 2026-12-25, doprecyzowany tego samego dnia. Trzy pozycje w menu tylko dla tj: „Week”, „Finances”, „Ads”. Wszystkie kwoty w euro.

**Week** (liczby przykładowe)
```
WEEK 15–21 Dec
Earned 2026      12 400 / 40 000 €    behind by 1 200 €
Bookings Dec     11 / 16
Ads vs earnings  14% / max 10%        last 3 months     (Edit goals)
------------------------------------------
              this week   week before
Inquiries         9            7
Offers            4            5
Paid              3            2
Ad spend        310 €        290 €
```
- Na górze cele: zarobek w roku, rezerwacje w miesiącu, koszt reklam jako część zarobku. tj wpisuje je sam, osobno na każdy rok. Bez celu widać sam wynik i „Set a goal”.
- „Ads vs earnings” obejmuje ostatnie 3 miesiące i ekran to mówi. Bez zarobku w tym czasie jest kreska.
- Góra pokazuje zawsze bieżący rok i miesiąc, także gdy tydzień poniżej należy jeszcze do poprzedniego.
- Pod spodem ostatni pełny tydzień obok poprzedniego. Nie ma listy spraw, które stoją.

**Finances**
- Miesiąc po miesiącu: zarobek, koszty, ile zostało. Po rozwinięciu miesiąca widać wpłaty i koszty, z których się składa.
- Zarobek to nasza opłata, liczona w dniu wpłaty. Cała zaliczka jest naszą opłatą: nie ma wpłat z częścią przewodnika.
- Zwrot obniża zarobek w miesiącu wpłaty, nie w miesiącu zwrotu. Miesiąc pokazuje wtedy „1 refund”.
- Koszty: Google Ads, stałe opłaty, koszty jednorazowe, prowizje Stripe (od wpłat klientów i od wypłat na konto). Stałą opłatę wpisuje się raz i liczy się co miesiąc, dopóki się jej nie wyłączy; miesiące sprzed wyłączenia się nie zmieniają. Przy wyłączaniu tj wybiera ostatni miesiąc, który się liczy.
- Nowa kwota stałej opłaty liczy się od bieżącego miesiąca; wcześniejsze miesiące zostają ze starą.
- Osobno „Open offers”: suma naszych opłat z ofert czekających na wpłatę i lista klientów, najstarsi na górze. Nie wlicza się do zarobku.
- Zwrot zrobiony w Stripe panel zauważa sam. Zwrot zrobiony inaczej tj zaznacza na karcie klienta: kwota i data. Zaznaczony ręcznie może cofnąć („Take back”).
- Ten sam zwrot zrobiony w Stripe i zaznaczony ręcznie liczy się dwa razy, a karta ostrzega o dwóch identycznych zwrotach. Kwoty są znów dobre, gdy tj cofnie swój wpis (tj 2026-12-25).
- Zwrot ze Stripe, który nie mieści się w zaliczce, nie jest liczony, ale widać go na karcie i w Finances. Po cofnięciu ręcznego wpisu zapisuje się sam.

**Ads**
```
            Spend   Inquiries   Bookings       Earned    Cost per booking
Patagonia   …       …           8 · 2 from ads   …       … · … from ads
Iceland     …       …           9 · 4 from ads   …       … · … from ads
Not assigned …
```
- Jeden wiersz na kraj, okres wybiera się jak w Numbers. Chile i Argentyna to razem Patagonia. Ostatni wiersz to „Not assigned”.
- Rezerwacje pokazane dwa razy: wszystkie z kraju i te, które na pewno przyszły z reklamy; tak samo koszt jednej rezerwacji.
- Na telefonie każdy kraj to osobny blok ze wszystkimi liczbami; nic nie chowa się za krawędzią i nic nie przewija się w bok. „Not assigned” jest ostatni. Na komputerze zostaje tabela (tj 2026-12-25).
- Kampanii bez kraju nie ukrywamy: są w „Not assigned”, tj wskazuje im kraj.
- Jedno zdanie mówi, że zapytania liczą się w dniu wpłynięcia, a rezerwacje i zarobek w dniu wpłaty, inaczej niż w Numbers.

**Zwrot, wszędzie**
- Zaliczka zwrócona w całości przestaje być rezerwacją w Week, Finances i Ads. Zwrot częściowy obniża tylko zarobek; rezerwacja zostaje.
- Na karcie klienta każdy z zespołu, kto może ją otworzyć, widzi zwrot z kwotą i datą. Zaznaczyć może tylko tj.

## Zakres
- [ ] Odczyt bieżącego stanu: pliki z kontekstu, prod przez SELECT, tylko odczyt w Stripe: opłaty i zwroty przy dotychczasowych wpłatach.
- [ ] Migracja: cele roczne, zwroty, prowizja Stripe przy wpłacie, okres obowiązywania stałej opłaty, kraj kampanii, kursy dzienne; zdarzenie zwrotu w tej samej transakcji co zapis.
- [ ] Osobny PR z migracją: migracja, wygenerowane typy, test dostępu.
- [ ] Liczenie w `packages/core`, w centach, jedną regułą zarobku dla wszystkich trzech ekranów.
- [ ] Prowizja Stripe i zwroty zapisywane z webhooka, odporne na powtórzone zdarzenia.
- [ ] Kurs dzienny pobierany sam i zamrażany; ręczny kurs z Finansów znika w nowym panelu.
- [ ] Trzy ekrany, edycja celów, kosztów i kraju kampanii, zaznaczenie zwrotu na karcie; strony przez `ownerPage()`, akcje z `requireOwner()`.
- [ ] Uzupełnienie prowizji i zwrotów przy dotychczasowych wpłatach: skrypt z trybem podglądu, uruchamiany po zgodzie tj.
- [ ] Definicje liczb i nowe zdarzenia dopisane do `REBUILD_PLAN.md` §7 i Appendix C.

## Gotowe, gdy
- [x] Test: suma zarobku krajów w Ads (z „Not assigned”) = zarobek w Finances = zarobek z liczenia Week dla tego samego okresu. Wpłata bez kraju albo z „Other” jest w „Not assigned”.
- [x] Test na przypadkach: wpłata w USD i NZD, zwrot w innym miesiącu niż wpłata, zwrot częściowy, dwa zwroty częściowe dające całość, wpłata w sylwestra około północy czasu warszawskiego. (Przypadek z częścią przewodnika wypadł: tj 2026-12-25, takich wpłat nie ma.)
- [x] Test: po pełnym zwrocie zaliczka nie jest rezerwacją w Week i Ads i zarabia 0; po częściowym nadal jest rezerwacją.
- [x] Test: zmiana dzisiejszego kursu nie zmienia żadnej kwoty z przeszłości; wyłączenie stałej opłaty nie zmienia minionych miesięcy.
- [x] Red proof: to samo zdarzenie Stripe dostarczone dwa razy, także równolegle, daje jeden zwrot i jedną prowizję; zwrot większy niż to, co zostało z wpłaty, baza odrzuca.
- [x] Red proof: zwrot obciążenia, które nie jest wpłatą zapisaną na zapytaniu, niczego nie zmienia.
- [x] Red proof: zdarzenie Stripe ze złym podpisem niczego nie zapisuje.
- [x] Test: gdy zapis prowizji się nie uda, zaliczka i tak jest zapisana, a prowizja zapisuje się przy kolejnej próbie.
- [x] Red proof: konto staff nie otworzy żadnego z trzech ekranów wpisanym adresem, nie wywoła ich akcji ani nie zaznaczy zwrotu; w odpowiedzi nie ma kwot. To samo konto widzi zwrot na karcie klienta.
- [x] Red proof: przewodnik, klient i anon nie czytają nowych tabel i nie uruchamiają nowych funkcji.
- [x] Test: tydzień bez danych, rok bez celu, trzy miesiące bez zarobku i kraj bez rezerwacji nie pokazują błędu ani dzielenia przez zero.
- [x] Skrypt na lokalnej bazie: podgląd niczego nie zapisuje (liczba wierszy przed i po), drugie uruchomienie z zapisem niczego nie zmienia.
- [x] Zarobek z ostatnich trzech pełnych miesięcy porównany z zapytaniem SELECT na prodzie; tj dostaje wynik w rozmowie, nie w PR.
- [x] Odczyt proda po migracji wykonany; komendy z „Weryfikacji” zielone, a `check`, `knip`, `db`, `secrets` zielone na ostatnim commicie obu PR.

## Poza zakresem
- Porównanie krajów w Destynacjach → FA-A.41, korzysta z liczb stąd.
- Reklamy z Mety, zmiana budżetów i kampanii z panelu.
- Robienie zwrotów z panelu; panel tylko je zapisuje.
- Lista spraw, które stoją, i cel dla dobrych zapytań (decyzja tj).
- Przelewy do przewodników (FA-M.17–M.22, wstrzymane).
- Zmiana Numbers i usunięcie ekranów ze starego `/admin`; do tego czasu stare Finanse mogą pokazywać inne kwoty.

Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Przed scaleniem PR z migracją: opis zmiany prostymi słowami i zgoda tj. `db push` na prod wyłącznie przez `deploy-db.yml` (`workflow_dispatch`, uruchamia tj); agent go nie uruchamia.
- Kolejność: PR z migracją i wdrożenie na prod, dopiero potem PR z kodem (`docs/05-agent-operations.md` §3).
- Włączenie zdarzeń zwrotu w ustawieniach webhooka Stripe robi tj, według dokładnej instrukcji od agenta.
- Uzupełnienie danych na prodzie: najpierw wynik trybu podglądu, potem zgoda tj, dopiero potem zapis.
- Repo jest publiczne: prawdziwych kwot, celów i wydatków nie wpisujesz do kodu, testów, dokumentów ani PR.
- **STOP, podgląd:** przed prośbą o review działający ekran na lokalnym serwerze, tj ogląda go i akceptuje.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
pnpm knip
pnpm --filter @fa/admin test:e2e
supabase db diff --local   # diff pusty
```

## Decyzje techniczne
- 2026-12-25 · Tydzień to poniedziałek–niedziela czasu warszawskiego; porównujemy dwa ostatnie pełne tygodnie.
- 2026-12-25 · „Behind by” liczy się od równego tempa przez cały rok. Sezonowości nie zgadujemy.
- 2026-12-25 · W Ads zapytania liczą się w dniu wpłynięcia, a rezerwacje i zarobek w dniu wpłaty, tak jak w Finances. Numbers liczy inaczej (według daty zapytania), więc ekran mówi to jednym zdaniem.
- 2026-12-25 · „Na pewno z reklamy” znaczy zapisany identyfikator kliknięcia Google (`gclid`).
- 2026-12-25 · Koszty w złotówkach przelicza się kursem z dnia kosztu: reklamy z danego dnia, stałe opłaty z pierwszego dnia miesiąca.
- 2026-12-25 · Zaznaczenie zwrotu na karcie to osobny komponent, a wspólne z torem A są tylko małe dopiski (`sections.ts`, katalog zdarzeń, strona karty). Dlatego zadanie może iść równolegle.
- 2026-12-25 · Zarobek przelicza się na euro raz na wpłatę, po odjęciu zwrotów, zapisanym kursem wpłaty: jedna funkcja dla trzech ekranów. Odrzucone: przeliczanie wpłaty i zwrotów osobno, bo zaokrąglenia rozjeżdżają sumy.
- 2026-12-25 · Webhook, codzienne zadanie i skrypt pytają Stripe o stan wpłaty i zapisują różnicę. Odrzucone: branie kwot z treści zdarzenia, bo zdarzenia przychodzą podwójnie i nie po kolei.
- 2026-12-25 · Prowizja jeszcze nieznana w chwili wpłaty: webhook odpowiada 200, a prowizję dopisuje codzienne zadanie. Odrzucone: odpowiedź 500 (Stripe ponawiałby całe zdarzenie) i `charge.updated` (kolejne zdarzenie do włączenia).
- 2026-12-25 · Odrzucony zwrot ze Stripe to zdarzenie `payment.refund_refused` ze stałym id, więc jest jedno także przy powtórkach. Próba ponowna po „Take back” i co dzień. Odrzucone: osobna tabela, bo wymagałaby drugiej migracji.
- 2026-12-25 · Kurs dzienny z EBC (frankfurter.app); weekend i święto biorą ostatni opublikowany, najwyżej sprzed 10 dni. Dzień bez kursu używa ostatniego zapisanego, najwyżej 7 dni; dalej kwota jest poza sumą i ekran podaje, ile takich jest.
- 2026-12-25 · Prowizja od wpłaty należy do dnia wpłaty, od wypłaty do dnia wypłaty. Opłata roczna liczy się po 1/12 na miesiąc, jednorazowa raz. Odrzucone: cała opłata roczna w jednym miesiącu, bo psuje porównanie miesięcy.
- 2026-12-25 · „Offers” w Week to zapytania, które w tym tygodniu pierwszy raz doszły do „Offer presented” albo dalej, według `status.changed`.
- 2026-12-25 · Kampanie nie dostają kraju same z nazwy: wskazuje go tj. Odrzucone: zgadywanie, bo błąd byłby niewidoczny.
- 2026-12-25 · Skrypt (`apps/web/scripts/money-backfill.mts`) odmawia pracy, gdy baza i klucz Stripe są z różnych światów (lokalna i live albo odwrotnie).

## Notatki z realizacji

**2026-12-25, tj, przy starcie (prompt):**
- Cała zaliczka jest naszą opłatą, wpłat z częścią przewodnika nie ma; test z przedpłatą przewodnika wypada.
- Pełny zwrot zdejmuje rezerwację w Week, Finances i Ads; częściowy obniża tylko zarobek. Zwrot na karcie widzi cały zespół, zaznacza tylko tj.
- „Ads vs earnings” to ostatnie 3 miesiące, ekran to mówi; bez zarobku kreska. Góra Week pokazuje zawsze bieżący rok i miesiąc.
- `deposit_eur_rate` zostaje, jaki jest, choć bywa z dnia ustalenia kwoty: Numbers liczy tym samym kursem.

**2026-12-25, tj, odpowiedzi na pytania:**
- Wyłączenie stałej opłaty: tj wybiera ostatni miesiąc, który się liczy. W starym panelu nie ma czego wybrać, więc tam liczy się jeszcze bieżący miesiąc.
- Zmiana kwoty stałej opłaty: nowa kwota od bieżącego miesiąca, stare miesiące bez zmian.
- Prowizje Stripe obejmują też opłatę za wypłatę na konto, w miesiącu wypłaty.
- Zwrot zaznaczony ręcznie tj może cofnąć; historia pokazuje i zwrot, i cofnięcie.
- Wpłata, przy której zapisana kwota jest wyższa niż pobrana przez Stripe: liczy się kwota zapisana, jak w Numbers.

**2026-12-25, tj, przy zgodzie na migrację:**
- Zwrot zrobiony w Stripe i zaznaczony też ręcznie: liczą się oba, karta ostrzega o dwóch identycznych zwrotach, a kwoty są znów dobre po cofnięciu ręcznego wpisu. Bez zmiany bazy.
- Odrzucony zwrot ze Stripe ma być widoczny w panelu i zapisać się po „Take back” bez nowego zdarzenia ze Stripe.
- `updateFixedCost` w starym panelu zmienia przeszłe miesiące: nie naprawiamy, kwoty zmienia się tylko w nowym panelu.

**2026-12-25, tj, po podglądzie:**
- Ekrany, zwrot na karcie, treść obu ostrzeżeń, lista na górze Finances i miejsce w menu przyjęte.
- Ads na telefonie: każdy kraj to osobny blok ze wszystkimi liczbami, bez przewijania w bok. Na komputerze tabela bez zmian.
- Po pełnym zwrocie panel ma sam zmieniać fazę na Cancelled, ale w osobnym zadaniu (`docs/deferred-tasks.md`).
- Skrypt w podglądzie podaje też, ile zwrotów pełnych w Stripe wygląda tu na częściowe, bo zapisana zaliczka jest wyższa niż pobrana.
- Kolejność na prodzie: zdarzenia zwrotów w Stripe, podgląd skryptu, zgoda tj, zapis.

**2026-12-25, migracja na prodzie:**
- PR #342 zmergowany, `deploy-db.yml` (`workflow_dispatch`) zielony na jego merge commicie; odczyt proda zgodny z migracją.
- Migracja ma numer `20261225210000`, bo numer `20261225200000` zajęła FA-A.42 (PR #343), która weszła pierwsza. Treść bez zmian.
- Ads na telefonie przyjęte przez tj.
- Otwarte do czasu merge'u kodu: porównanie trzech ostatnich pełnych miesięcy z prodem i uruchomienie skryptu na prodzie (podgląd, zgoda tj, zapis).

**2026-12-25, tj, przy zgodzie na kod:**
- Kod przyjęty. Codzienne zadanie zostaje, jakie jest, choć jego pierwsze uruchomienie po merge'u zapisałoby też prowizje i zwroty dawnych wpłat. tj włącza zdarzenia, ogląda podgląd i zapisuje między dwoma uruchomieniami (codziennie 7:30 czasu warszawskiego zimą). Jeśli nie zdąży, zadanie zapisuje swoją część samo, a skrypt robi resztę.
- Skrypt na prodzie uruchamia tj. Zapis dopiero po jego wyraźnej zgodzie na podgląd.
- W skrypcie dwie opłaty o tej samej nazwie podaje się jako „nazwa (on)” i „nazwa (off)”; wcześniej skrypt odmawiał zmiany ich miesięcy.

**2026-12-25, dane na prodzie (bez kwot, te są tylko w rozmowie):**
- PR #346 zmergowany i wdrożony. W Stripe włączone `refund.created`, `refund.updated` i `refund.failed`; pierwsze prawdziwe zdarzenie zwrotu jeszcze nie przyszło.
- Zamiast skryptu, decyzja tj: dane zapisuje Vercel, bo tam są już klucze. Podgląd policzył agent z odczytu Stripe i bazy, a tj go zatwierdził. Miesiące sześciu stałych opłat i pięć najstarszych prowizji od wypłat tj zapisał w edytorze SQL, resztę zapisało codzienne zadanie uruchomione ręcznie w Vercelu. Skryptu na prodzie nikt nie uruchomił.
- Miesiące opłat (tj): włączone Supabase, Vercel i Zus od maja 2026; wyłączone Supabase, Vercel i Zeus nie liczą się w żadnym.
- Odczyt po zapisie zgodny z podglądem: 30 prowizji od wpłat, 13 od wypłat, 1 zwrot, kurs na każdy dzień od 1 maja, żadnej opłaty bez miesięcy i żadnej wpłaty ze Stripe bez prowizji.
- Zarobek z września, października i listopada: reguły z kodu i osobny SELECT dają to samo co do centa.
- Week dostał własną ikonę (tarcza); Today zostaje z kalendarzem. tj obejrzał menu i zamknął zadanie.

---
id: FA-A.34
title: Klient gotowy dla przewodnika — przypisanie, daty, wyjątek voucher, kwota z opcjonalnym rozbiciem, czerwone oznaczenia
stage: A
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.34-client-ready, db/fa-a.34-client-ready
pr: 329, 330
depends_on: [FA-A.27]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 14
owner: tj
---

# FA-A.34 — Klient gotowy dla przewodnika

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (strażnik i zdarzenie przy każdej mutacji, pieniądze w centach)
- `docs/03-conventions.md`, `docs/02-data-model.md`, `docs/05-agent-operations.md` §3 — konwencje, schemat, bramki
- `docs/00-glossary.md` — `assigned_guide_id` (prowadzi zapytanie) a `guide_id` (przewodnik strony, z której przyszło)
- `docs/tasks/FA-A.29.md`, `supabase/migrations/20261221120000_fa_a29_post_deposit_care.sql` — daty na „Opiece”, `inquiry_care`, `care_confirm_dates`
- `packages/core/src/inquiries/{care,care-board,care-write,list}.ts` — odczyty i zapisy „Opieki” i listy
- `docs/tasks/FA-A.26.md`, `packages/core/src/offers/{card-offer,price}.ts` — oferta z karty i część przewodnika
- `docs/tasks/FA-A.27.md`, `packages/core/src/guide-requests/send.ts` — prośba do przewodnika, przypisanie po zgodzie
- `apps/admin/src/app/(panel)/inquiries/`, `apps/admin/src/components/inquiries/` — lista i karta

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Opłacony klient ma komplet danych, z którymi można go pokazać przewodnikowi: przypisanego przewodnika, potwierdzone daty (albo świadomy wyjątek „bez dat” przy voucherze) i kwotę, którą przewodnik dostanie. Czego brakuje, świeci na czerwono, a uzupełnia się to w tym samym miejscu. Powstaje też jedna funkcja mówiąca, których klientów wolno pokazać danemu przewodnikowi. Aplikacja przewodnika (FA-M.23) korzysta tylko z niej.

## Jak to ma wyglądać
Lista Inquiries. Opłaceni zostają w „Closed”; bez licznika i bez nowej zakładki. Wiersz pokazuje wszystkie braki naraz, każdy w osobnej czerwonej linii z własnymi przyciskami:

```
John Smith      Paid      ● No guide assigned    (Choose guide)
                          ● Confirm dates        (Set dates)  (No dates: voucher)
                          ● Set guide amount     (Set amount)
```

Na karcie klienta, na górze zakładki „Offer”, sekcja „Guide sees this client”:

```
GUIDE SEES THIS CLIENT                    ● Not yet: confirm dates
Guide     Kari Nordmann                   (Change)
Dates     not confirmed · client asked for "early May"   (Set dates) (No dates: voucher)
Amount    EUR 2 000                       (Edit)
          Guiding, 4 days    EUR 1 600
          Boat               EUR   400
          (+ Add line)
```

- Gdy nic nie brakuje, zamiast czerwonej kropki stoi „Visible to <guide>”. Gdy przewodnik nie ma konta: „Visible once <guide> has an account”; brak konta nie jest czerwony.
- „No dates: voucher” pyta o potwierdzenie i zapisuje, kto i kiedy na to pozwolił. Potem zamiast dat stoi „No dates · voucher” oraz „Set dates”. Ustawienie dat kończy wyjątek.
- „Choose guide” i „Change” pokazują tę samą listę przewodników co prośba do przewodnika (FA-A.27). Zmiana przewodnika niczego nie wysyła.
- Najpierw przewodnik, potem kwota: bez przewodnika „Set amount” widać, ale nie da się go kliknąć.
- Po każdej zmianie przewodnika kwotę trzeba potwierdzić od nowa, także po powrocie do poprzedniego. Poprzednia kwota i linie są tylko podpowiedzią, a nowy przewodnik nie widzi klienta do zapisu kwoty.
- Rozbicie kwoty jest opcjonalne. Bez linii jest sama suma. Gdy linie są, muszą dać dokładnie całą kwotę, inaczej przy polach stoi „The lines add up to EUR 1 900, the amount is EUR 2 000” i zapisu nie ma.
- Kwota, której jeszcze nikt nie potwierdził, jest tylko podpowiedzią w polu, nie zapisaną wartością.
- Na „Opiece” dalej potwierdza się daty jak dziś. Przy wyjeździe widać przypisanego przewodnika, nie przewodnika strony. Klient z wyjątkiem nie dopomina się tam o daty.
- Aplikacja przewodnika, „My Trips”: opłaceni i zakończeni klienci znikają z listy, a ich strona mówi „nie znaleziono”. Prośby przy zapytaniach jeszcze nieopłaconych działają jak dziś.
- Wyjazdy zakończone przed „Opieką” (`predates_care`) nigdy nie są pokazywane przewodnikom: bez oznaczeń, bez sekcji na karcie, bez ręcznego uzupełniania.

## Zakres
- [x] Odczyt bieżącego stanu: pliki z kontekstu oraz zapytania na prod (tylko SELECT): opłacone zapytania bez `assigned_guide_id`, bez potwierdzonych dat, z różnym `guide_id` i `assigned_guide_id`, źródła kwoty przewodnika; polityki RLS i granty tabel, z których czyta przewodnik.
- [x] Migracja: wyjątek „bez dat” (kto, kiedy), kwota przewodnika (centy, waluta, kto, kiedy) i jej linie; funkcje zapisu z `EXECUTE` tylko dla `service_role`, każda ze zdarzeniem w tej samej transakcji; dostęp przewodnika do danych klienta wyłącznie przez funkcje serwera, które zwracają pola z listy.
- [x] `@fa/core`: przypisanie i zmiana przewodnika z karty, wyjątek „bez dat”, zapis kwoty z liniami, lista braków klienta.
- [x] `@fa/core`: `clientsForGuide(guideId)` i `clientForGuide(guideId, inquiryId)` — jedyne miejsce z regułą widoczności, zwraca tylko pola dozwolone dla przewodnika.
- [x] Panel: oznaczenia na liście, sekcja na karcie, akcje z `requireStaff()`.
- [x] „Opieka”: przewodnik z `assigned_guide_id`; wyjątek voucher zdejmuje prośbę o daty.
- [x] Migracja: `anon` i `authenticated` bez żadnego dostępu do `inquiries` i `inquiry_trip_details`; dowód, że żaden kod nie czyta ich klientem sesji.
- [x] `apps/web`: opłacone i zakończone zapytania znikają z „My Trips” i ze strony wyjazdu; linki `/r/` działają dalej.

## Gotowe, gdy
- [x] Test reguły widoczności: klient jest zwracany tylko, gdy jest opłacony albo zakończony, ma tego przewodnika, kwotę oraz potwierdzone daty albo wyjątek. Red proof: brak każdego z tych warunków osobno → klienta nie ma.
- [x] Red proof na dwóch kontach: klient przewodnika A nie jest dostępny dla przewodnika B ani przez funkcje, ani przez bezpośredni odczyt tabel; konto A przy bezpośrednim odczycie nie dostaje pól spoza listy.
- [x] Test: wynik `clientForGuide` nie zawiera ceny klienta, prowizji, zaliczki ani niepotwierdzonych dat (porównanie dokładnej listy kluczy).
- [x] Red proof w bazie: linie niesumujące się do kwoty, linia bez nazwy i kwota ≤ 0 są odrzucone; kwota bez linii przechodzi.
- [x] Test: przypisanie, zmiana przewodnika, wyjątek i kwota zapisują po jednym zdarzeniu w tej samej transakcji. Red proof: błąd zapisu zdarzenia cofa zmianę, a akcja bez uprawnień jest odrzucona.
- [x] Test w przeglądarce: opłacony klient bez niczego → trzy braki → uzupełnienie → „Visible to …”; druga ścieżka przez voucher i późniejsze daty.
- [x] Komendy z „Weryfikacji” i CI zielone.

## Poza zakresem
- Plik oferty i znacznik „custom offer” → FA-A.35; odczyt oferty przez AI → FA-A.36.
- Zakładka Clients w aplikacji przewodnika → FA-M.23; powiadomienia → FA-M.24. Zmiana przewodnika niczego nie wysyła.
- Zmiana już potwierdzonych dat (reguła z FA-A.29: raz potwierdzonych się nie zmienia). Osłabienie tej reguły to decyzja tj.
- Hurtowe uzupełnianie obecnych klientów. tj i Krzychu robią to ręcznie w panelu.
- Przelewy do przewodników i ekrany starego `/admin`.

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
- 2026-12-23 · Źródłem przypisania jest `assigned_guide_id`; oferta z karty go nie ustawia, tylko podpowiada wybór · jedno miejsce prawdy, zgodnie ze słownikiem · odrzucone: przewodnik z oferty albo ze strony.
- 2026-12-23 · Kwota jest osobnym, potwierdzanym zapisem; `offer_options.guide_price_cents`, a dla starych dealów różnica zapisanych kwot, to tylko podpowiedź w polu · stare kwoty są w EUR i zmiennoprzecinkowe · odrzucone: liczenie kwoty przy każdym odczycie.
- 2026-12-23 · Suma linii pilnowana w bazie, nie tylko w formularzu · odrzucone: sprawdzanie wyłącznie w UI.
- 2026-12-23 · Wyjątek „bez dat” obok `inquiry_care`, bez zmiany triggera `inquiry_care_set_once` · odrzucone: sztuczne daty.
- 2026-12-23 · Reguła widoczności w jednym miejscu w `@fa/core`; brak konta nie jest brakiem danych klienta, więc nie świeci na czerwono.
- 2026-12-23 · `inquiries.guide_assignment_no` rośnie w triggerze przy każdej prawdziwej zmianie przewodnika, a kwota pamięta numer, dla którego ją potwierdzono · działa dla każdej ścieżki bez zmiany starych funkcji · odrzucone: `assigned_at` (puste przy starych przypisaniach, zmienia się też przy ponownej prośbie do tego samego przewodnika).
- 2026-12-23 · Wyjątek liczy się tylko, dopóki `inquiry_care` nie ma potwierdzonych dat · `care_confirm_dates` zostaje bez zmian, a zapis o wyjątku zostaje w bazie · odrzucone: kasowanie wyjątku przy zapisie dat.
- 2026-12-23 · Formularze na liście doczytują dane dopiero po kliknięciu · lista przewodników i podpowiedzi dla każdego wiersza spowolniłyby całą listę · odrzucone: czytanie wszystkiego z góry.
- 2026-12-23 · Te same formularze na liście i na karcie (`client-ready-forms.tsx`), a lista przewodników wspólna z „Ask guide” (`guide-options.tsx`) · jedno zachowanie w dwóch miejscach · odrzucone: osobne formularze listy.
- 2026-12-23 · Sumę linii liczy ta sama funkcja w przeglądarce i na serwerze (`readGuideAmount`), a baza sprawdza ją jeszcze raz · odrzucone: osobna walidacja w formularzu.
- 2026-12-23 · Opłacone statusy ukrywa jedna stała w `guide-requests/requests.ts`, użyta przez listę i stronę wyjazdu · odrzucone: osobny warunek w każdym miejscu.

## Notatki z realizacji
- 2026-12-23, tj: przewodnik nie widzi niepotwierdzonych dat; opłacony klient bez dat świeci u nas na czerwono; wyjątek (voucher) musimy zaakceptować my.
- 2026-12-23, tj: przewodnik widzi tylko kwotę, którą sam dostanie.
- 2026-12-23, tj: opcjonalnie kwotę przewodnika można rozbić na składowe.
- 2026-12-23, tj: „My Trips” służy tylko do przyjmowania i odrzucania próśb; opłaceni klienci znikają stamtąd w tym zadaniu.
- 2026-12-23, tj: po zmianie przewodnika kwotę potwierdza się od nowa.
- 2026-12-23, tj: wyjazdów zakończonych przed „Opieką” nie pokazujemy.
- 2026-12-23, tj: oznaczenia tylko w „Closed”, bez licznika; wiersz pokazuje wszystkie braki naraz.
- 2026-12-23, tj: podpowiedź kwoty dla klientów z Nowej Zelandii (oferta w NZD, stare liczby w USD) to NZD z oferty: cena oferty minus depozyt. Klient bez oferty dostaje podpowiedź w USD.
- 2026-12-23, tj: sekcja „Guide sees this client” stoi na górze zakładki „Offer”.
- 2026-12-23, tj: najpierw przewodnik, potem kwota.
- 2026-12-23, tj: zgoda na scalenie PR #329 (migracja, head `d2886dbe`) i zmianę bazy na produkcji, po PR #320. Scala i wdraża tj. Zmiana migracji wymaga nowej zgody.
- 2026-12-23, tj: zgoda na zatrzymanie podglądu newslettera (FA-7.22) na porcie 3421; zatrzymany tylko ten proces.
- 2026-12-23, tj: ekrany obejrzane na żywym podglądzie (`841dd125`) i przyjęte bez zmian.
- 2026-12-23, tj: błędnie potwierdzonych dat w tym zadaniu nie da się zmienić. Zmiana na karcie, z tym, kto i kiedy, w historii, to osobne zadanie.
- 2026-12-23, tj: otwarta prośba do poprzedniego przewodnika po zmianie przewodnika zostaje jak jest: link działa, odpowiedź trafia tylko do historii, a nowy przewodnik zostaje przypisany.
- 2026-12-23: PR #329 scalony i wdrożony na produkcję przez tj (`deploy-db.yml`, run 51428692282, commit `16dee1e5`). Odczyt produkcji po wdrożeniu jest w opisie PR #330.
- 2026-12-23, odbiór tj: PR #329 i #330, 7 z 7 kryteriów udowodnione; migracja 20261223180000 na produkcji sprawdzona odczytem, CI zielone na 002ac952, ekrany przyjęte na żywym podglądzie.

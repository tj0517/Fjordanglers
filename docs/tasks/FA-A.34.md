---
id: FA-A.34
title: Klient gotowy dla przewodnika — przypisanie, daty, wyjątek voucher, kwota z opcjonalnym rozbiciem, czerwone oznaczenia
stage: A
status: todo
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.34-client-ready (code) · db/fa-a.34-client-ready (migration)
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
Oznaczenia na liście Inquiries i na karcie, tylko dla opłaconych:

```
John Smith      Paid      ● Confirm dates        (Set dates)  (No dates: voucher)
Anna Berg       Paid      ● No guide assigned    (Choose guide)
Tom Hill        Paid      ● Set guide amount     (Set amount)
```

Na karcie klienta sekcja „Guide sees this client”:

```
GUIDE SEES THIS CLIENT                    ● Not yet: confirm dates
Guide     Kari Nordmann                   (Change)
Dates     not confirmed · client asked for "early May"   (Set dates) (No dates: voucher)
Amount    EUR 2 000                       (Edit)
          Guiding, 4 days    EUR 1 600
          Boat               EUR   400
          (+ Add line)
```

- Gdy nic nie brakuje, zamiast czerwonej kropki stoi „Visible to <guide>”. Gdy przewodnik nie ma konta: „Visible once <guide> has an account”.
- „No dates: voucher” pyta o potwierdzenie i zapisuje, kto i kiedy na to pozwolił. Potem zamiast dat stoi „No dates · voucher” oraz „Set dates”. Ustawienie dat kończy wyjątek.
- „Choose guide” i „Change” pokazują tę samą listę przewodników co prośba do przewodnika (FA-A.27).
- Rozbicie kwoty jest opcjonalne. Bez linii jest sama suma. Gdy linie są, muszą dać dokładnie całą kwotę, inaczej przy polach stoi „The lines add up to EUR 1 900, the amount is EUR 2 000” i zapisu nie ma.
- Kwota, której jeszcze nikt nie potwierdził, jest tylko podpowiedzią w polu, nie zapisaną wartością.
- Na „Opiece” dalej potwierdza się daty jak dziś. Przy wyjeździe widać przypisanego przewodnika, nie przewodnika strony. Klient z wyjątkiem nie dopomina się tam o daty.

## Zakres
- [ ] Odczyt bieżącego stanu: pliki z kontekstu oraz zapytania na prod (tylko SELECT): opłacone zapytania bez `assigned_guide_id`, bez potwierdzonych dat, z różnym `guide_id` i `assigned_guide_id`, źródła kwoty przewodnika; polityki RLS i granty tabel, z których czyta przewodnik.
- [ ] Migracja: wyjątek „bez dat” (kto, kiedy), kwota przewodnika (centy, waluta, kto, kiedy) i jej linie; funkcje zapisu z `EXECUTE` tylko dla `service_role`, każda ze zdarzeniem w tej samej transakcji; dostęp przewodnika do danych klienta wyłącznie przez funkcje serwera, które zwracają pola z listy.
- [ ] `@fa/core`: przypisanie i zmiana przewodnika z karty, wyjątek „bez dat”, zapis kwoty z liniami, lista braków klienta.
- [ ] `@fa/core`: `clientsForGuide(guideId)` i `clientForGuide(guideId, inquiryId)` — jedyne miejsce z regułą widoczności, zwraca tylko pola dozwolone dla przewodnika.
- [ ] Panel: oznaczenia na liście, sekcja na karcie, akcje z `requireStaff()`.
- [ ] „Opieka”: przewodnik z `assigned_guide_id`; wyjątek voucher zdejmuje czerwone.

## Gotowe, gdy
- [ ] Test reguły widoczności: klient jest zwracany tylko, gdy jest opłacony albo zakończony, ma tego przewodnika, kwotę oraz potwierdzone daty albo wyjątek. Red proof: brak każdego z tych warunków osobno → klienta nie ma.
- [ ] Red proof na dwóch kontach: klient przewodnika A nie jest dostępny dla przewodnika B ani przez funkcje, ani przez bezpośredni odczyt tabel; konto A przy bezpośrednim odczycie nie dostaje pól spoza listy.
- [ ] Test: wynik `clientForGuide` nie zawiera ceny klienta, prowizji, zaliczki ani niepotwierdzonych dat (porównanie dokładnej listy kluczy).
- [ ] Red proof w bazie: linie niesumujące się do kwoty, linia bez nazwy i kwota ≤ 0 są odrzucone; kwota bez linii przechodzi.
- [ ] Test: przypisanie, zmiana przewodnika, wyjątek i kwota zapisują po jednym zdarzeniu w tej samej transakcji. Red proof: błąd zapisu zdarzenia cofa zmianę, a akcja bez uprawnień jest odrzucona.
- [ ] Test w przeglądarce: opłacony klient bez niczego → trzy braki → uzupełnienie → „Visible to …”; druga ścieżka przez voucher i późniejsze daty.
- [ ] Komendy z „Weryfikacji” i CI zielone.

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

## Notatki z realizacji
- 2026-12-23, tj: przewodnik nie widzi niepotwierdzonych dat; opłacony klient bez dat świeci u nas na czerwono; wyjątek (voucher) musimy zaakceptować my.
- 2026-12-23, tj: przewodnik widzi tylko kwotę, którą sam dostanie.
- 2026-12-23, tj: opcjonalnie kwotę przewodnika można rozbić na składowe.

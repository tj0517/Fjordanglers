---
id: FA-M.20
title: Link depozytu z przedpłatą przewodnika — pole w panelu, przelew na konto Connect po płatności (dokładna prowizja odjęta), zapis podziału i zdarzenia
stage: M
status: dropped
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-m.20-deposit-with-guide-share
depends_on: [FA-M.18]
blocked_by_questions: []
touches_db: true
touches_prod: false
estimate_h: 8
owner: tj
---

# FA-M.20 — Link depozytu z przedpłatą przewodnika

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` (reguły 5–7: zdarzenia, pieniądze w centach + waluta, kurs zamrożony, booking = wpłacony depozyt)
- `docs/03-conventions.md`, `docs/05-agent-operations.md`
- `docs/adr/0006-guide-prepayment-via-connect.md`, `docs/adr/0004-money-in-cents-frozen-fx.md`
- `docs/01-architecture.md` §3–4 + `docs/REBUILD_PLAN.md` załącznik C — stany i zdarzenia
- `docs/REBUILD_PLAN.md` §7 — metryki liczące depozyt jako przychód FA
- `src/actions/messages.ts` (`createPaymentLink`, ok. l. 1250–1420) — dzisiejszy link z panelu (Payment Link, EUR/USD/ISK/NZD)
- `src/app/api/webhooks/stripe-deposit/route.ts` — zapis płatności (atomowa idempotencja z FA-1.16)
- `src/app/admin/inquiries/[id]/page.tsx` — karta zapytania, z której tworzy się link
- Stripe (context7 / docs): separate charges and transfers, `source_transaction`, balance transaction (`fee`, `exchange_rate`), cross-border transfers

## Cel
Z karty zapytania FA tworzy jeden link na kwotę = opłata FA + przedpłata przewodnika. Po płatności system sam
przelewa przewodnikowi jego część pomniejszoną o dokładną prowizję Stripe od całej płatności (O-60) — przelew od razu,
wypłata do banku według harmonogramu przewodnika (O-61). Baza wie, ile z depozytu jest FA, a ile przewodnika,
więc przychód FA i metryki nie liczą cudzych pieniędzy.

## Zakres
- [ ] Odczyt bieżącego stanu: `createPaymentLink`, webhook depozytu, kolumny `inquiries.deposit_*` na prod (zapytanie), metryki w `REBUILD_PLAN.md` §7 i kod, który czyta `deposit_amount_cents` jako przychód (`grep -rn deposit_amount_cents src`).
- [ ] Migracja na `inquiries`: przedpłata przewodnika (centy, w walucie depozytu), konto docelowe (snapshot `stripe_account_id` w chwili linku), wynik przelewu: id transferu, kwota i waluta przelewu, prowizja Stripe w centach, kurs z transakcji. Ograniczenie: przedpłata ≥ 0 i < kwoty depozytu.
- [ ] Panel: pole „Guide prepayment” (O-62: wpisywane ręcznie) przy tworzeniu linku, widoczne tylko gdy przypisany przewodnik ma konto `active`; inaczej informacja i zwykły link jak dziś. Podsumowanie przed utworzeniem: „FA fee X + guide prepayment Y = total”. Ponowne użycie istniejącego linku tylko przy tej samej kwocie, walucie **i** przedpłacie.
- [ ] Link: zwykły Payment Link na koncie FA (bez automatycznego podziału w Stripe), metadane: inquiry, przedpłata, konto przewodnika.
- [ ] Webhook po płatności, w tej samej transakcji co zapis płatności: odczyt transakcji salda (prowizja, kurs) → przeliczenie przedpłaty na walutę salda kursem **tej** transakcji → kwota przelewu = przedpłata − cała prowizja Stripe (zaokrąglenie w dół do centa) → transfer z `source_transaction`; zapis wyniku + zdarzenia (`payment.received` z rozbiciem FA/przewodnik i nowe zdarzenie przelewu do przewodnika). Klucz idempotencji przelewu stały (z id zapytania), podwójny webhook = jeden przelew.
- [ ] Błąd przelewu (np. konto przestało być aktywne): płatność zapisana normalnie, przelew oznaczony jako nieudany + zdarzenie + widoczna flaga na karcie zapytania; żadnego automatycznego ponawiania w tym zadaniu.
- [ ] Przychód FA w kodzie i metrykach = depozyt − przedpłata przewodnika (tam, gdzie dziś liczony jest depozyt).

## Gotowe, gdy
- [ ] Migracja + typy; stan po `db reset` pokazany zapytaniem.
- [ ] Test: płatność 700 EUR, przedpłata 500, prowizja 12,30 → przelew 487,70 z `source_transaction`, zapis wszystkich pól, dwa zdarzenia (wklejony fragment).
- [ ] Test waluty: depozyt w ISK, saldo FA w innej walucie → przedpłata przeliczona kursem z transakcji, kurs zapisany.
- [ ] Red proof idempotencji: dwa równoległe webhooki (Promise.all) → dokładnie jeden przelew (pada na wersji bez klucza/warunku).
- [ ] Red proof ograniczenia: przedpłata ≥ kwoty depozytu odrzucona przez bazę (wklejony błąd).
- [ ] Test: przewodnik bez aktywnego konta → link bez przedpłaty, zero przelewów; nieudany przelew → płatność zapisana, flaga + zdarzenie.
- [ ] Spacer w trybie testowym Stripe na lokalnym stacku: link → płatność kartą testową → przelew widoczny na koncie testowym przewodnika (id w raporcie).
- [ ] Pełny suite, tsc, eslint, knip zielone; CI zielone na head.

## Poza zakresem
- Zwroty i cofanie przelewu → FA-M.21.
- Stara ścieżka `sendDepositLink` (martwy kod, deferred z FA-M.15) — nie ruszać.
- Automatyczne ponawianie nieudanych przelewów, faktury (wFirma) → deferred.
- Teksty prawne na stronie płatności → FA-M.22.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- `db push` na prod wyłącznie przez `deploy-db.yml` (zatwierdza tj); kolejność migracja → kod; PR nie idzie do merge przed zastosowaniem migracji.
- Stripe wyłącznie w trybie testowym albo fake; żadnego przelewu live. Zmiany endpointów webhooków i sekretów → stop, tj.
- Dev server tylko z lokalnym URL bazy (`scripts/dev-preflight.sh`). Nie czytać `.env*`.
- Stan bazy tylko z bieżącego odczytu, nigdy z pamięci, notatek ani pliku typów.

## Weryfikacja
```
pnpm test -- --run stripe-deposit payment-link messages
pnpm exec tsc --noEmit && pnpm lint && pnpm knip
grep -rn "deposit_amount_cents" src | grep -v __tests__
```

## Notatki z realizacji
- **2026-12-09, tj:** O-60 dokładna prowizja po płatności (przelew z webhooka, nie automatyczny podział w linku); O-61 przelew od razu; O-62 kwota ręcznie.
- **2026-12-16, tj:** wstrzymane — szukamy uniwersalnego rozwiązania wypłat.
- 2026-12-23: zdjęte z tablicy (tj) razem z całym planem wypłat przez Stripe Connect (FA-M.17–M.22); nowe rozwiązanie dostanie nowe zadania.

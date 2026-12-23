---
id: FA-M.21
title: Zwrot depozytu z przedpłatą przewodnika — przycisk w adminie, pełny zwrot z cofnięciem przelewu, zdarzenia
stage: M
status: dropped
difficulty: M
model: sonnet
model_approved:
effort: high
agent: fa-core
branch: feat/fa-m.21-deposit-refund
depends_on: [FA-M.20]
blocked_by_questions: []
touches_db: true
touches_prod: false
estimate_h: 4
owner: tj
---

# FA-M.21 — Zwrot depozytu z przedpłatą przewodnika

## Kontekst — przeczytaj przed startem
- `CLAUDE.md`, `docs/03-conventions.md`, `docs/05-agent-operations.md`
- `docs/adr/0006-guide-prepayment-via-connect.md` — ryzyko przyjęte przez tj (zwrot po wypłacie obciąża saldo FA)
- `docs/04-open-questions.md` O-35 — polityka zwrotu: pełny zwrot przy odwołaniu przez przewodnika, niebezpiecznej pogodzie, sile wyższej; bezzwrotny po potwierdzeniu, gdy odwołuje klient
- pola i zdarzenia z FA-M.20; `src/app/api/webhooks/stripe-deposit/route.ts`; karta zapytania w adminie
- Stripe (context7 / docs): refunds, transfer reversals

## Cel
Gdy trip odpada z winy przewodnika, pogody albo siły wyższej, FA jednym przyciskiem zwraca klientowi całą wpłatę,
a system cofa przelew do przewodnika. Wynik (w tym częściowo nieudane cofnięcie) jest zapisany i widoczny,
żeby FA wiedziało, czy ma roszczenie do przewodnika.

## Zakres
- [ ] Odczyt bieżącego stanu: jak dziś robione są zwroty (kod: `grep -rn "refunds.create\|refund" src`; dane: zdarzenia zwrotów na prod — zapytanie).
- [ ] Akcja admina (`requireAdmin()`): powód z listy (odwołanie przez przewodnika / pogoda / siła wyższa) → cofnięcie przelewu do przewodnika (pełna kwota przelewu) → pełny zwrot płatności klientowi; zapis wyniku i zdarzeń; potwierdzenie w UI z kwotami przed wykonaniem.
- [ ] Cofnięcie przelewu nieudane (np. przewodnik już wypłacił i saldo nie pokrywa): zwrot klientowi i tak wykonany, wynik zapisany jako „roszczenie do przewodnika: kwota”, widoczna flaga na karcie.
- [ ] Zwrot zrobiony ręcznie w panelu Stripe: webhook `charge.refunded` zapisuje ten sam stan (bez podwójnego zdarzenia, gdy zwrot przyszedł z akcji).
- [ ] Zapytanie bez przedpłaty przewodnika: zwrot działa jak zwykły pełny zwrot.

## Gotowe, gdy
- [ ] Test: zwrot dla depozytu 700 / przelew 487,70 → cofnięcie 487,70, zwrot 700, zdarzenia (wklejony fragment).
- [ ] Test: cofnięcie odrzucone przez Stripe (fake) → zwrot wykonany, zapisane roszczenie + flaga.
- [ ] Red proof: akcja bez admina odrzucona (test autoryzacji); drugi klik zwrotu nie robi drugiego zwrotu (test idempotencji).
- [ ] Test webhooka `charge.refunded` po zwrocie z akcji → brak duplikatu zdarzenia.
- [ ] Spacer w trybie testowym: płatność → przelew → zwrot → przelew cofnięty na koncie testowym przewodnika (id w raporcie).
- [ ] Pełny suite, tsc, eslint, knip zielone; CI zielone na head.

## Poza zakresem
- Zwroty częściowe, spory (chargebacki) → deferred.
- Odzyskiwanie roszczenia od przewodnika (debit konta) → deferred.
- Zmiana polityki zwrotu (O-35) — nie ruszać.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Migracja (jeśli potrzebna): `db push` wyłącznie przez `deploy-db.yml` (zatwierdza tj); kolejność migracja → kod.
- Stripe wyłącznie w trybie testowym albo fake; żadnego zwrotu live. Zmiana zdarzeń endpointu webhooka (`charge.refunded`) → stop, robi tj.
- Stan bazy tylko z bieżącego odczytu.

## Weryfikacja
```
pnpm test -- --run refund stripe-deposit
pnpm exec tsc --noEmit && pnpm lint && pnpm knip
```

## Notatki z realizacji
- **2026-12-09, tj (/wf-plan):** pełna wersja ze zwrotami w pierwszym wydaniu (D1).
- **2026-12-16, tj:** wstrzymane — szukamy uniwersalnego rozwiązania wypłat.
- 2026-12-23: zdjęte z tablicy (tj) razem z całym planem wypłat przez Stripe Connect (FA-M.17–M.22); nowe rozwiązanie dostanie nowe zadania.

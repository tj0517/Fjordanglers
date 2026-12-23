---
id: FA-M.22
title: Treści do modelu agencyjnego — aneks do umowy z przewodnikiem, ToS §6, nazwa produktu na stronie płatności i w potwierdzeniu
stage: M
status: dropped
difficulty: S
model: sonnet
model_approved:
effort: medium
agent: fa-web
branch: feat/fa-m.22-agency-payment-copy
depends_on: [FA-M.16]
blocked_by_questions: []
touches_db: false
touches_prod: false
estimate_h: 2
owner: tj
---

# FA-M.22 — Treści do modelu agencyjnego

## Kontekst — przeczytaj przed startem
- `CLAUDE.md`, `docs/03-conventions.md`, `docs/brand/` (ton)
- `docs/adr/0006-guide-prepayment-via-connect.md`
- `src/app/legal/terms-of-service/page.tsx` — §6 (zwroty, O-35)
- `src/actions/messages.ts` `createPaymentLink` — nazwa i opis produktu na stronie płatności Stripe
- `src/app/inquiry/[id]/confirmed/` — strona po płatności; `src/emails/` — potwierdzenia
- tekst aneksu do umowy z przewodnikiem — przygotowuje tj z Claude w app przed startem i wkleja w notatki

## Cel
Klient i przewodnik widzą w dokumentach to samo, co mówi ADR-0006: usługę świadczy przewodnik, FA pobiera
przedpłatę w jego imieniu, a opłata FA to osobna pozycja. Bez tych zapisów model agencyjny istnieje tylko w kodzie.

## Zakres
- [ ] Odczyt bieżącego stanu: ToS §6, nazwa produktu w `createPaymentLink`, strona potwierdzenia.
- [ ] ToS: akapit o przedpłacie dla przewodnika pobieranej przez FA jako agenta (tekst z notatek, nie wymyślany).
- [ ] Link z przedpłatą: nazwa/opis produktu wymienia oba składniki, np. „Booking fee (FjordAnglers) + prepayment to <guide first name>, collected on the guide's behalf”.
- [ ] Strona potwierdzenia i mail do FA: rozbicie kwot przy linku z przedpłatą.
- [ ] Aneks do umowy z przewodnikiem: plik w `docs/legal/` (treść z notatek) — do wysłania przewodnikom przez tj.

## Gotowe, gdy
- [ ] Diff ToS i nazwy produktu wklejony w raport; teksty identyczne z notatkami.
- [ ] Test: link bez przedpłaty ma dzisiejszą nazwę, link z przedpłatą — nową.
- [ ] Zrzut strony potwierdzenia z rozbiciem (lokalnie, Stripe test).
- [ ] Pełny suite, tsc, eslint, knip zielone; CI zielone na head.

## Poza zakresem
- Logika płatności → FA-M.20. Wysyłka aneksu przewodnikom → tj.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Tekst prawny wyłącznie z notatek tj — agent go nie pisze ani nie poprawia merytorycznie; brak tekstu = stop.

## Weryfikacja
```
pnpm test -- --run payment-link confirmed
pnpm exec tsc --noEmit && pnpm lint && pnpm knip
```

## Notatki z realizacji
- **2026-12-16, tj:** wstrzymane — szukamy uniwersalnego rozwiązania wypłat.
- 2026-12-23: zdjęte z tablicy (tj) razem z całym planem wypłat przez Stripe Connect (FA-M.17–M.22); nowe rozwiązanie dostanie nowe zadania.
